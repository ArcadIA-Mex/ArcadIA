import { neutralizeCell, parseCsv, toCsv } from './csv';

describe('parseCsv', () => {
  it('reads quoted fields, escaped quotes, CRLF and a BOM', () => {
    const text = '\uFEFFnombre,nota\r\n"Ortiz, Valeria","dijo ""hola"""\r\nDiego,ok\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ['nombre', 'nota'],
      ['Ortiz, Valeria', 'dijo "hola"'],
      ['Diego', 'ok'],
    ]);
  });

  it('detects semicolon-separated files from Excel', () => {
    expect(parseCsv('a;b;c\n1;2;3')).toEqual([
      ['a', 'b', 'c'],
      ['1', '2', '3'],
    ]);
  });

  it('keeps line breaks inside quoted fields', () => {
    expect(parseCsv('a,b\n"uno\ndos",x')).toEqual([
      ['a', 'b'],
      ['uno\ndos', 'x'],
    ]);
  });
});

describe('CSV injection', () => {
  it.each(['=SUM(A1:A2)', '+52 55', '-1', '@cmd', '\t=1'])('neutralizes %j', (v) => {
    expect(neutralizeCell(v)).toBe(`'${v}`);
  });

  it('leaves ordinary text alone', () => {
    expect(neutralizeCell('Valeria')).toBe('Valeria');
    expect(neutralizeCell('a=b')).toBe('a=b');
  });

  it('neutralizes and quotes every exported cell', () => {
    const csv = toCsv([
      ['fila', 'error'],
      [2, '=HYPERLINK("http://x")'],
    ]);
    expect(csv).toBe('\uFEFFfila,error\r\n2,"\'=HYPERLINK(""http://x"")"\r\n');
  });
});
