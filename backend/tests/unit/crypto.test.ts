import { expect, test } from 'bun:test'
import { BCRYPT_COST, DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../../src/utils/crypto'

test('the dummy hash costs the same as a real one, so both checks take as long', async () => {
  const cost = (hash: string) => Number(hash.split('$')[2])
  expect(cost(DUMMY_PASSWORD_HASH)).toBe(BCRYPT_COST)
  expect(cost(await hashPassword('Known-pass-123'))).toBe(BCRYPT_COST)
})

test('the dummy hash matches no password', async () => {
  for (const guess of ['', 'password', 'Test1234!', 'x'.repeat(100)]) {
    expect(await verifyPassword(guess, DUMMY_PASSWORD_HASH)).toBe(false)
  }
})
