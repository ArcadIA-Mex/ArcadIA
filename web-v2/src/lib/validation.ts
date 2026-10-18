import type { MessageKey } from '@/i18n';
export function validateField(value: string, type: 'text' | 'email' | 'password' | 'url' = 'text', optional = false): MessageKey | undefined {
  if (!value.trim()) return optional ? undefined : 'v2.required';
  if (type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) return 'v2.emailInvalid';
  if (type === 'password' && value.length < 8) return 'v2.passwordShort';
  if (type === 'url') {
    try { if (!['http:', 'https:'].includes(new URL(value.trim()).protocol)) return 'v2.urlInvalid'; }
    catch { return 'v2.urlInvalid'; }
  }
}
export function focusFirstInvalid(form: HTMLFormElement) {
  requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}
