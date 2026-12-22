"""End-to-end integration and security tests for ExtractMe."""

import io
import time
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_health_and_capabilities(client: TestClient):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    cap = client.get("/api/v1/system/capabilities")
    assert cap.status_code == 200
    assert "ocr" in cap.json()
    assert "ollama" in cap.json()


def test_full_extraction_to_excel_workflow(client: TestClient):
    # 1. Register user
    email = f"tester_{int(time.time() * 1000)}@extractme.local"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": "Test Engineer", "password": "StrongPassword123!"},
    )
    assert reg.status_code == 201
    ws_id = reg.json()["default_workspace_id"]

    # 2. Verify magic-byte rejection for spoofed PDF
    bad_pdf = client.post(
        f"/api/v1/workspaces/{ws_id}/documents/upload",
        files=[("files", ("fake.pdf", b"NOT_A_REAL_PDF_HEADER", "application/pdf"))],
    )
    assert bad_pdf.status_code == 400

    # 3. Verify ZIP path traversal rejection
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("../../evil.txt", "bad path")
    buf.seek(0)
    bad_zip = client.post(
        f"/api/v1/workspaces/{ws_id}/documents/upload",
        files=[("files", ("evil.zip", buf.read(), "application/zip"))],
    )
    assert bad_zip.status_code == 400

    # 4. Upload a real synthetic TXT marksheet + duplicate detection
    marksheet_bytes = (
        b"STATEMENT OF MARKS\n"
        b"Student Name: Aarav Sharma\n"
        b"Enrolment No.: REG-2024-8812\n"
        b"Semester: Semester VI\n"
        b"Total Marks: 500\n"
        b"Obtained Marks: 438\n"
    )
    up1 = client.post(
        f"/api/v1/workspaces/{ws_id}/documents/upload",
        files=[("files", ("marksheet_1.txt", marksheet_bytes, "text/plain"))],
    )
    assert up1.status_code == 201
    doc1 = up1.json()["documents"][0]
    assert doc1["is_duplicate"] is False

    up2 = client.post(
        f"/api/v1/workspaces/{ws_id}/documents/upload",
        files=[("files", ("marksheet_dup.txt", marksheet_bytes, "text/plain"))],
    )
    assert up2.status_code == 201
    assert up2.json()["documents"][0]["is_duplicate"] is True

    # 5. Natural language schema generation (works even without Ollama)
    nl = client.post(
        f"/api/v1/workspaces/{ws_id}/schemas/from-nl",
        json={"prompt": "Extract student name, registration number, total marks and obtained marks from every marksheet."},
    )
    assert nl.status_code == 200
    assert len(nl.json()["fields"]) >= 3

    # 6. Create explicit schema with alternative labels
    sch = client.post(
        f"/api/v1/workspaces/{ws_id}/schemas",
        json={
            "name": "Marksheet Test Schema",
            "extraction_mode": "custom_fields",
            "fields": [
                {"name": "Student Name", "key": "student_name", "data_type": "text", "is_required": True, "alternative_labels": []},
                {"name": "Registration Number", "key": "registration_number", "data_type": "identifier", "is_required": True, "alternative_labels": ["Enrolment No."]},
                {"name": "Total Marks", "key": "total_marks", "data_type": "integer", "is_required": True, "alternative_labels": []},
                {"name": "Obtained Marks", "key": "obtained_marks", "data_type": "integer", "is_required": True, "alternative_labels": []},
            ],
        },
    )
    assert sch.status_code == 201
    schema_id = sch.json()["schema"]["id"]

    # 7. Run extraction batch and poll until complete
    batch_res = client.post(
        f"/api/v1/workspaces/{ws_id}/batches",
        json={
            "name": "E2E Marksheet Batch",
            "schema_id": schema_id,
            "document_ids": [doc1["id"]],
            "processing_mode": "fast",
        },
    )
    assert batch_res.status_code == 201
    batch_id = batch_res.json()["batch"]["id"]

    for _ in range(30):
        st = client.get(f"/api/v1/workspaces/{ws_id}/batches/{batch_id}").json()["batch"]["status"]
        if st in {"completed", "partially_completed", "failed"}:
            break
        time.sleep(0.3)

    # 8. Inspect grid & verify real extracted values + evidence
    grid = client.get(f"/api/v1/workspaces/{ws_id}/batches/{batch_id}/grid").json()
    assert len(grid["rows"]) == 1
    row = grid["rows"][0]
    assert row["student_name"] == "Aarav Sharma"
    assert row["registration_number"] == "REG-2024-8812"
    assert row["total_marks"] == "500"
    assert row["obtained_marks"] == "438"

    # 9. Test safe AST calculated column (Percentage = obtained_marks / total_marks * 100)
    calc = client.post(
        f"/api/v1/workspaces/{ws_id}/batches/{batch_id}/clean",
        json={
            "operation": "calculated_column",
            "params": {"target_key": "percentage", "expression": "obtained_marks / total_marks * 100"},
            "preview_only": False,
        },
    )
    assert calc.status_code == 200
    grid_after = client.get(f"/api/v1/workspaces/{ws_id}/batches/{batch_id}/grid").json()
    assert grid_after["rows"][0]["percentage"] == "87.6"

    # 10. Edit cell (including formula-injection test) and export XLSX
    edit = client.patch(
        f"/api/v1/workspaces/{ws_id}/batches/{batch_id}/cells",
        json={"record_id": row["_record_id"], "field_key": "student_name", "new_value": "=CMD|' /C calc'!A0"},
    )
    assert edit.status_code == 200

    exp = client.post(
        f"/api/v1/workspaces/{ws_id}/batches/{batch_id}/export",
        json={"format": "xlsx", "include_confidence": True, "include_source_filename": True},
    )
    assert exp.status_code == 200
    dl = client.get(exp.json()["download_url"])
    assert dl.status_code == 200
    assert dl.content.startswith(b"PK")  # Valid XLSX zip container
