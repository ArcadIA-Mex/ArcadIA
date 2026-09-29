import type { Page } from '@playwright/test';

/**
 * Generated question/option/explanation text lives in editable <input>/
 * <textarea> values, not in the DOM's text content — .innerText() on the
 * page returns only static labels ("Question", "Options…"). Read values
 * directly.
 */
export async function scrapeInputValues(page: Page): Promise<string[]> {
  const inputs = await page.locator('input, textarea').all();
  const values: string[] = [];
  for (const input of inputs) {
    const v = await input.inputValue().catch(() => null);
    if (v && v.trim()) values.push(v.trim());
  }
  return values;
}

export function printBlock(title: string, lines: string[]) {
  console.log(`\n${'='.repeat(70)}\n${title}\n${'='.repeat(70)}`);
  if (lines.length === 0) {
    console.log('(nothing captured)');
  } else {
    lines.forEach((l, i) => console.log(`${i + 1}. ${l}`));
  }
}

/** Clicks a button or link by its accessible name, falling back to visible text. */
export async function clickText(page: Page, text: string, opts: { exact?: boolean } = { exact: true }) {
  const byRole = page.getByRole('button', { name: text, exact: opts.exact }).or(page.getByRole('link', { name: text, exact: opts.exact }));
  if (await byRole.count()) return byRole.first().click();
  await page.getByText(text, opts).first().click();
}
