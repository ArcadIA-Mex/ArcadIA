import { expect, test } from 'bun:test'
import { csvCell } from '../../src/utils/csv'

test('quotes cells and doubles embedded quotes', () => {
  expect(csvCell('Pérez, Ana')).toBe('"Pérez, Ana"')
  expect(csvCell('dijo "hola"')).toBe('"dijo ""hola"""')
  expect(csvCell(null)).toBe('""')
  expect(csvCell(18.5)).toBe('"18.5"')
})

test('keeps spreadsheet formulas in student text from running', () => {
  for (const attack of ['=HYPERLINK("http://x","clic")', '+1+1', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) {
    expect(csvCell(attack).startsWith(`"'`)).toBe(true)
  }
  expect(csvCell(-3)).toBe('"-3"')
})
