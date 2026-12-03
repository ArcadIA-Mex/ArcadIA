import type { UserFile, UserFileDetail, UserFileList } from '@shared/files/contract'
import { STUDENT_FILE_DAYS, STUDENT_FILE_MIME_TYPES, UPLOAD_PROMPT_LOG } from '@shared/files/contract'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { db } from '../db/runtime'
import type { AppEnv } from '../middleware/auth'
import { uploadRateLimit, writeRateLimit } from '../middleware/rateLimit'
import { mexicoDayStart } from '../utils/calendar'
import { getStudentLimits, refundPrompt, reservePrompt } from '../services/studentQuota'
import { getUserFile, hideUserFile, isKnownUpload, listUserFiles, uploadUserFile, type FileOwner } from '../services/userFiles'

/**
 * A student's chat attachments: photos (JPG, PNG) and PDFs up to 10 MB. Only the extracted
 * text is kept, for 30 days. Each new upload costs one prompt of the daily quota, and a
 * student can upload five a day. Mounted under the student routes, so a teacher gets 403.
 */
export const studentFilesRoutes = new Hono<AppEnv>()

const dailyUploads = () => Number(process.env.STUDENT_DAILY_UPLOADS) || 5
const notFound = { error: 'Archivo no encontrado', errorCode: 'file_not_found' } as const

const ownerOf = (c: Context<AppEnv>): FileOwner => {
  const user = c.get('user')
  return { userId: user.sub, schoolId: user.schoolId, role: 'estudiante' }
}

/** Uploads that cost a prompt today. The prompt log row outlives a deleted file, so deleting doesn't reset the cap. */
async function uploadsToday(userId: string) {
  const row = await db.query('SELECT COUNT(*) AS n FROM prompt_logs WHERE user_id = ? AND prompt = ? AND created_at >= ?')
    .get(userId, UPLOAD_PROMPT_LOG, mexicoDayStart()) as { n: number }
  return Number(row.n)
}

studentFilesRoutes.post('/files', uploadRateLimit(), bodyLimit({
  maxSize: 15 * 1024 * 1024,
  onError: c => c.json({ error: 'El archivo supera el tamaño máximo (10 MB).', errorCode: 'file_too_large' }, 413),
}), async c => {
  const user = c.get('user')
  const owner = ownerOf(c)
  const body = await c.req.json().catch((error: unknown) => {
    if (error instanceof Error && error.name === 'BodyLimitError') throw error
    return null
  })
  const invalid = () => c.json({ error: 'Sube una foto (JPG o PNG) o un PDF de hasta 10 MB.', errorCode: 'file_invalid' }, 400)
  const upload = (opts: Parameters<typeof uploadUserFile>[2]) =>
    uploadUserFile(owner, body, { ...opts, accept: STUDENT_FILE_MIME_TYPES })

  // The same file again (a retry, or the same photo) is returned as it is and costs nothing.
  if (await isKnownUpload(owner, body)) {
    const result = await upload({})
    if (!result.ok) return result.status === 400 ? invalid() : c.json({ error: notFound.error, errorCode: result.errorCode }, result.status)
    return c.json<UserFile>(result.file, 200)
  }

  const limits = await getStudentLimits(user)
  if (!limits.isEnabled) return c.json({ error: 'El uso de IA está deshabilitado por tu maestro en este momento', errorCode: 'ai_disabled' }, 403)
  if (await uploadsToday(user.sub) >= dailyUploads()) {
    return c.json({ error: `Puedes subir ${dailyUploads()} archivos al día. Intenta mañana.`, errorCode: 'upload_daily_limit', limit: dailyUploads() }, 429)
  }
  // Reading a photo or a scanned page is a model call: it takes a prompt, given back if it fails.
  const reservation = await reservePrompt(user, limits, { agent: 'explica', subject: null, prompt: UPLOAD_PROMPT_LOG })
  if (!reservation.ok) return c.json({ ...reservation.body, errorCode: 'daily_limit' }, reservation.status)

  const result = await upload({ expiresAt: Math.floor(Date.now() / 1000) + STUDENT_FILE_DAYS * 86_400, profile: 'student' })
  if (!result.ok || !result.created || result.file.status !== 'ready') await refundPrompt(reservation.id)
  if (!result.ok) {
    if (result.status === 400) return invalid()
    const error = result.errorCode === 'file_quota_exceeded' ? 'Tienes demasiados archivos. Elimina alguno para subir otro.'
      : result.errorCode === 'file_upload_conflict' ? 'Ese identificador de subida ya se usó con otro archivo.' : notFound.error
    return c.json({ error, errorCode: result.errorCode }, result.status)
  }
  return c.json<UserFile>(result.file, result.created ? 201 : 200)
})

studentFilesRoutes.get('/files', async c => c.json<UserFileList>(await listUserFiles(ownerOf(c))))

studentFilesRoutes.get('/files/:id', async c => {
  const file = await getUserFile(ownerOf(c), c.req.param('id'))
  if (!file) return c.json(notFound, 404)
  c.header('Cache-Control', 'no-store')
  return c.json<UserFileDetail>(file)
})

studentFilesRoutes.post('/files/:id/hide', writeRateLimit(), async c => {
  if (!await hideUserFile(ownerOf(c), c.req.param('id'))) return c.json(notFound, 404)
  return c.json({ id: c.req.param('id'), hidden: true })
})
