import { useRef, useState } from 'react';
import { MAX_MASS_GRADING_PAPERS } from '@shared/grading/api';
import { messageForError, teacher } from '@/api';
import { readFileAsBase64 } from '@/features/files/readFileAsBase64';

export const MAX_PAPER_BYTES = 10 * 1024 * 1024;
const PAPER_TYPES = /\.(pdf|png|jpe?g)$/i;

export type PaperUpload = { id: string; filename: string; error?: string; done?: boolean };

/** Why a batch of chosen papers cannot be added, or null when it can. */
export function paperProblem(incoming: File[], alreadyChosen: number): 'tooMany' | 'badFile' | null {
  if (alreadyChosen + incoming.length > MAX_MASS_GRADING_PAPERS) return 'tooMany';
  if (incoming.some(file => !file.size || file.size > MAX_PAPER_BYTES || !PAPER_TYPES.test(file.name))) return 'badFile';
  return null;
}

/**
 * Papers chosen on this device and their upload state. Each paper gets a client id, so the
 * server treats a repeated upload as a no-op. Files are read one at a time, so 45 papers
 * never sit in memory as 45 base64 strings.
 */
export function usePaperUploads() {
  const files = useRef(new Map<string, File>());
  const [uploads, setUploads] = useState<PaperUpload[]>([]);
  const update = (id: string, change: Partial<PaperUpload>) => setUploads(old => old.map(item => item.id === id ? { ...item, ...change } : item));

  function add(incoming: File[]) {
    const additions = incoming.map(file => {
      const id = crypto.randomUUID();
      files.current.set(id, file);
      return { id, filename: file.name };
    });
    setUploads(old => [...old, ...additions]);
  }

  function remove(id: string) {
    files.current.delete(id);
    setUploads(old => old.filter(item => item.id !== id));
  }

  async function send(assignmentId: string, messages: { readError: string; uploadFailed: string }) {
    for (const item of uploads.filter(upload => !upload.done)) {
      const file = files.current.get(item.id);
      if (!file) continue;
      try {
        const fileData = await readFileAsBase64(file, messages.readError);
        await teacher.uploadPaper(assignmentId, { id: item.id, filename: item.filename, file_data: fileData });
        files.current.delete(item.id);
        update(item.id, { done: true, error: undefined });
      } catch (error) {
        update(item.id, { error: messageForError(error, messages.uploadFailed) });
      }
    }
  }

  return { uploads, remaining: uploads.filter(item => !item.done), add, remove, send };
}
