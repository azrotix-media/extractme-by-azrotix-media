"""Multilingual & Devanagari NLP support for ExtractMe backend."""

import re
from typing import Dict, List, Optional


DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

CROSS_LANG_CONCEPTS: List[Dict[str, object]] = [
    {"en": "Name", "hi": "नाम", "aliases": ["name", "full name", "student name", "candidate name", "applicant name", "नाम", "पूरा नाम", "छात्र का नाम", "आवेदक का नाम"]},
    {"en": "Father's Name", "hi": "पिता का नाम", "aliases": ["father name", "father's name", "guardian name", "पिता का नाम", "अभिभावक का नाम"]},
    {"en": "Date of Birth", "hi": "जन्म तिथि", "aliases": ["date of birth", "dob", "birth date", "जन्म तिथि", "जन्म दिनांक"]},
    {"en": "Registration Number", "hi": "पंजीकरण संख्या", "aliases": ["registration number", "registration no", "reg no", "enrolment no", "enrollment number", "पंजीकरण संख्या", "पंजीयन क्रमांक", "नामांकन संख्या"]},
    {"en": "Obtained Marks", "hi": "प्राप्त अंक", "aliases": ["obtained marks", "marks obtained", "secured marks", "प्राप्त अंक", "प्राप्तांक"]},
    {"en": "Total Marks", "hi": "कुल अंक", "aliases": ["total marks", "maximum marks", "max marks", "कुल अंक", "पूर्णांक"]},
    {"en": "Percentage", "hi": "प्रतिशत", "aliases": ["percentage", "percent", "प्रतिशत"]},
    {"en": "Address", "hi": "पता", "aliases": ["address", "residential address", "पता", "निवास पता"]},
    {"en": "District", "hi": "जिला", "aliases": ["district", "जिला", "जनपद"]},
    {"en": "Date", "hi": "दिनांक", "aliases": ["date", "invoice date", "issue date", "दिनांक", "तारीख", "तिथि"]},
    {"en": "Invoice Number", "hi": "बीजक संख्या", "aliases": ["invoice number", "invoice no", "inv no", "bill no", "बीजक संख्या", "बिल संख्या"]},
    {"en": "Total Amount", "hi": "कुल राशि", "aliases": ["total amount", "grand total", "amount payable", "कुल राशि", "देय राशि"]},
    {"en": "Phone Number", "hi": "मोबाइल नंबर", "aliases": ["phone number", "mobile", "mobile number", "मोबाइल", "मोबाइल नंबर", "दूरभाष"]},
    {"en": "Email", "hi": "ईमेल", "aliases": ["email", "e-mail", "ईमेल"]},
]


def detect_script_language(text: str) -> str:
    deva = len(re.findall(r"[\u0900-\u097F]", text))
    latin = len(re.findall(r"[A-Za-z]", text))
    total = deva + latin
    if total == 0:
        return "eng"
    ratio = deva / total
    if ratio >= 0.7:
        return "hin"
    if ratio >= 0.12:
        return "eng+hin"
    return "eng"


def normalize_devanagari_numerals(text: str) -> str:
    return text.translate(DEVANAGARI_DIGITS)


def normalize_multilingual_label(label: str) -> str:
    s = normalize_devanagari_numerals(label).lower()
    s = re.sub(r"[.:।\-_,()'/]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def find_cross_lang_concept(label: str) -> Optional[Dict[str, object]]:
    norm = normalize_multilingual_label(label)
    for c in CROSS_LANG_CONCEPTS:
        if any(normalize_multilingual_label(a) == norm for a in c["aliases"]):  # type: ignore[arg-type]
            return c
    return None
