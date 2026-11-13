/**
 * Private chat files: uploads whose extracted text only the uploader can use.
 * Used by the backend routes, the web client and the mocks. The original bytes
 * are never stored, and no response carries the extracted text.
 */

/** Most files one user keeps at a time. */
export const MAX_USER_FILES = 50
/** Largest accepted upload, before base64. */
export const MAX_USER_FILE_BYTES = 10 * 1024 * 1024
/** Longest extracted text kept for one file, in characters. */
export const MAX_USER_FILE_TEXT_CHARS = 200_000
/** Characters of extracted text returned by GET /files/:id. */
export const USER_FILE_PREVIEW_CHARS = 600
/** Extensions the upload route accepts. The server checks the bytes, not just the name. */
export const USER_FILE_EXTENSIONS = ['pdf', 'docx', 'txt', 'md', 'png', 'jpg', 'jpeg', 'webp'] as const

/** Students attach photos and PDFs only. */
export const STUDENT_FILE_EXTENSIONS = ['pdf', 'jpg', 'jpeg', 'png'] as const
export const STUDENT_FILE_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg'] as const
/** A student's attachment is purged this many days after the upload. */
export const STUDENT_FILE_DAYS = 30
/** New uploads a student can make per day. Each one also costs a prompt of the daily quota. */
export const STUDENT_DAILY_UPLOADS = 5
/**
 * What the prompt log says for a student's upload or a message with attachments, so Monitor
 * shows that a file was involved without its text.
 */
export const UPLOAD_PROMPT_LOG = '[archivo]'

export type UserFileStatus = 'processing' | 'ready' | 'failed'

/** Why a stored file has no usable text. Upload validation errors are separate (see UserFileRequestErrorCode). */
export type UserFileErrorCode =
  | 'file_unreadable'
  | 'file_empty'
  | 'file_too_long'
  | 'file_too_many_pages'
  | 'file_ocr_limit'
  | 'file_timeout'
  | 'file_provider_failed'
  | 'file_interrupted'

/** errorCode in the JSON body of a 4xx response from the file routes. */
export type UserFileRequestErrorCode =
  | 'file_invalid'
  | 'file_too_large'
  | 'file_quota_exceeded'
  | 'file_upload_conflict'
  | 'file_not_found'
  /** A student reached the daily upload cap. */
  | 'upload_daily_limit'

/** Failures worth extracting again when the same file is uploaded again. */
export const RETRYABLE_USER_FILE_ERRORS: readonly UserFileErrorCode[] = ['file_timeout', 'file_provider_failed', 'file_interrupted']

/** POST /api/teacher/files */
export interface UploadUserFileRequest {
  /** Client-generated, 16 to 80 letters, digits or dashes. Repeating it returns the same file. */
  clientUploadId: string
  file: { filename: string; mime_type: string; file_data: string }
}

/** One stored file. Never includes the extracted text. */
export interface UserFile {
  id: string
  client_upload_id: string
  filename: string
  /** Detected from the file's bytes, not from what the client declared. */
  mime_type: string
  size_bytes: number
  status: UserFileStatus
  error_code: UserFileErrorCode | null
  char_count: number
  created_at: number
  /** Unix seconds. Null means the file is kept until deleted. */
  expires_at: number | null
}

/** GET /api/teacher/files/:id */
export interface UserFileDetail extends UserFile {
  /** The first USER_FILE_PREVIEW_CHARS characters of the text. Empty unless ready. */
  preview: string
}

/** GET /api/teacher/files */
export interface UserFileList {
  files: UserFile[]
  limit: number
}
