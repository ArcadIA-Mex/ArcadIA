/** Maps the free-text subject a student or prompt mentions onto a class's canonical subject names. */
export function normalizeSubject(raw: string | null, canonicals: string[]): string | null {
  if (!raw || canonicals.length === 0) return null
  const norm = (s: string) =>
    s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, '').trim()
  const normRaw = norm(raw)
  for (const c of canonicals) { if (norm(c) === normRaw) return c }
  for (const c of canonicals) {
    const nc = norm(c)
    if (normRaw.includes(nc) || nc.includes(normRaw)) return c
  }
  const rawWords = normRaw.split(/\s+/).filter(w => w.length > 3)
  for (const c of canonicals) {
    const cWords = norm(c).split(/\s+/).filter(w => w.length > 3)
    if (rawWords.some(w => cWords.includes(w))) return c
  }
  return null
}
