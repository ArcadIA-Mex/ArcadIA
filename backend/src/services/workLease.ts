import { AsyncLocalStorage } from 'node:async_hooks'
const work = new AsyncLocalStorage<AbortSignal>()
export function workSignal() { return work.getStore() }

/** Stop further provider calls if a claim is lost or cannot be renewed. */
export async function withLease(renew: () => Promise<boolean>, task: () => Promise<void>, intervalMs = 30_000) {
  const controller = new AbortController()
  let renewing = false
  const timer = setInterval(async () => {
    if (renewing) return
    renewing = true
    try { if (!await renew()) controller.abort(new Error('Worker claim lost')) }
    catch { controller.abort(new Error('Worker lease renewal failed')) }
    finally { renewing = false }
  }, intervalMs)
  timer.unref()
  try { await work.run(controller.signal, task) }
  finally { clearInterval(timer) }
}
