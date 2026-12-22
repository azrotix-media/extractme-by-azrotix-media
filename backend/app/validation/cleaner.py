"""Data cleaning, validation, and safe AST-based calculated column evaluator."""

import ast
import operator
import re
from typing import Any, Dict, List, Optional
from dateutil import parser as date_parser


SAFE_OPERATORS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}


def safe_eval_formula(expression: str, row_values: Dict[str, Any]) -> Optional[float]:
    """Safely evaluate arithmetic expressions like 'obtained_marks / total_marks * 100' without eval()."""
    if not expression or len(expression) > 200:
        return None
    try:
        tree = ast.parse(expression, mode="eval")
    except SyntaxError:
        return None

    def _eval_node(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _eval_node(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.Name):
            raw = row_values.get(node.id)
            if raw is None:
                raise ValueError("Missing operand")
            cleaned = re.sub(r"[^0-9.\-]", "", str(raw))
            if not cleaned:
                raise ValueError("Non-numeric operand")
            return float(cleaned)
        if isinstance(node, ast.BinOp) and type(node.op) in SAFE_OPERATORS:
            left = _eval_node(node.left)
            right = _eval_node(node.right)
            if isinstance(node.op, ast.Div) and right == 0:
                raise ZeroDivisionError("Division by zero")
            return float(SAFE_OPERATORS[type(node.op)](left, right))
        if isinstance(node, ast.UnaryOp) and type(node.op) in SAFE_OPERATORS:
            return float(SAFE_OPERATORS[type(node.op)](_eval_node(node.operand)))
        raise ValueError("Disallowed AST node")

    try:
        res = _eval_node(tree)
        return round(res, 2)
    except Exception:
        return None


def clean_cell_value(value: Optional[str], operation: str, params: Dict[str, Any]) -> Optional[str]:
    """Apply a single deterministic cleaning transformation to a cell value."""
    if value is None:
        return None
    s = str(value)

    if operation == "trim_whitespace":
        return re.sub(r"\s+", " ", s).strip()
    if operation == "standardize_names":
        return re.sub(r"\s+", " ", s).strip().title()
    if operation == "standardize_capitalization":
        mode = params.get("mode", "title")
        if mode == "upper":
            return s.strip().upper()
        if mode == "lower":
            return s.strip().lower()
        return s.strip().title()
    if operation == "standardize_phones":
        digits = re.sub(r"[^\d+]", "", s)
        return digits if digits else s
    if operation == "normalize_dates":
        try:
            dt = date_parser.parse(s, fuzzy=True)
            return dt.strftime("%Y-%m-%d")
        except Exception:
            return s
    if operation == "normalize_numbers":
        cleaned = re.sub(r"[^\d.\-]", "", s)
        return cleaned if cleaned else s
    if operation == "normalize_currency":
        cleaned = re.sub(r"[^\d.\-]", "", s)
        if not cleaned:
            return s
        try:
            return f"{float(cleaned):.2f}"
        except ValueError:
            return s
    if operation == "find_replace":
        find_txt = str(params.get("find", ""))
        replace_txt = str(params.get("replace", ""))
        if not find_txt:
            return s
        if params.get("case_sensitive", False):
            return s.replace(find_txt, replace_txt)
        return re.sub(re.escape(find_txt), replace_txt, s, flags=re.IGNORECASE)

    return s


EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$")


def validate_record_values(
    values_map: Dict[str, Optional[str]],
    schema_fields: List[Dict[str, Any]],
) -> List[Dict[str, str]]:
    """Validate a record against schema rules and return a list of issues."""
    issues: List[Dict[str, str]] = []
    for f in schema_fields:
        key = f["key"]
        val = values_map.get(key)
        is_empty = val is None or str(val).strip() == ""
        if f.get("is_required") and is_empty:
            issues.append({
                "field_key": key,
                "severity": "error",
                "issue_code": "missing_required",
                "message": f"Required field '{f['name']}' is missing.",
            })
            continue
        if is_empty:
            continue

        s = str(val).strip()
        dtype = f.get("data_type", "text")
        if dtype == "email" and not EMAIL_RE.match(s):
            issues.append({
                "field_key": key,
                "severity": "warning",
                "issue_code": "invalid_email",
                "message": f"'{s}' is not a valid email address.",
            })
        elif dtype in {"integer", "decimal", "currency"}:
            cleaned = re.sub(r"[$€£₹,\s%]", "", s)
            try:
                float(cleaned)
            except ValueError:
                issues.append({
                    "field_key": key,
                    "severity": "warning",
                    "issue_code": "invalid_number",
                    "message": f"'{s}' is not a valid {dtype}.",
                })
        elif dtype == "date":
            try:
                date_parser.parse(s, fuzzy=False)
            except Exception:
                issues.append({
                    "field_key": key,
                    "severity": "warning",
                    "issue_code": "invalid_date",
                    "message": f"'{s}' could not be parsed as a valid date.",
                })
    return issues
