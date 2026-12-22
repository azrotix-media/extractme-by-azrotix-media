"""Seed built-in extraction templates and default settings."""

import json
from sqlalchemy.orm import Session
from app.models import ApplicationSetting, Template


SYSTEM_TEMPLATES = [
    {
        "name": "Invoice (Standard)",
        "category": "invoice",
        "description": "Extract vendor details, invoice number, dates, tax, and total amount from digital or scanned invoices.",
        "fields": [
            {"name": "Vendor Name", "key": "vendor_name", "data_type": "text", "is_required": True, "alternative_labels": ["Supplier", "From", "Billed By", "Company Name"]},
            {"name": "Invoice Number", "key": "invoice_number", "data_type": "identifier", "is_required": True, "alternative_labels": ["Invoice No", "Inv No", "Bill No", "Invoice #"]},
            {"name": "Invoice Date", "key": "invoice_date", "data_type": "date", "is_required": True, "alternative_labels": ["Date", "Bill Date", "Issued Date"]},
            {"name": "Due Date", "key": "due_date", "data_type": "date", "is_required": False, "alternative_labels": ["Payment Due", "Due"]},
            {"name": "Subtotal", "key": "subtotal", "data_type": "currency", "is_required": False, "alternative_labels": ["Sub Total", "Net Amount"]},
            {"name": "Tax Amount", "key": "tax_amount", "data_type": "currency", "is_required": False, "alternative_labels": ["GST", "VAT", "Tax"]},
            {"name": "Total Amount", "key": "total_amount", "data_type": "currency", "is_required": True, "alternative_labels": ["Grand Total", "Amount Due", "Total Payable", "Total"]},
            {"name": "Currency", "key": "currency", "data_type": "text", "is_required": False, "alternative_labels": ["Curr"]},
        ],
    },
    {
        "name": "Student Marksheet",
        "category": "marksheet",
        "description": "Extract student identity, registration number, semester, obtained marks, total marks, and percentage.",
        "fields": [
            {"name": "Student Name", "key": "student_name", "data_type": "text", "is_required": True, "alternative_labels": ["Candidate Name", "Name of Student", "Name"]},
            {"name": "Registration Number", "key": "registration_number", "data_type": "identifier", "is_required": True, "alternative_labels": ["Reg. No.", "Registration No.", "Registration ID", "Enrollment Number", "Enrolment No.", "Roll No"]},
            {"name": "Semester", "key": "semester", "data_type": "text", "is_required": False, "alternative_labels": ["Sem", "Term", "Year"]},
            {"name": "Total Marks", "key": "total_marks", "data_type": "integer", "is_required": True, "alternative_labels": ["Max Marks", "Maximum Marks", "Out Of"]},
            {"name": "Obtained Marks", "key": "obtained_marks", "data_type": "integer", "is_required": True, "alternative_labels": ["Marks Obtained", "Total Obtained", "Secured Marks"]},
            {"name": "Percentage", "key": "percentage", "data_type": "percentage", "is_required": False, "alternative_labels": ["Percent", "%", "Aggregate"]},
            {"name": "Result Status", "key": "result_status", "data_type": "text", "is_required": False, "alternative_labels": ["Result", "Division", "Grade"]},
        ],
    },
    {
        "name": "Resume / CV",
        "category": "resume",
        "description": "Extract candidate contact details, education, experience summary, and core skills.",
        "fields": [
            {"name": "Candidate Name", "key": "candidate_name", "data_type": "text", "is_required": True, "alternative_labels": ["Name", "Full Name"]},
            {"name": "Email", "key": "email", "data_type": "email", "is_required": True, "alternative_labels": ["E-mail", "Email Address"]},
            {"name": "Phone Number", "key": "phone_number", "data_type": "phone", "is_required": False, "alternative_labels": ["Mobile", "Contact No", "Tel", "Phone"]},
            {"name": "Location", "key": "location", "data_type": "text", "is_required": False, "alternative_labels": ["Address", "City"]},
            {"name": "Years of Experience", "key": "years_experience", "data_type": "decimal", "is_required": False, "alternative_labels": ["Experience", "Total Experience"]},
            {"name": "Highest Degree", "key": "highest_degree", "data_type": "text", "is_required": False, "alternative_labels": ["Education", "Qualification"]},
            {"name": "Skills", "key": "skills", "data_type": "list", "is_required": False, "alternative_labels": ["Technical Skills", "Core Competencies"]},
        ],
    },
    {
        "name": "Receipt",
        "category": "receipt",
        "description": "Extract merchant, receipt number, transaction date, payment method, and total paid.",
        "fields": [
            {"name": "Merchant Name", "key": "merchant_name", "data_type": "text", "is_required": True, "alternative_labels": ["Store", "Vendor", "Paid To"]},
            {"name": "Receipt Number", "key": "receipt_number", "data_type": "identifier", "is_required": False, "alternative_labels": ["Receipt No", "Txn ID", "Reference No"]},
            {"name": "Transaction Date", "key": "transaction_date", "data_type": "date", "is_required": True, "alternative_labels": ["Date", "Paid On"]},
            {"name": "Payment Method", "key": "payment_method", "data_type": "text", "is_required": False, "alternative_labels": ["Mode", "Card", "Paid Via"]},
            {"name": "Total Paid", "key": "total_paid", "data_type": "currency", "is_required": True, "alternative_labels": ["Amount", "Total", "Grand Total"]},
        ],
    },
    {
        "name": "Certificate",
        "category": "certificate",
        "description": "Extract recipient name, certificate ID, course/achievement, issuing authority, and issue date.",
        "fields": [
            {"name": "Recipient Name", "key": "recipient_name", "data_type": "text", "is_required": True, "alternative_labels": ["Awarded To", "Name", "Certifies That"]},
            {"name": "Certificate ID", "key": "certificate_id", "data_type": "identifier", "is_required": False, "alternative_labels": ["Cert No", "Credential ID", "Serial No"]},
            {"name": "Program / Title", "key": "program_title", "data_type": "text", "is_required": True, "alternative_labels": ["Course", "Achievement", "Title"]},
            {"name": "Issuing Organization", "key": "issuing_org", "data_type": "text", "is_required": False, "alternative_labels": ["Issued By", "Authority", "Institute"]},
            {"name": "Issue Date", "key": "issue_date", "data_type": "date", "is_required": False, "alternative_labels": ["Date of Issue", "Awarded On"]},
        ],
    },
    {
        "name": "Purchase Order",
        "category": "purchase_order",
        "description": "Extract PO number, buyer, supplier, delivery date, and order total.",
        "fields": [
            {"name": "PO Number", "key": "po_number", "data_type": "identifier", "is_required": True, "alternative_labels": ["Purchase Order No", "Order No", "P.O. #"]},
            {"name": "Buyer Name", "key": "buyer_name", "data_type": "text", "is_required": False, "alternative_labels": ["Ordered By", "Bill To"]},
            {"name": "Supplier Name", "key": "supplier_name", "data_type": "text", "is_required": True, "alternative_labels": ["Vendor", "To"]},
            {"name": "Order Date", "key": "order_date", "data_type": "date", "is_required": True, "alternative_labels": ["PO Date", "Date"]},
            {"name": "Order Total", "key": "order_total", "data_type": "currency", "is_required": True, "alternative_labels": ["Total Amount", "Grand Total"]},
        ],
    },
    {
        "name": "Admission Form",
        "category": "application_form",
        "description": "Extract applicant details, guardian name, date of birth, program applied, and contact info.",
        "fields": [
            {"name": "Applicant Name", "key": "applicant_name", "data_type": "text", "is_required": True, "alternative_labels": ["Student Name", "Full Name"]},
            {"name": "Application ID", "key": "application_id", "data_type": "identifier", "is_required": False, "alternative_labels": ["Form No", "App No"]},
            {"name": "Date of Birth", "key": "date_of_birth", "data_type": "date", "is_required": False, "alternative_labels": ["DOB", "Birth Date"]},
            {"name": "Email", "key": "email", "data_type": "email", "is_required": False, "alternative_labels": ["E-mail"]},
            {"name": "Phone Number", "key": "phone_number", "data_type": "phone", "is_required": False, "alternative_labels": ["Mobile", "Contact No"]},
            {"name": "Program Applied", "key": "program_applied", "data_type": "text", "is_required": False, "alternative_labels": ["Course", "Branch"]},
        ],
    },
    {
        "name": "General Document",
        "category": "general_document",
        "description": "Generic metadata extraction for arbitrary documents.",
        "fields": [
            {"name": "Document Title", "key": "document_title", "data_type": "text", "is_required": False, "alternative_labels": ["Title", "Subject", "Heading"]},
            {"name": "Reference ID", "key": "reference_id", "data_type": "identifier", "is_required": False, "alternative_labels": ["Ref No", "ID", "Document No"]},
            {"name": "Document Date", "key": "document_date", "data_type": "date", "is_required": False, "alternative_labels": ["Date", "Dated"]},
            {"name": "Primary Entity", "key": "primary_entity", "data_type": "text", "is_required": False, "alternative_labels": ["Name", "Organization", "Party"]},
        ],
    },
]


