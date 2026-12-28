import type { SchemaFieldDef } from '../types';
import type { BrowserExtractedRow } from './browserExtractor';

const STORAGE_KEY = 'extractme_learned_rules_v1';

export interface LearnedFieldRule {
  fieldKey: string;
  fieldName: string;
  aliases: string[];
  sampleValue?: string;
  docCategory?: string;
  learnedAt: string;
  hitCount: number;
}

export function loadLearnedRules(): LearnedFieldRule[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLearnedRules(rules: LearnedFieldRule[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules.slice(0, 200)));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearLearnedRules(): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
}

export function getLearnedAliasesForField(fieldKey: string, fieldName: string): string[] {
  const rules = loadLearnedRules();
  const normKey = fieldKey.toLowerCase();
  const normName = fieldName.toLowerCase().trim();
  const aliases = new Set<string>();
  for (const r of rules) {
    if (r.fieldKey.toLowerCase() === normKey || r.fieldName.toLowerCase().trim() === normName) {
      r.aliases.forEach((a) => aliases.add(a));
    }
  }
  return Array.from(aliases);
}

/**
 * Learn label aliases and sample formats locally from a verified/corrected extraction row.
 * Never transmits any document content externally.
 */
export function learnFromVerifiedRow(
  row: BrowserExtractedRow,
  fields: SchemaFieldDef[],
  docCategory?: string
): number {
  const rules = loadLearnedRules();
  let updatedCount = 0;

  for (const f of fields) {
    const key = f.key || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const cell = row.cells[key];
    if (!cell || !cell.value) continue;

    const discoveredAliases = new Set<string>();
    if (cell.matchedAlias) discoveredAliases.add(cell.matchedAlias.trim());

    // If rawSourceText has "Label: Value", capture the exact label used in this document
    if (cell.rawSourceText) {
      const kv = cell.rawSourceText.match(/^([^:=\-|]{2,45}?)\s*[:=]\s*(.+)$/);
      if (kv && kv[1].trim().length >= 2) {
        discoveredAliases.add(kv[1].trim());
      }
    }

    if (discoveredAliases.size === 0 && !cell.isEdited) continue;

    const existing = rules.find(
      (r) => r.fieldKey.toLowerCase() === key.toLowerCase() || r.fieldName.toLowerCase() === f.name.toLowerCase()
    );

    if (existing) {
      const before = existing.aliases.length;
      const merged = new Set([...existing.aliases, ...discoveredAliases]);
      existing.aliases = Array.from(merged).slice(0, 15);
      existing.sampleValue = cell.value.slice(0, 80);
      existing.hitCount += 1;
      existing.learnedAt = new Date().toISOString();
      if (docCategory) existing.docCategory = docCategory;
      if (existing.aliases.length > before || cell.isEdited) updatedCount += 1;
    } else {
      rules.unshift({
        fieldKey: key,
        fieldName: f.name,
        aliases: Array.from(discoveredAliases).slice(0, 15),
        sampleValue: cell.value.slice(0, 80),
        docCategory,
        learnedAt: new Date().toISOString(),
        hitCount: 1,
      });
      updatedCount += 1;
    }
  }

  saveLearnedRules(rules);
  return updatedCount;
}
