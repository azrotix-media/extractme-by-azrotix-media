export type UiLanguage = 'en' | 'hi' | 'auto';

export const TRANSLATIONS = {
  en: {
    appTitle: 'Document Intelligence Workspace',
    appSubtitle: 'Drop any folder, ZIP archive, or document batch — ExtractMe discovers fields locally in your browser.',
    navWorkspace: 'Workspace',
    navSpreadsheet: 'Spreadsheet',
    navDocuments: 'Documents',
    navTemplates: 'Templates',
    navExports: 'Export Center',
    navModels: 'Local AI Models',
    navDownloads: 'Install & App',
    navAbout: 'Product & Demo',
    howItWorks: 'How it works',
    localRamOnly: 'Local RAM Only',
    clearData: 'Clear Data',
    stageAUpload: 'Stage A: Documents & Discovery',
    loadSamples: 'Load Mixed Synthetic Folder (Invoice + Marksheet + Resume)',
    dropHere: 'Drop PDF, Image, DOCX, TXT, or ZIP archives',
    dropSub: 'Automatic quality assessment, spatial layout parsing, and dynamic field discovery',
    selectFiles: 'Select Files / ZIP',
    selectFolder: 'Select Folder',
    stageBSelect: 'Stage B: Select Discovered Fields',
    selectAll: 'Select All',
    deselectAll: 'Deselect All',
    startExtraction: 'Start Extraction',
    openSpreadsheet: 'Open Spreadsheet',
    exportCenter: 'Export Center',
    watermark: 'Developed by Azrotix Media · Visit azrotixmedia.in for more details',
  },
  hi: {
    appTitle: 'दस्तावेज़ इंटेलिजेंस कार्यक्षेत्र',
    appSubtitle: 'कोई भी फ़ोल्डर, ZIP या दस्तावेज़ समूह डालें — ExtractMe आपके ब्राउज़र में ही फ़ील्ड स्वतः पहचानता है।',
    navWorkspace: 'कार्यक्षेत्र',
    navSpreadsheet: 'स्प्रेडशीट',
    navDocuments: 'दस्तावेज़',
    navTemplates: 'टेम्पलेट्स',
    navExports: 'निर्यात केंद्र',
    navModels: 'स्थानीय AI मॉडल',
    navDownloads: 'इंस्टॉल व ऐप',
    navAbout: 'परिचय व डेमो',
    howItWorks: 'कैसे काम करता है',
    localRamOnly: 'केवल स्थानीय RAM',
    clearData: 'डेटा साफ़ करें',
    stageAUpload: 'चरण A: दस्तावेज़ अपलोड व खोज',
    loadSamples: 'मिश्रित नमूना फ़ोल्डर लोड करें (बीजक + अंकपत्र + बायोडाटा)',
    dropHere: 'PDF, छवि, DOCX, TXT या ZIP फ़ाइलें यहाँ छोड़ें',
    dropSub: 'स्वचालित गुणवत्ता जांच, लेआउट विश्लेषण और गतिशील फ़ील्ड पहचान',
    selectFiles: 'फ़ाइलें / ZIP चुनें',
    selectFolder: 'फ़ोल्डर चुनें',
    stageBSelect: 'चरण B: पहचाने गए फ़ील्ड चुनें',
    selectAll: 'सभी चुनें',
    deselectAll: 'चयन हटाएँ',
    startExtraction: 'डेटा निष्कर्षण शुरू करें',
    openSpreadsheet: 'स्प्रेडशीट खोलें',
    exportCenter: 'निर्यात केंद्र',
    watermark: 'Azrotix Media द्वारा विकसित · अधिक जानकारी के लिए azrotixmedia.in पर जाएं',
  },
} as const;

export function resolveUiLanguage(pref: UiLanguage): 'en' | 'hi' {
  if (pref !== 'auto') return pref;
  if (typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('hi')) {
    return 'hi';
  }
  return 'en';
}
