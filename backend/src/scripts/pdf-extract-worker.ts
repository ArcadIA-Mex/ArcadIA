/**
 * Single-file native PDF text extractor.
 * Run as: bun run src/scripts/pdf-extract-worker.ts <filePath>
 * Outputs JSON array of {text, page} to stdout.
 * If the PDF crashes the process, the parent detects exit != 0 and falls back to OCR.
 */
const filePath = process.argv[2]
if (!filePath) process.exit(1)

try {
  const pdfParse = (await import('pdf-parse')).default
  const { readFileSync } = await import('fs')
  const buffer = readFileSync(filePath)
  const data = await pdfParse(buffer)
  const pages = data.text
    .split('\f')
    .map((text: string, idx: number) => ({ text: text.trim(), page: idx + 1 }))
    .filter((p: { text: string; page: number }) => p.text.replace(/\s/g, '').length > 50)
  process.stdout.write(JSON.stringify(pages))
  process.exit(0)
} catch {
  process.exit(1)
}
