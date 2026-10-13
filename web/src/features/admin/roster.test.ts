import { parseGrade, parseRoster, rosterTemplate } from './roster';

describe('parseGrade', () => {
  it.each([
    ['2° de secundaria', 7],
    ['1 secundaria', 6],
    ['3ro de secundaria', 8],
    ['5° semestre', 11],
    ['6 prepa', 12],
    ['7', 7],
    ['10', 10],
  ])('%s → %s', (input, grade) => {
    expect(parseGrade(input)).toBe(grade);
  });

  it.each(['4° de secundaria', '2° semestre', '9', 'segundo', ''])('rejects %j', (input) => {
    expect(parseGrade(input)).toBeNull();
  });
});

describe('parseRoster', () => {
  const header = 'nombre,apellido,email,rol,grado,grupo';

  it('accepts the template as is', () => {
    const r = parseRoster(rosterTemplate());
    expect(r.ok && r.rows.every((row) => row.issues.length === 0)).toBe(true);
  });

  it('flags missing fields, bad email, role, grade, group and duplicates per row', () => {
    const r = parseRoster(
      [
        header,
        'Ana,López,ana@escuela.mx,estudiante,2° de secundaria,B',
        ',Cruz,correo-malo,estudiante,9° de secundaria,ABCD',
        'Luis,Paz,luis@escuela.mx,director,,',
        'Ana,Otra,ANA@escuela.mx,docente,,',
      ].join('\n'),
    );
    if (!r.ok) throw new Error('parse failed');
    const [ok, bad, role, dup] = r.rows;
    expect(ok!.issues).toEqual([]);
    expect(ok!.value).toMatchObject({ email: 'ana@escuela.mx', grado: 7, grupo: 'B' });
    expect(bad!.row).toBe(3);
    expect(bad!.issues.map((i) => i.code)).toEqual(['required', 'email', 'grade', 'group']);
    expect(role!.issues.map((i) => i.code)).toEqual(['role']);
    expect(dup!.issues).toEqual([{ field: 'email', code: 'duplicate', detail: '2' }]);
  });

  it('explains missing columns and empty files', () => {
    expect(parseRoster('nombre,email\nAna,ana@x.mx')).toEqual({ ok: false, reason: 'columns', missing: ['apellido', 'rol', 'grado', 'grupo'] });
    expect(parseRoster(header)).toEqual({ ok: false, reason: 'empty' });
  });

  it('rejects emails a spreadsheet would treat as a formula', () => {
    const r = parseRoster(`${header}\nMarta,Luna,=cmd@escuela.mx,docente,,\nLuis,Paz,+52@escuela.mx,docente,,`);
    expect(r.ok && r.rows.map((row) => row.issues.map((i) => i.code))).toEqual([['email'], ['email']]);
  });

  it('does not require grade or group for teachers', () => {
    const r = parseRoster(`${header}\nMarta,Luna,marta@escuela.mx,Maestra,,`);
    expect(r.ok && r.rows[0]!.value).toMatchObject({ rol: 'docente', grado: null, grupo: null });
  });
});
