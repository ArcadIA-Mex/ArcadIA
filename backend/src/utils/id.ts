import { randomBytes } from 'crypto'

export function newId(): string {
  return randomBytes(16).toString('hex')
}

// 32 characters with no look-alikes (no I, O, 0 or 1). 256 is a multiple of 32, so byte % 32 is unbiased.
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** An invite code like ARC-7QK2M9XD, from a cryptographically secure source. */
export function newInviteCode(): string {
  return 'ARC-' + Array.from(randomBytes(8), b => INVITE_ALPHABET[b % INVITE_ALPHABET.length]).join('')
}
