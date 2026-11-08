/**
 * AI drafts sometimes number their own questions ("1. ¿Cuánto…", "2) …") while the wizards and
 * the student pages already show the number. Drops that prefix when it matches the question's
 * position, so a question that really starts with a number is left alone.
 */
export function withoutOwnNumber(text: string, position: number): string {
  const match = /^\s*(\d{1,2})\s*[.)]-?\s+/.exec(text);
  return match && Number(match[1]) === position ? text.slice(match[0].length) : text;
}
