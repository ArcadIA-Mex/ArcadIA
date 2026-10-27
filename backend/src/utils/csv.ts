/**
 * One quoted CSV cell. Text that starts with =, +, -, @, a tab or a carriage return gets a leading
 * apostrophe, so Excel and Google Sheets show what a student typed instead of running it as a formula.
 */
export function csvCell(value: string | number | null | undefined): string {
  let text = String(value ?? '')
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replace(/"/g, '""')}"`
}
