/** Q&A submissions are stored as JSON `{ answers: string[] }`; comprehension ones as plain text. */
export function parseAnswers(content: string | null | undefined): string[] | null {
  if (!content) return null;
  try {
    const parsed = JSON.parse(content) as { answers?: unknown };
    return Array.isArray(parsed.answers) ? parsed.answers.map((a) => String(a ?? '')) : null;
  } catch {
    return null;
  }
}
