import type { UserFile, UserFileDetail, UserFileList } from '@shared/files/contract'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../../middleware/auth'
import { uploadRateLimit, writeRateLimit } from '../../middleware/rateLimit'
import { getUserFile, hideUserFile, listUserFiles, uploadUserFile, type FileOwner } from '../../services/userFiles'

/** Private files a teacher attaches in chat. No response carries the extracted text. */
export const filesRoutes = new Hono<AppEnv>()

const ownerOf = (c: Context<AppEnv>): FileOwner => {
  const user = c.get('user')
  return { userId: user.sub, schoolId: user.schoolId, role: user.role }
}
const notFound = { error: 'Archivo no encontrado', errorCode: 'file_not_found' } as const

filesRoutes.post('/files', uploadRateLimit(), bodyLimit({
  maxSize: 15 * 1024 * 1024,
  onError: c => c.json({ error: 'El archivo supera el tamaño máximo (10 MB).', errorCode: 'file_too_large' }, 413),
}), async c => {
  const body = await c.req.json().catch((error: unknown) => {
    // Without a Content-Length, bodyLimit cuts the stream instead. Let it answer 413.
    if (error instanceof Error && error.name === 'BodyLimitError') throw error
    return null
  })
  const result = await uploadUserFile(ownerOf(c), body)
  if (!result.ok) {
    const error = result.errorCode === 'file_quota_exceeded' ? 'Alcanzaste el límite de archivos. Elimina alguno para subir otro.'
      : result.errorCode === 'file_upload_conflict' ? 'Ese identificador de subida ya se usó con otro archivo.'
      : result.errorCode === 'file_not_found' ? notFound.error
      : 'Archivo no válido. Usa PDF, DOCX, TXT, MD o imagen (JPG, PNG, WEBP) de hasta 10 MB.'
    return c.json({ error, errorCode: result.errorCode }, result.status)
  }
  return c.json<UserFile>(result.file, result.created ? 201 : 200)
})

filesRoutes.get('/files', async c => c.json<UserFileList>(await listUserFiles(ownerOf(c))))

filesRoutes.get('/files/:id', async c => {
  const file = await getUserFile(ownerOf(c), c.req.param('id'))
  if (!file) return c.json(notFound, 404)
  c.header('Cache-Control', 'no-store')
  return c.json<UserFileDetail>(file)
})

filesRoutes.post('/files/:id/hide', writeRateLimit(), async c => {
  if (!await hideUserFile(ownerOf(c), c.req.param('id'))) return c.json(notFound, 404)
  return c.json({ id: c.req.param('id'), hidden: true })
})
