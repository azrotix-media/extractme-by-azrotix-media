import type { SchemaFieldDef } from '../types';

export interface OcrCorrectionResult {
  originalValue: string;
  correctedValue: string;
  wasModified: boolean;
  requiresVerification: boolean;
  correctionNote?: string;
}

const NUMERIC_CONFUSIONS: Record<string, string> = {
  O: '0',
  o: '0',
  Q: '0',
  I: '1',
  l: '1',
  '|': '1',
  S: '5',
  s: '5',
  B: '8',
  Z: '2',
  z: '2',
  G: '6',
};

/**
 * Score an OCR pass using confidence and character coherence (penalizes symbol garbage).
 * Never selects a pass solely by text length.
 */
export function scoreOcrPass(text: string, confidence: number): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const alnum = (trimmed.match(/[a-zA-Z0-9\u0900-\u097F]/g) || []).length;
  const ratio = alnum / Math.max(1, trimmed.length);
  const coherence = Math.min(100, ratio * 125);
  return Math.round((confidence * 0.6 + coherence * 0.4) * 10) / 10;
}

/**
 * Context-aware OCR ambiguity resolution.
 * Never silently alters names or sensitive identifiers; preserves original and flags for verification.
 */
export function applyContextAwareOcrCorrection(
  rawValue: string,
  dataType: SchemaFieldDef['data_type']
): OcrCorrectionResult {
  const orig = rawValue.trim();
  if (!orig) {
    return { originalValue: orig, correctedValue: orig, wasModified: false, requiresVerification: false };
  }

  // Strictly numeric types: propose digit disambiguation and preserve original
  if (['integer', 'decimal', 'currency', 'percentage'].includes(dataType)) {
    let candidate = orig;
    // Only replace confusion chars inside numeric tokens, preserving currency prefixes/suffixes
    const replaced = candidate.replace(/(?<=\d)[OoQl|SBZGsz]|^[OoQl|SBZGsz](?=\d)/g, (ch) => NUMERIC_CONFUSIONS[ch] || ch);
    if (replaced !== orig) {
      return {
        originalValue: orig,
        correctedValue: replaced,
        wasModified: true,
        requiresVerification: true,
        correctionNote: `Disambiguated numeric OCR characters ('${orig}' -> '${replaced}')`,
      };
    }
  }

  // Never silently mutate names or identifiers; flag if suspicious mixed O/0 or I/1 inside a word
  if (dataType === 'identifier' && /[A-Za-z]\d[A-Za-z]|\d[OoIl]\d/.test(orig)) {
    return {
      originalValue: orig,
      correctedValue: orig,
      wasModified: false,
      requiresVerification: true,
      correctionNote: 'Identifier contains potential O/0 or I/1 OCR ambiguity; verify against source.',
    };
  }

  return { originalValue: orig, correctedValue: orig, wasModified: false, requiresVerification: false };
}
