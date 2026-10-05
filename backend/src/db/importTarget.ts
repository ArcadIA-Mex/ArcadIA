import type { SQL } from 'bun'
import { ImportError } from './sqliteImport'

export interface ImportTarget {
  url: string
  production: boolean
  host: string
  database: string
  role: string
}

/** Destination assertions are separate from credentials and never print the URL. */
export function parseImportTarget(raw: string, command: string, args: string[]): ImportTarget {
  const flags = new Map<string, string>()
  for (let i = 0; i < args.length; i++) {
    const flag = args[i]
    if (flags.has(flag)) throw new ImportError('Duplicate destination option.')
    if (['--production', '--writes-paused'].includes(flag)) flags.set(flag, 'true')
    else if (['--expect-host', '--expect-database', '--expect-role'].includes(flag)) {
      const value = args[++i]
      if (!value || value.startsWith('--')) throw new ImportError('Destination option requires a value.')
      flags.set(flag, value)
    } else throw new ImportError('Unknown destination option.')
  }
  let url: URL
  let database: string
  let role: string
  try {
    url = new URL(raw)
    database = decodeURIComponent(url.pathname.slice(1))
    role = decodeURIComponent(url.username)
  } catch { throw new ImportError('Set ARCADIA_IMPORT_DATABASE_URL to a valid PostgreSQL URL.') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !role ||
      !database || database.includes('/') || url.hash) {
    throw new ImportError('Destination URL must specify a PostgreSQL host, role and database without a fragment.')
  }
  const production = flags.has('--production')
  if (!production) {
    if (flags.size || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        !/^\/[a-z0-9_]+_(test|rehearsal)$/.test(url.pathname) || url.search) {
      throw new ImportError('Without --production, only local _test or _rehearsal databases without URL options are accepted.')
    }
  } else {
    if (flags.get('--expect-host') !== url.hostname || flags.get('--expect-database') !== database ||
        flags.get('--expect-role') !== role) {
      throw new ImportError('Production requires matching --expect-host, --expect-database and --expect-role values.')
    }
    const options = [...url.searchParams]
    if (options.length !== 1 || options[0][0] !== 'sslmode' || options[0][1] !== 'verify-full' ||
        process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
      throw new ImportError('Production requires only sslmode=verify-full and enabled TLS certificate verification.')
    }
    if (command === 'import' && !flags.has('--writes-paused')) {
      throw new ImportError('Pause all application writers and acknowledge with --writes-paused before production import.')
    }
  }
  return { url: url.toString(), production, host: url.hostname, database, role }
}

export async function verifyImportTarget(client: Pick<SQL, 'unsafe'>, target: ImportTarget): Promise<void> {
  // Credential rotation can retain the original effective role; assert the authenticated login.
  const [actual] = await client.unsafe('SELECT current_database() AS database, session_user AS role')
  if (actual?.database !== target.database || actual?.role !== target.role) {
    throw new ImportError('Connected database or role differs from the expected destination; no data imported.')
  }
}
