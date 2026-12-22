/**
 * Multilingual & Devanagari NLP Engine for ExtractMe.
 * Preserves Unicode grapheme clusters (matras, halant, anusvara, chandrabindu, nukta)
 * and provides cross-language Hindi <-> English field matching.
 */

export type SupportedLangCode = 'eng' | 'hin' | 'eng+hin';

export interface LanguageAdapter {
  code: string;
  name: string;
  nativeName: string;
  scriptRange: RegExp;
  implemented: boolean;
}

export const LANGUAGE_ADAPTERS: LanguageAdapter[] = [
  { code: 'eng', name: 'English', nativeName: 'English', scriptRange: /[A-Za-z]/g, implemented: true },
  { code: 'hin', name: 'Hindi', nativeName: 'हिंदी', scriptRange: /[\u0900-\u097F]/g, implemented: true },
  // Future modular adapters (not advertised as active until implemented & tested)
  { code: 'mar', name: 'Marathi', nativeName: 'मराठी', scriptRange: /[\u0900-\u097F]/g, implemented: false },
  { code: 'ben', name: 'Bengali', nativeName: 'বাংলা', scriptRange: /[\u0980-\u09FF]/g, implemented: false },
  { code: 'urd', name: 'Urdu', nativeName: 'اردو', scriptRange: /[\u0600-\u06FF]/g, implemented: false },
  { code: 'tam', name: 'Tamil', nativeName: 'தமிழ்', scriptRange: /[\u0B80-\u0BFF]/g, implemented: false },
  { code: 'tel', name: 'Telugu', nativeName: 'తెలుగు', scriptRange: /[\u0C00-\u0C7F]/g, implemented: false },
  { code: 'guj', name: 'Gujarati', nativeName: 'ગુજરાતી', scriptRange: /[\u0A80-\u0AFF]/g, implemented: false },
  { code: 'pan', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', scriptRange: /[\u0A00-\u0A7F]/g, implemented: false },
  { code: 'kan', name: 'Kannada', nativeName: 'ಕನ್ನಡ', scriptRange: /[\u0C80-\u0CFF]/g, implemented: false },
  { code: 'mal', name: 'Malayalam', nativeName: 'മലയാളം', scriptRange: /[\u0D00-\u0D7F]/g, implemented: false },
  { code: 'ori', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', scriptRange: /[\u0B00-\u0B7F]/g, implemented: false },
];

export function detectScriptLanguage(text: string): SupportedLangCode {
  const devanagari = (text.match(/[\u0900-\u097F]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  const total = devanagari + latin;
  if (total === 0) return 'eng';
  const hinRatio = devanagari / total;
  if (hinRatio >= 0.7) return 'hin';
  if (hinRatio >= 0.12) return 'eng+hin';
  return 'eng';
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

export function normalizeDevanagariNumerals(text: string): string {
  return text.replace(/[०-९]/g, (d) => DEVANAGARI_DIGITS[d] || d);
}

/**
 * Bidirectional Hindi <-> English canonical concept groups.
 * Used for semantic matching, never as a fixed extraction schema.
 */
export const CROSS_LANG_CONCEPTS: { canonicalEn: string; canonicalHi: string; aliases: string[] }[] = [
  { canonicalEn: 'Name', canonicalHi: 'नाम', aliases: ['name', 'full name', 'student name', 'candidate name', 'applicant name', 'नाम', 'पूरा नाम', 'छात्र का नाम', 'अभ्यर्थी का नाम', 'आवेदक का नाम'] },
  { canonicalEn: "Father's Name", canonicalHi: 'पिता का नाम', aliases: ['father name', "father's name", 'fathers name', 'guardian name', 'पिता का नाम', 'अभिभावक का नाम'] },
  { canonicalEn: "Mother's Name", canonicalHi: 'माता का नाम', aliases: ['mother name', "mother's name", 'mothers name', 'माता का नाम'] },
  { canonicalEn: 'Date of Birth', canonicalHi: 'जन्म तिथि', aliases: ['date of birth', 'dob', 'birth date', 'जन्म तिथि', 'जन्म दिनांक', 'जन्म की तारीख'] },
  { canonicalEn: 'Registration Number', canonicalHi: 'पंजीकरण संख्या', aliases: ['registration number', 'registration no', 'reg no', 'enrolment no', 'enrollment number', 'पंजीकरण संख्या', 'पंजीयन क्रमांक', 'नामांकन संख्या', 'रोल नंबर'] },
  { canonicalEn: 'Obtained Marks', canonicalHi: 'प्राप्त अंक', aliases: ['obtained marks', 'marks obtained', 'secured marks', 'प्राप्त अंक', 'प्राप्तांक'] },
  { canonicalEn: 'Total Marks', canonicalHi: 'कुल अंक', aliases: ['total marks', 'maximum marks', 'max marks', 'कुल अंक', 'पूर्णांक'] },
  { canonicalEn: 'Percentage', canonicalHi: 'प्रतिशत', aliases: ['percentage', 'percent', 'प्रतिशत'] },
  { canonicalEn: 'Address', canonicalHi: 'पता', aliases: ['address', 'residential address', 'पता', 'निवास पता', 'स्थायी पता'] },
  { canonicalEn: 'District', canonicalHi: 'जिला', aliases: ['district', 'जिला', 'जनपद'] },
  { canonicalEn: 'State', canonicalHi: 'राज्य', aliases: ['state', 'राज्य', 'प्रदेश'] },
  { canonicalEn: 'Date', canonicalHi: 'दिनांक', aliases: ['date', 'invoice date', 'issue date', 'दिनांक', 'तारीख', 'तिथि'] },
  { canonicalEn: 'Invoice Number', canonicalHi: 'बीजक संख्या', aliases: ['invoice number', 'invoice no', 'inv no', 'bill no', 'बीजक संख्या', 'बिल संख्या', 'चालान संख्या'] },
  { canonicalEn: 'Total Amount', canonicalHi: 'कुल राशि', aliases: ['total amount', 'grand total', 'amount payable', 'total', 'कुल राशि', 'देय राशि', 'कुल योग'] },
  { canonicalEn: 'Phone Number', canonicalHi: 'मोबाइल नंबर', aliases: ['phone number', 'mobile', 'mobile number', 'contact no', 'मोबाइल', 'मोबाइल नंबर', 'दूरभाष'] },
  { canonicalEn: 'Email', canonicalHi: 'ईमेल', aliases: ['email', 'e-mail', 'ईमेल', 'ई-मेल'] },
  { canonicalEn: 'Vendor Name', canonicalHi: 'विक्रेता का नाम', aliases: ['vendor name', 'supplier', 'merchant name', 'विक्रेता', 'विक्रेता का नाम', 'दुकान का नाम'] },
];

export function normalizeMultilingualLabel(label: string): string {
  return normalizeDevanagariNumerals(label)
    .toLowerCase()
    .replace(/[.:।\-_,()'"/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findCrossLangConcept(label: string) {
  const norm = normalizeMultilingualLabel(label);
  return CROSS_LANG_CONCEPTS.find((c) => c.aliases.some((a) => normalizeMultilingualLabel(a) === norm));
}

export function getMultilingualAliases(label: string): string[] {
  const concept = findCrossLangConcept(label);
  return concept ? concept.aliases : [label];
}
