const BCRYPT_COST = 12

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
