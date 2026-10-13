import { http, HttpResponse } from 'msw';
import type { FilePurpose, FileRecord, Job } from '@/api/proposed';
import { API_URL } from '@/lib/env';
import { api, badRequest, latency, newId, notFound, nowS, unauthorized, userFromRequest } from './util';

const MAX_BYTES: Partial<Record<FilePurpose, number>> = {
  rubric: 10 * 1024 * 1024,
  submission: 10 * 1024 * 1024,
  bulk_grading: 10 * 1024 * 1024,
  teacher_material: 25 * 1024 * 1024,
  textbook: 200 * 1024 * 1024,
  class_note: 10 * 1024 * 1024,
  roster: 2 * 1024 * 1024,
};

interface StoredFile extends FileRecord {
  bytes: ArrayBuffer | null;
  purpose: FilePurpose;
}

export const fileStore = new Map<string, StoredFile>();

/** Mock background jobs: each poll advances progress; `onComplete` runs when it succeeds. */
interface MockJob extends Job {
  steps: number;
  failAt: number | null;
  onStep?: (step: number) => void;
  onComplete?: () => Record<string, unknown> | void;
}
export const jobStore = new Map<string, MockJob>();

export function createJob(
  type: string,
  total: number | null,
  opts: { failAt?: number; onStep?: MockJob['onStep']; onComplete?: MockJob['onComplete'] } = {},
) {
  const job: MockJob = {
    jobId: newId('job'), type, status: 'queued', progress_current: 0, progress_total: total, result: null,
    error_message: null, attempts: 0, max_attempts: 3, steps: total ?? 3, failAt: opts.failAt ?? null,
    onStep: opts.onStep, onComplete: opts.onComplete,
  };
  jobStore.set(job.jobId, job);
  return job;
}

function advanceJob(job: MockJob) {
  if (job.status === 'succeeded' || job.status === 'failed') return;
  if (job.status === 'queued') {
    job.status = 'running';
    job.attempts += 1;
    return;
  }
  job.progress_current = Math.min(job.steps, job.progress_current + 1);
  job.onStep?.(job.progress_current);
  if (job.failAt !== null && job.progress_current >= job.failAt) {
    job.status = 'failed';
    job.error_message = 'El procesamiento falló. Puedes reintentarlo.';
    job.failAt = null;
    return;
  }
  if (job.progress_current >= job.steps) {
    job.status = 'succeeded';
    job.result = job.onComplete?.() ?? {};
  }
}

const publicJob = (j: MockJob): Job => ({
  jobId: j.jobId, type: j.type, status: j.status, progress_current: j.progress_current, progress_total: j.progress_total,
  result: j.result, error_message: j.error_message, attempts: j.attempts, max_attempts: j.max_attempts,
});

export const fileHandlers = [
  http.post(api('/files/uploads'), async ({ request }) => {
    if (!userFromRequest(request)) return unauthorized();
    const body = (await request.json()) as { filename: string; mime_type: string; size_bytes: number; purpose: FilePurpose };
    const max = MAX_BYTES[body.purpose] ?? 10 * 1024 * 1024;
    if (body.size_bytes > max) return badRequest(`El archivo supera el límite de ${Math.round(max / 1024 / 1024)} MB`);
    const id = newId('file');
    fileStore.set(id, {
      id, original_filename: body.filename, mime_type: body.mime_type, size_bytes: body.size_bytes,
      status: 'pending', created_at: nowS(), bytes: null, purpose: body.purpose,
    });
    return HttpResponse.json({
      fileId: id,
      uploadUrl: `${API_URL}/mock-r2/${id}`,
      headers: { 'Content-Type': body.mime_type },
      expiresAt: nowS() + 900,
    });
  }),

  http.put(`${API_URL}/mock-r2/:id`, async ({ request, params }) => {
    const f = fileStore.get(String(params.id));
    if (!f) return notFound();
    f.bytes = await request.arrayBuffer();
    return new HttpResponse(null, { status: 200 });
  }),

  http.get(`${API_URL}/mock-r2/:id`, ({ params }) => {
    const f = fileStore.get(String(params.id));
    if (!f?.bytes) return notFound();
    return new HttpResponse(f.bytes, { headers: { 'Content-Type': f.mime_type, 'Content-Disposition': `attachment; filename="${f.original_filename}"` } });
  }),

  http.post(api('/files/:id/complete'), async ({ request, params }) => {
    if (!userFromRequest(request)) return unauthorized();
    await latency(200);
    const f = fileStore.get(String(params.id));
    if (!f) return notFound();
    if (!f.bytes) {
      f.status = 'failed';
      return badRequest('No se recibió el archivo. Intenta subirlo de nuevo.');
    }
    f.status = 'ready';
    const { bytes: _bytes, purpose: _purpose, ...record } = f;
    return HttpResponse.json(record);
  }),

  http.get(api('/files/:id/download'), ({ request, params }) => {
    if (!userFromRequest(request)) return unauthorized();
    const f = fileStore.get(String(params.id));
    if (!f || f.status !== 'ready') return notFound();
    return HttpResponse.json({ url: `${API_URL}/mock-r2/${f.id}`, expiresAt: nowS() + 300 });
  }),

  http.get(api('/jobs/:id'), async ({ request, params }) => {
    if (!userFromRequest(request)) return unauthorized();
    await latency(150);
    const j = jobStore.get(String(params.id));
    if (!j) return notFound();
    advanceJob(j);
    return HttpResponse.json(publicJob(j));
  }),

  http.post(api('/jobs/:id/retry'), ({ request, params }) => {
    if (!userFromRequest(request)) return unauthorized();
    const j = jobStore.get(String(params.id));
    if (!j) return notFound();
    if (j.status !== 'failed') return badRequest('Solo se pueden reintentar trabajos fallidos');
    j.status = 'queued';
    j.error_message = null;
    return HttpResponse.json({ jobId: j.jobId, status: j.status });
  }),
];
