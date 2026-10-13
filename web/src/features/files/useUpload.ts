import type { FilePurpose, FileRecord } from '@/api/proposed';
import { files } from '@/api/proposed';

export interface UploadProgress {
  loaded: number;
  total: number;
}

/** PUT the bytes straight to the presigned R2 URL (XHR, for progress events). */
function putWithProgress(url: string, file: File, headers: Record<string, string>, onProgress?: (p: UploadProgress) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => onProgress?.({ loaded: e.loaded, total: e.total || file.size });
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`upload-${xhr.status}`)));
    xhr.onerror = () => reject(new Error('upload-network'));
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(file);
  });
}

/**
 * Upload a file to private storage: the API authorizes and returns a temporary URL,
 * the browser sends the bytes to R2 directly, then the API verifies the object
 * (MIGRATION_CONTRACT §3 "File access").
 */
export async function uploadFile(
  file: File,
  purpose: FilePurpose,
  opts: { onProgress?: (p: UploadProgress) => void; signal?: AbortSignal } = {},
): Promise<FileRecord> {
  const start = await files.startUpload({
    filename: file.name,
    mime_type: file.type || 'application/octet-stream',
    size_bytes: file.size,
    purpose,
  });
  await putWithProgress(start.uploadUrl, file, start.headers, opts.onProgress, opts.signal);
  return files.complete(start.fileId);
}
