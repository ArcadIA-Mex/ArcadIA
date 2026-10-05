/**
 * Retrieval-layer tests.
 * Covers EXTRA-05 D2 (accent asymmetry), D3 (unordered LIKE) and D7 (scoring bypass).
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import {
  buildContext,
  searchChunks,
  searchChunksForSubject,
  searchChunksForSubjectQuiz,
} from '../../src/services/rag'
import { insertChunk, resetAll, SUBJECT_1 } from '../helpers/fixtures'
import { installFixedAI } from '../helpers/ai'

beforeEach(() => {
  resetAll()
  // searchChunksForSubjectQuiz calls the AI topic expander on its slow path.
  installFixedAI('geometria, triangulos')
})

/**
 * These chunks are inserted FTS-invisible so retrieval must fall through to the
 * LIKE strategy. With FTS available its tokenizer folds diacritics and ranks by
 * relevance, masking both defects.
 */
describe('D2 — accented terms are matchable via the LIKE fallback', () => {
  beforeEach(() => {
    insertChunk({
      grade: 7,
      subject: SUBJECT_1,
      skipFtsRebuild: true,
      content:
        'La fracción es una parte de un entero. Para sumar fracciones con distinto ' +
        'denominador se busca el mínimo común múltiplo de los denominadores.',
    })
  })

  test('finds an accented term when the query is accented', async () => {
    expect((await searchChunks('fracción', 7, 5)).length).toBeGreaterThan(0)
  })

  test('finds an accented term when the query is unaccented', async () => {
    expect((await searchChunks('fraccion', 7, 5)).length).toBeGreaterThan(0)
  })

  test('finds other accented vocabulary from the same chunk', async () => {
    expect((await searchChunks('mínimo', 7, 5)).length).toBeGreaterThan(0)
    expect((await searchChunks('múltiplo', 7, 5)).length).toBeGreaterThan(0)
  })

  /**
   * Known remaining gap, documented in EXTRA-05 D2.
   *
   * LIKE cannot fold accents on the content side: matching "multiplo" against
   * stored "múltiplo" needs a normalized shadow column, and bun:sqlite exposes
   * no custom-function hook to do it in SQL. Deferred to the TASK-03 backfill,
   * which adds `content_norm` in the same pass as embeddings.
   *
   * This is not a live defect in production: chunks inserted by the import
   * scripts ARE in the FTS index, whose tokenizer folds diacritics both ways.
   * It only bites FTS-invisible rows (EXTRA-05 D9).
   */
  test('unaccented query against accented content: still unmatched via LIKE', async () => {
    expect((await searchChunks('multiplo', 7, 5))).toHaveLength(0)
  })

  test('but FTS handles that direction once the chunk is indexed', async () => {
    insertChunk({
      grade: 7,
      subject: SUBJECT_1,
      content: 'El múltiplo común de dos números es divisible entre ambos.',
    })
    expect((await searchChunks('multiplo', 7, 5)).length).toBeGreaterThan(0)
  })

  test('still returns nothing for a genuinely absent term', async () => {
    expect((await searchChunks('fotosíntesis', 7, 5))).toHaveLength(0)
  })
})

