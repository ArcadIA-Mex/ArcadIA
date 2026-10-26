import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { es } from './es';

/**
 * Keeps English out of the Spanish UI (MVP1 review: "a lot of Spanglish"). Words that are
 * also normal Spanish (error, final, chat, beta, email as a CSV column) are not on the list.
 */
const ENGLISH = /\b(the|and|your|you|with|from|this|that|quiz|quizzes|dashboard|feedback|upload|download|login|logout|click|settings|save|submit|loading|student|students|teacher|teachers|assignment|assignments|class|grade|score|hi|hello|deadline|tips?|insights?|review|slides?|prompt|preview|checklist|tracker|team|workspace)\b/i;

/** Exact Spanish strings allowed to contain one of those words (book titles, proper names). */
const ALLOWED = new Set<string>(['Projects and Readings']);

/** `{score}`-style placeholders are filled in at runtime, never shown as text. */
const english = (text: string) => !ALLOWED.has(text) && ENGLISH.test(text.replace(/\{\w+\}/g, ''));

function strings(value: unknown, path: string, out: Array<[string, string]>) {
  if (typeof value === 'string') out.push([path, value]);
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) strings(v, path ? `${path}.${k}` : k, out);
  return out;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return ['i18n', 'mocks', 'test'].includes(name) ? [] : sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

describe('Spanish copy', () => {
  it('has no English words in the Spanish dictionary', () => {
    const offenders = strings(es, '', []).filter(([, text]) => english(text));
    expect(offenders.map(([path, text]) => `${path}: ${text}`)).toEqual([]);
  });

  it('has no English words in Spanish text written inside components', () => {
    const src = join(__dirname, '..');
    const offenders: string[] = [];
    for (const file of sourceFiles(src)) {
      const code = readFileSync(file, 'utf8');
      // The Spanish side of `locale === 'es' ? '…' : '…'` style ternaries.
      for (const m of code.matchAll(/(?:locale === 'es'|isSpanish|\bes) \? '([^']*)'/g)) {
        if (english(m[1]!)) offenders.push(`${relative(src, file)}: ${m[1]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
