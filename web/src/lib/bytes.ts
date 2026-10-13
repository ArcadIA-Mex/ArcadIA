/** Human-readable size in MB/KB using the locale's number format. */
export function formatBytes(bytes: number, locale: 'es' | 'en') {
  const intl = locale === 'es' ? 'es-MX' : 'en-US';
  if (bytes >= 1024 * 1024) return `${new Intl.NumberFormat(intl, { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024)} MB`;
  return `${new Intl.NumberFormat(intl, { maximumFractionDigits: 0 }).format(Math.max(1, bytes / 1024))} KB`;
}
