/**
 * Restore an item a user "deleted" (hid), within the retention window.
 *
 *   bun run restore list [school-id]                      recently hidden items, newest first
 *   bun run restore <kind> <record-id> [--by <name>]      put one back, with everything removed with it
 *
 * Kinds: assignment, quiz, mass_grading_paper, draft, lesson_plan, user_file,
 * class_note_file, study_item. `--by` names who ran it in the record.restored log line;
 * it defaults to this machine's user name. Uses the same database settings as the server.
 */
import { userInfo } from 'node:os'
import { initializeDatabase } from '../db/runtime'
import { hiddenEntities, hiddenRetentionDays, listHiddenRecords, restoreHiddenRecord, RestoreError, type HiddenEntity } from '../services/hiddenRecords'

const args = process.argv.slice(2)
const byAt = args.indexOf('--by')
const by = byAt >= 0 ? args[byAt + 1] : undefined
if (byAt >= 0) args.splice(byAt, 2)
const [command, arg] = args
const usage = `Usage:\n  bun run restore list [school-id]\n  bun run restore <kind> <record-id> [--by <name>]\nKinds: ${hiddenEntities.join(', ')}`

if (!command || (byAt >= 0 && !by?.trim()) || (command !== 'list' && (!arg || args.length !== 2))) {
  console.error(usage)
  process.exit(1)
}

await initializeDatabase()

if (command === 'list') {
  const rows = await listHiddenRecords(arg)
  if (!rows.length) console.log('Nothing hidden.')
  for (const row of rows) {
    const hiddenAt = Number(row.hidden_at)
    const daysLeft = Math.max(0, Math.ceil((hiddenAt + hiddenRetentionDays * 86400 - Date.now() / 1000) / 86400))
    console.log(`${row.entity.padEnd(19)} ${row.record_id}  school ${row.school_id}  hidden by ${row.hidden_by} on ${new Date(hiddenAt * 1000).toISOString()}  (${daysLeft} days left)`)
  }
} else {
  if (!hiddenEntities.includes(command as HiddenEntity)) {
    console.error(`Unknown kind "${command}".\n${usage}`)
    process.exit(1)
  }
  try {
    const operator = by?.trim() || `script:${userInfo().username}`
    const result = await restoreHiddenRecord(command as HiddenEntity, arg!, operator)
    const children = Object.entries(result.childRows).map(([table, n]) => `${n} ${table}`).join(', ')
    console.log(`Restored ${result.entity} ${result.recordId}${children ? ` with ${children}` : ''}.`)
    for (const warning of result.warnings) console.warn(`Warning: ${warning}`)
  } catch (error) {
    if (!(error instanceof RestoreError)) throw error
    console.error(error.message)
    process.exitCode = 1
  }
}
