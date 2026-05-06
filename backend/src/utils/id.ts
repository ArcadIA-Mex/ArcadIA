import { randomBytes } from 'crypto'

export function newId(): string {
  return randomBytes(16).toString('hex')
}

export function newInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let code = 'ARC-'
  for (let i = 0; i < 8; i++) {
    code += chars[Math.floor(Math.random() * chars.length)]
  }
  return code
}