def seed_defaults(db: Session) -> None:
    """Ensure built-in system templates and default settings exist."""
    existing_names = {
        t.name
        for t in db.query(Template).filter(Template.is_system == True).all()
    }
    for idx, tpl in enumerate(SYSTEM_TEMPLATES):
        if tpl["name"] not in existing_names:
            fields_with_order = []
            for f_idx, f in enumerate(tpl["fields"]):
                f_copy = dict(f)
                f_copy.setdefault("order_index", f_idx)
                f_copy.setdefault("sheet_name", "Main")
                fields_with_order.append(f_copy)
            db.add(
                Template(
                    workspace_id=None,
                    name=tpl["name"],
                    category=tpl["category"],
                    description=tpl["description"],
                    schema_json=json.dumps(fields_with_order),
                    rules_json=json.dumps({}),
                    is_system=True,
                    is_shared=True,
                )
            )

    default_settings = {
        "confidence_high": 90,
        "confidence_review": 70,
        "default_processing_mode": "balanced",
        "max_upload_size_mb": 50,
        "retention_days": 365,
    }
    for k, v in default_settings.items():
        if not db.query(ApplicationSetting).filter(ApplicationSetting.key == k).first():
            db.add(ApplicationSetting(key=k, value_json=json.dumps(v), description=f"Default {k}"))
    db.commit()
