export const BCRYPT_COST = 12

/**
 * A bcrypt hash of a random password that was thrown away, so it matches nothing.
 * Same cost as real hashes: checking against it takes as long as a wrong password.
 */
export const DUMMY_PASSWORD_HASH = '$2b$12$2tXUqZ47jIfojvNXSom3j.p66xvL1l.VG4fSEDeATY8Q4QtGk99gm'

/**
 * bcrypt only uses a password's first 72 bytes. Bun pre-hashes longer passwords instead of truncating,
 * so truncate here to keep verifying hashes made by the bcryptjs package we used before.
 */
function bcryptInput(password: string): Uint8Array {
  return new TextEncoder().encode(password).slice(0, 72)
}

export async function hashPassword(password: string): Promise<string> {
  return Bun.password.hash(bcryptInput(password), { algorithm: 'bcrypt', cost: BCRYPT_COST })
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return Bun.password.verify(bcryptInput(password), hash)
}

export function sanitizePrompt(input: string): string {
  return input
    .slice(0, 2000)
    .replace(/[<>]/g, '')
    .trim()
}
