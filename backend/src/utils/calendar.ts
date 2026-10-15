const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Mexico_City', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit',
})

/** Mexico City's calendar day, independent of the API host's timezone. */
export function mexicoDayStart(now = Date.now()): number {
  const parts = Object.fromEntries(clock.formatToParts(new Date(now)).map(p => [p.type, p.value]))
  return Math.floor(now / 1000) - Number(parts.hour) * 3600 - Number(parts.minute) * 60 - Number(parts.second)
}