describe('D3 — LIKE results are ranked, not arbitrary', () => {
  test('a chunk matching more query terms outranks one matching fewer', async () => {
    // Inserted worst-first: with no ORDER BY, insertion order decided the slice.
    insertChunk({
      id: 'chunk-one-term',
      grade: 7,
      subject: SUBJECT_1,
      skipFtsRebuild: true,
      content: 'Los triangulos aparecen en muchas figuras geometricas del entorno.',
    })
    insertChunk({
      id: 'chunk-two-terms',
      grade: 7,
      subject: SUBJECT_1,
      skipFtsRebuild: true,
      content:
        'La desigualdad del triangulo establece que la suma de dos lados ' +
        'siempre es mayor que el tercer lado del triangulo.',
    })

    const results = (await searchChunksForSubject('desigualdad triangulo', 7, SUBJECT_1, 5))
    expect(results.length).toBeGreaterThanOrEqual(2)
    expect(results[0].id).toBe('chunk-two-terms')
  })

  test('the LIMIT keeps the best matches, not the first inserted', async () => {
    // Five decoys sharing one term, then the only chunk matching both.
    for (let i = 0; i < 5; i++) {
      insertChunk({
        id: `decoy-${i}`,
        grade: 7,
        subject: SUBJECT_1,
        skipFtsRebuild: true,
        content: `Texto ${i} sobre triangulos en el entorno cotidiano.`,
      })
    }
    insertChunk({
      id: 'best',
      grade: 7,
      subject: SUBJECT_1,
      skipFtsRebuild: true,
      content: 'La desigualdad del triangulo relaciona los lados del triangulo.',
    })

    const top = (await searchChunksForSubject('desigualdad triangulo', 7, SUBJECT_1, 2)).map((c) => c.id)
    expect(top).toContain('best')
  })

  test('ranking is stable across repeated identical queries', async () => {
    for (let i = 0; i < 6; i++) {
      insertChunk({
        id: `chunk-${i}`,
        grade: 7,
        subject: SUBJECT_1,
        skipFtsRebuild: true,
        content: `Texto ${i} sobre triangulos y sus angulos interiores.`,
      })
    }
    const first = (await searchChunksForSubject('triangulos angulos', 7, SUBJECT_1, 3)).map((c) => c.id)
    const second = (await searchChunksForSubject('triangulos angulos', 7, SUBJECT_1, 3)).map((c) => c.id)
    expect(first).toEqual(second)
  })
})

describe('D7 — relevance scoring is not bypassed on the fast path', () => {
  /**
   * The drift scenario from the PDF. Every chunk mentions "matematicas", so a
   * keyword search for "geometria matematicas" returns all of them. Only two
   * are actually about geometry; "matematicas" is a subject-level stopword.
   * The unscored fast path used to hand all five to the model.
   */
  beforeEach(() => {
    insertChunk({
      id: 'geo-1',
      grade: 7,
      subject: SUBJECT_1,
      content: 'En matematicas la geometria estudia los triangulos y sus angulos interiores.',
    })
    insertChunk({
      id: 'geo-2',
      grade: 7,
      subject: SUBJECT_1,
      content: 'La geometria plana en matematicas incluye el calculo del perimetro y el area.',
    })
    insertChunk({
      id: 'primos-1',
      grade: 7,
      subject: SUBJECT_1,
      content: 'En matematicas un numero primo solo es divisible entre uno y si mismo.',
    })
    insertChunk({
      id: 'primos-2',
      grade: 7,
      subject: SUBJECT_1,
      content: 'Las matematicas clasifican los numeros racionales e irracionales.',
    })
    insertChunk({
      id: 'estad-1',
      grade: 7,
      subject: SUBJECT_1,
      content: 'En matematicas la media aritmetica resume un conjunto de datos.',
    })
  })

  test('drops chunks that contain no topic-specific term', async () => {
    const results = await searchChunksForSubjectQuiz('geometria matematicas', 7, SUBJECT_1, 10)
    const ids = results.map((c) => c.id)

    expect(ids).toContain('geo-1')
    expect(ids).toContain('geo-2')
    // These are in-subject but off-topic — exactly the contamination reported.
    expect(ids).not.toContain('primos-1')
    expect(ids).not.toContain('primos-2')
    expect(ids).not.toContain('estad-1')
  })

  test('a subject-wide query still returns content rather than failing closed', async () => {
    // "matematicas" alone is a stopword, so there is no topic to score against;
    // scoring must degrade to pass-through rather than emptying the result.
    const results = await searchChunksForSubjectQuiz('matematicas', 7, SUBJECT_1, 10)
    expect(results.length).toBeGreaterThan(0)
  })
})

describe('buildContext', () => {
  test('emits a citable source header per chunk', () => {
    const ctx = buildContext([
      {
        id: 'c1',
        grade: 7,
        subject: SUBJECT_1,
        bookTitle: 'Libro de Saberes',
        content: 'Contenido de prueba.',
        pageApprox: 137,
      },
    ])
    expect(ctx).toContain('[Fuente 1: Libro de Saberes, pág. 137')
    expect(ctx).toContain('Contenido de prueba.')
  })

  test('returns an empty string when there is nothing to cite', () => {
    expect(buildContext([])).toBe('')
  })
})
