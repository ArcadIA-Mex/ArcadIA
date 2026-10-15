import { test, expect } from 'bun:test'
import { join } from 'node:path'

test.skipIf(!process.env.ARCADIA_TEST_DATABASE_URL)('PostgreSQL API workflows in an isolated process', async () => {
  const child = Bun.spawn({
    cmd: [process.execPath, 'run', join(import.meta.dir, 'runtime-worker.ts')],
    env: { ...process.env, DATABASE_ENGINE: 'postgres', DATABASE_URL: '', NODE_ENV: 'test' },
    stdout: 'pipe', stderr: 'pipe',
  })
  const [code, out, err] = await Promise.all([child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()])
  if (code !== 0) console.error(out, err)
  expect(code).toBe(0)
  expect(out).toContain('PostgreSQL API workflows passed')
}, 120000)
