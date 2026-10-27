import { expect, test } from 'bun:test'
import { newInviteCode } from '../../src/utils/id'

test('invite codes use the unambiguous alphabet and do not repeat', () => {
  const codes = new Set(Array.from({ length: 2000 }, newInviteCode))
  expect(codes.size).toBe(2000)
  for (const code of codes) expect(code).toMatch(/^ARC-[A-HJ-NP-Z2-9]{8}$/)
})
