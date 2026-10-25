import type { AssignmentQuestion, AssignmentType, CurriculumNode, CurriculumResponse } from '@/api';
import type { GradeAuditEntry, OpenAnswerGrade, ReviewStatus, Rubric, SubmissionReview } from '@/api/proposed';
import { resetPilot } from './pilot';

/**
 * In-memory database behind the MSW mocks, so actions persist within a session
 * (publish → appears in lists → student submits → teacher releases → student sees it).
 * Tests call resetDb() between cases.
 */

const now = Math.floor(Date.now() / 1000);
const day = 86_400;

export interface MockStudent {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  grade: number;
  group_name: string;
}

export interface MockTeacher {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  is_active: number;
  created_at: number;
  last_login: number | null;
}

export interface MockInvite {
  code: string;
  role: string;
  grade: number | null;
  group_name: string | null;
  used_by: string | null;
  used_at: number | null;
  expires_at: number;
  created_by_name: string;
}

export interface MockClass {
  id: string;
  teacher_ids: string[];
  grade: number;
  group_name: string;
  subject: string;
  is_active: number;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
  student_ids: string[];
  textbook_id?: string | null;
}

export interface MockAssignment {
  id: string;
  class_id: string;
  teacher_id: string;
  teacher_nombre: string;
  teacher_apellido: string;
  title: string;
  instructions: string;
  assignment_type: AssignmentType;
  questions: AssignmentQuestion[];
  max_score: number;
  due_at: number | null;
  created_at: number;
  assignment_number: number;
  rubric: Rubric | null;
}

export interface MockQuizQuestion {
  pregunta: string;
  opciones: string[];
  respuesta: string;
  explicacion: string;
  type: 'open' | 'mcq';
  fuentes: Array<{ libro: string; pagina: number | null; seccion?: string | null }>;
}

export interface MockQuiz {
  id: string;
  class_id: string;
  teacher_id: string;
  teacher_nombre: string;
  teacher_apellido: string;
  title: string;
  topic: string;
  questions: MockQuizQuestion[];
  time_limit_minutes: number | null;
  quiz_number: number;
  created_at: number;
}

export interface MockAttempt {
  id: string;
  quiz_id: string;
  student_id: string;
  started_at: number;
  deadline_at: number | null;
  answers: string[] | null;
  score: number | null;
  total: number | null;
  submitted_at: number | null;
  /** US-05 review state; missing on attempts created before submit. */
  auto_submitted?: boolean;
  open?: OpenAnswerGrade[];
  status?: ReviewStatus;
  released_at?: number | null;
}

export interface MockConcept {
  id: string;
  teacher_id: string;
  grade: number;
  group_name: string | null;
  subject: string;
  concepts: string[];
}

export interface MockBatchDoc {
  id: string;
  assignment_id: string;
  file_id: string | null;
  filename: string;
  student_id: string | null;
  match_status: 'matched' | 'unmatched' | 'manual';
  status: 'pending' | 'grading' | 'graded' | 'error';
  ai_score: number | null;
  ai_feedback: string | null;
  error_message: string | null;
  low_confidence: boolean;
  plagiarism: { status: 'clear' | 'possible_match'; source: string | null } | null;
  job_id: string | null;
}

export interface MockMaterial {
  id: string;
  teacher_id: string;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  unit_id: string;
  unit_name: string;
  class_ids: string[];
  status: 'processing' | 'ready' | 'failed';
  job_id: string | null;
  created_at: number;
  text: string;
}

export interface MockTextbookRequest {
  id: string;
  school_id: string;
  title: string;
  edition: string | null;
  isbn: string | null;
  grade: number | null;
  subject: string | null;
  file_id: string | null;
  status: 'requested' | 'approved' | 'rejected' | 'ingesting' | 'ready';
  rejection_reason: string | null;
  school_name: string;
  requested_by_name: string;
  created_at: number;
  updated_at: number;
  chapters: Array<{ title: string; page_start: number; page_end: number }>;
  job_id: string | null;
}

export interface MockNote {
  id: string;
  class_id: string;
  note_date: string;
  content: string;
  files: Array<{ id: string; note_id: string; filename: string; mime_type: string | null; file_size: number | null; created_at: number; file_id: string | null }>;
  created_at: number;
  updated_at: number;
}

export interface MockLimit {
  id: string;
  teacher_id: string;
  grade: number | null;
  group_name: string | null;
  daily_limit: number;
  busca_daily_limit: number;
  is_enabled: number;
}

export interface MockSubmission {
  id: string;
  assignment_id: string;
  student_id: string;
  content: string;
  submitted_at: number;
  review: SubmissionReview;
}

function review(partial: Partial<SubmissionReview> = {}): SubmissionReview {
  return {
    status: 'ungraded',
    original_ai_score: null,
    score: null,
    bonus_points: 0,
    feedback: null,
    criteria: null,
    approved_at: null,
    released_at: null,
    ...partial,
  };
}

const src = (pagina: number, excerpt: string) => ({
  chunkId: `ch-${pagina}`,
  libro: 'Saberes y pensamiento científico. Segundo grado',
  materia: 'Matemáticas',
  pagina,
  excerpt,
});

function seed() {
  const students: MockStudent[] = [
    { id: 'u-stu-1', nombre: 'Valeria', apellido: 'Ortiz Ramírez', email: 'estudiante@demo.mx', grade: 7, group_name: 'B' },
    { id: 's-2', nombre: 'Diego', apellido: 'Martínez López', email: 'diego.martinez@demo.mx', grade: 7, group_name: 'B' },
    { id: 's-3', nombre: 'Ximena', apellido: 'Cruz Flores', email: 'ximena.cruz@demo.mx', grade: 7, group_name: 'B' },
    { id: 's-4', nombre: 'Emiliano', apellido: 'Reyes Castillo', email: 'emiliano.reyes@demo.mx', grade: 7, group_name: 'B' },
    { id: 's-5', nombre: 'Regina', apellido: 'Vázquez Soto', email: 'regina.vazquez@demo.mx', grade: 8, group_name: 'A' },
    { id: 's-6', nombre: 'Santiago', apellido: 'Morales Díaz', email: 'santiago.morales@demo.mx', grade: 8, group_name: 'A' },
    { id: 's-7', nombre: 'Camila', apellido: 'Jiménez Ruiz', email: 'camila.jimenez@demo.mx', grade: 7, group_name: 'A' },
    // Demo login that has not seen the privacy notice yet (pilot v1).
    { id: 'u-stu-2', nombre: 'Mateo', apellido: 'Guerrero Paz', email: 'estudiante.nuevo@demo.mx', grade: 7, group_name: 'A' },
  ];

  const teachers: MockTeacher[] = [
    { id: 'u-doc-1', nombre: 'Guadalupe', apellido: 'Hernández Ríos', email: 'docente@demo.mx', is_active: 1, created_at: now - 90 * day, last_login: now - 3600 },
    { id: 'u-doc-2', nombre: 'Ana Sofía', apellido: 'Beltrán', email: 'ana.beltran@demo.mx', is_active: 1, created_at: now - 80 * day, last_login: now - 2 * day },
    { id: 'u-doc-3', nombre: 'Ricardo', apellido: 'Salgado Mena', email: 'ricardo.salgado@demo.mx', is_active: 1, created_at: now - 60 * day, last_login: null },
    { id: 'u-doc-4', nombre: 'Martha', apellido: 'Luna Ibarra', email: 'martha.luna@demo.mx', is_active: 0, created_at: now - 200 * day, last_login: now - 120 * day },
  ];

  const invites: MockInvite[] = [
    { code: 'ARC-7B2026Q', role: 'estudiante', grade: 7, group_name: 'B', used_by: 'Valeria Ortiz Ramírez', used_at: now - 40 * day, expires_at: now + 20 * day, created_by_name: 'Ricardo Salgado Mena' },
    { code: 'ARC-7B2026R', role: 'estudiante', grade: 7, group_name: 'B', used_by: null, used_at: null, expires_at: now + 20 * day, created_by_name: 'Ricardo Salgado Mena' },
    { code: 'ARC-DOC2026', role: 'docente', grade: null, group_name: null, used_by: null, used_at: null, expires_at: now - 2 * day, created_by_name: 'Ricardo Salgado Mena' },
  ];

  const aiSettings = {
    daily_cap: 30,
    busca_daily_cap: 10,
    class_overrides: [] as Array<{ class_id: string; daily_cap: number }>,
    updated_at: now - 10 * day as number | null,
    updated_by_name: 'Ricardo Salgado Mena' as string | null,
  };

  const classes: MockClass[] = [
    {
      id: 'c-1', teacher_ids: ['u-doc-1'], grade: 7, group_name: 'B', subject: 'Saberes y pensamiento científico',
      is_active: 1, day_of_week: 1, start_time: '08:00', end_time: '08:50', student_ids: ['u-stu-1', 's-2', 's-3', 's-4'],
    },
    {
      id: 'c-2', teacher_ids: ['u-doc-1'], grade: 8, group_name: 'A', subject: 'Saberes y pensamiento científico',
      is_active: 1, day_of_week: 3, start_time: '10:00', end_time: '10:50', student_ids: ['s-5', 's-6'],
    },
    {
      id: 'c-3', teacher_ids: ['u-doc-2'], grade: 7, group_name: 'B', subject: 'Ética, naturaleza y sociedades',
      is_active: 1, day_of_week: 2, start_time: '09:00', end_time: '09:50', student_ids: ['u-stu-1', 's-2', 's-3', 's-4'],
    },
  ];

  const qaQuestions: AssignmentQuestion[] = [
    {
      text: '¿Cuál es el valor de x en 3x + 5 = 20?',
      type: 'mcq',
      points: 20,
      options: ['x = 3', 'x = 5', 'x = 15', 'x = 25'],
      answer: 'x = 5',
      fuentes: [src(84, 'Para despejar x, resta 5 en ambos lados y divide entre 3.')],
    },
    {
      text: 'Explica con tus palabras qué significa "despejar" una incógnita.',
      type: 'open',
      points: 40,
      fuentes: [src(82, 'Despejar significa dejar la incógnita sola en un lado de la igualdad.')],
    },
    {
      text: 'En la ecuación 2x − 4 = 10, x = ____.',
      type: 'fill_blank',
      points: 20,
      answer: '7',
      fuentes: [src(85, 'Suma 4 en ambos lados: 2x = 14.')],
    },
    {
      text: 'Una ecuación lineal puede tener más de una solución.',
      type: 'true_false',
      points: 20,
      options: ['Verdadero', 'Falso'],
      answer: 'Falso',
      fuentes: [src(80, 'Una ecuación lineal con una incógnita tiene una sola solución.')],
    },
  ];

  const rubric: Rubric = {
    id: 'r-1',
    source_filename: 'rubrica-ecuaciones.docx',
    criteria: [
      { id: 'k-1', name: 'Procedimiento', description: 'Muestra los pasos para despejar.', max_points: 40 },
      { id: 'k-2', name: 'Resultado correcto', description: 'Llega al valor correcto de x.', max_points: 40 },
      { id: 'k-3', name: 'Comunicación', description: 'Explica con claridad y vocabulario matemático.', max_points: 20 },
    ],
  };

  const assignments: MockAssignment[] = [
    {
      id: 'a-1', class_id: 'c-1', teacher_id: 'u-doc-1', teacher_nombre: 'Guadalupe', teacher_apellido: 'Hernández Ríos',
      title: 'Ecuaciones lineales: práctica', instructions: 'Resuelve cada pregunta y explica tu procedimiento cuando se pida.',
      assignment_type: 'qa', questions: qaQuestions, max_score: 100, due_at: now + 3 * day, created_at: now - 2 * day,
      assignment_number: 4, rubric,
    },
    {
      id: 'a-0', class_id: 'c-1', teacher_id: 'u-doc-1', teacher_nombre: 'Guadalupe', teacher_apellido: 'Hernández Ríos',
      title: 'Fracciones en la vida diaria', instructions: 'Responde las preguntas sobre fracciones equivalentes.',
      assignment_type: 'qa',
      questions: [
        { text: '¿Qué fracción es equivalente a 2/4?', type: 'mcq', points: 50, options: ['1/2', '2/3', '3/4', '1/4'], answer: '1/2' },
        { text: 'Da un ejemplo de fracciones en tu vida diaria.', type: 'open', points: 50 },
      ],
      max_score: 100, due_at: now - 5 * day, created_at: now - 12 * day, assignment_number: 3, rubric: null,
    },
    {
      id: 'a-2', class_id: 'c-3', teacher_id: 'u-doc-2', teacher_nombre: 'Ana Sofía', teacher_apellido: 'Beltrán',
      title: 'Comprensión lectora: la Independencia de México',
      instructions: 'Lee las páginas 42 a 47 de tu libro y escribe un texto de una cuartilla sobre las causas de la Independencia.',
      assignment_type: 'comprehension', questions: [], max_score: 100, due_at: now + 4 * day, created_at: now - day,
      assignment_number: 2, rubric: null,
    },
  ];

  const answers = (a: string[]) => JSON.stringify({ answers: a });

  const submissions: MockSubmission[] = [
    {
      id: 'sub-1', assignment_id: 'a-1', student_id: 's-2', submitted_at: now - 20 * 3600,
      content: answers(['x = 5', 'Es dejar la x sola haciendo lo mismo en los dos lados.', '7', 'Falso']),
      review: review({
        status: 'draft', original_ai_score: 76, score: 76,
        feedback: 'Resolviste correctamente las preguntas cerradas. Tu explicación de "despejar" es correcta pero breve: menciona que se aplican operaciones inversas. Revisa la página 82 de tu libro para ampliar tu respuesta.',
        criteria: [
          { criterion_id: 'k-1', name: 'Procedimiento', score: 28, max_points: 40, comment: 'Menciona la idea central pero sin pasos concretos.' },
          { criterion_id: 'k-2', name: 'Resultado correcto', score: 40, max_points: 40, comment: 'Todos los resultados son correctos.' },
          { criterion_id: 'k-3', name: 'Comunicación', score: 8, max_points: 20, comment: 'Usa vocabulario informal; incluye "operación inversa".' },
        ],
      }),
    },
    {
      id: 'sub-2', assignment_id: 'a-1', student_id: 's-3', submitted_at: now - 30 * 3600,
      content: answers(['x = 15', 'Pasar los números al otro lado.', '6', 'Verdadero']),
      review: review({
        status: 'approved', original_ai_score: 32, score: 36, bonus_points: 0, approved_at: now - 10 * 3600,
        feedback: 'Revisa cómo despejar: en 3x + 5 = 20 primero resta 5 y después divide entre 3. Practica con los ejercicios de la página 84.',
        criteria: [
          { criterion_id: 'k-1', name: 'Procedimiento', score: 16, max_points: 40, comment: 'El orden de las operaciones no es correcto.' },
          { criterion_id: 'k-2', name: 'Resultado correcto', score: 8, max_points: 40, comment: 'Solo un resultado es correcto.' },
          { criterion_id: 'k-3', name: 'Comunicación', score: 12, max_points: 20, comment: 'Explica su idea, aunque es imprecisa.' },
        ],
      }),
    },
    {
      id: 'sub-3', assignment_id: 'a-1', student_id: 's-4', submitted_at: now - 3 * 3600,
      content: answers(['x = 5', 'Aislar la incógnita aplicando operaciones inversas en ambos lados de la igualdad.', '7', 'Falso']),
      review: review(),
    },
    {
      id: 'sub-0', assignment_id: 'a-0', student_id: 'u-stu-1', submitted_at: now - 8 * day,
      content: answers(['1/2', 'Cuando partimos una pizza en 8 rebanadas y como 2, comí 2/8 = 1/4.']),
      review: review({
        status: 'released', original_ai_score: 72, score: 80, bonus_points: 10, approved_at: now - 7 * day, released_at: now - 7 * day,
        feedback: 'Muy buen ejemplo de la vida diaria y simplificaste correctamente 2/8. ¡Buen trabajo!',
      }),
    },
  ];

  const audit: Record<string, GradeAuditEntry[]> = {
    'sub-1': [{ id: 'au-1', action: 'ai_draft', actor_name: 'ArcadIA (IA)', at: now - 19 * 3600, old_score: null, new_score: 76, note: null }],
    'sub-2': [
      { id: 'au-2', action: 'ai_draft', actor_name: 'ArcadIA (IA)', at: now - 29 * 3600, old_score: null, new_score: 32, note: null },
      { id: 'au-3', action: 'edit', actor_name: 'Guadalupe Hernández Ríos', at: now - 10 * 3600, old_score: 32, new_score: 36, note: 'Ajuste en procedimiento' },
      { id: 'au-4', action: 'approve', actor_name: 'Guadalupe Hernández Ríos', at: now - 10 * 3600, old_score: 36, new_score: 36, note: null },
    ],
  };

  const libro = 'Saberes y pensamiento científico. Segundo grado';
  const quizzes: MockQuiz[] = [
    {
      id: 'q-1', class_id: 'c-1', teacher_id: 'u-doc-1', teacher_nombre: 'Guadalupe', teacher_apellido: 'Hernández Ríos',
      title: 'Cuestionario 3', topic: 'Ecuaciones lineales', time_limit_minutes: 15, quiz_number: 3, created_at: now - 2 * day,
      questions: [
        { type: 'mcq', pregunta: '¿Cuál es el valor de x en x + 7 = 12?', opciones: ['x = 4', 'x = 5', 'x = 19', 'x = 7'], respuesta: 'x = 5', explicacion: 'Resta 7 en ambos lados.', fuentes: [{ libro, pagina: 80, seccion: 'Despejar una incógnita' }] },
        { type: 'mcq', pregunta: '¿Qué operación deshace una multiplicación?', opciones: ['La suma', 'La resta', 'La división', 'La potencia'], respuesta: 'La división', explicacion: 'Dividir es la operación inversa de multiplicar.', fuentes: [{ libro, pagina: 82, seccion: 'Despejar una incógnita' }] },
        { type: 'open', pregunta: 'Explica con tus palabras cómo resolverías 2x + 3 = 11.', opciones: [], respuesta: '', explicacion: 'Resta 3 y divide entre 2: x = 4.', fuentes: [{ libro, pagina: 84, seccion: 'Problemas con ecuaciones' }] },
      ],
    },
    {
      id: 'q-0', class_id: 'c-1', teacher_id: 'u-doc-1', teacher_nombre: 'Guadalupe', teacher_apellido: 'Hernández Ríos',
      title: 'Cuestionario 2', topic: 'Fracciones y decimales', time_limit_minutes: null, quiz_number: 2, created_at: now - 9 * day,
      questions: [
        { type: 'mcq', pregunta: '¿Cuánto es 0.5 como fracción?', opciones: ['1/5', '1/2', '5/1', '2/5'], respuesta: '1/2', explicacion: '0.5 = 5/10 = 1/2.', fuentes: [{ libro, pagina: 62, seccion: 'Fracciones y decimales' }] },
        { type: 'mcq', pregunta: '¿Qué fracción es mayor?', opciones: ['1/3', '1/4', '1/5', '1/6'], respuesta: '1/3', explicacion: 'Con el mismo numerador, gana el denominador menor.', fuentes: [{ libro, pagina: 64, seccion: 'Fracciones y decimales' }] },
      ],
    },
  ];

  const attempts: MockAttempt[] = [
    { id: 'att-0', quiz_id: 'q-0', student_id: 'u-stu-1', started_at: now - 8 * day - 600, deadline_at: null, answers: ['1/2', '1/4'], score: 1, total: 2, submitted_at: now - 8 * day, status: 'released', released_at: now - 8 * day },
    { id: 'att-1', quiz_id: 'q-0', student_id: 's-2', started_at: now - 8 * day - 900, deadline_at: null, answers: ['1/2', '1/3'], score: 2, total: 2, submitted_at: now - 8 * day, status: 'released', released_at: now - 8 * day },
    {
      id: 'att-2', quiz_id: 'q-1', student_id: 's-2', started_at: now - day - 840, deadline_at: now - day + 60, answers: ['x = 5', 'La división', 'Le resto 3 a los dos lados y luego divido entre 2, entonces x = 4.'],
      score: 2, total: 2, submitted_at: now - day, status: 'draft', released_at: null,
      open: [{ question_index: 2, ai_score: 1, ai_feedback: 'Describe los dos pasos en orden y llega al valor correcto.', score: null, feedback: null }],
    },
    {
      id: 'att-3', quiz_id: 'q-1', student_id: 's-3', started_at: now - day - 900, deadline_at: now - day, answers: ['x = 19', 'La división', 'divido'],
      score: 1, total: 2, submitted_at: now - day, auto_submitted: true, status: 'draft', released_at: null,
      open: [{ question_index: 2, ai_score: 0.5, ai_feedback: 'Menciona la división, pero falta restar 3 primero y no llega al valor de x.', score: null, feedback: null }],
    },
  ];

  const concepts: MockConcept[] = [
    { id: 'kc-1', teacher_id: 'u-doc-1', grade: 7, group_name: 'B', subject: 'Saberes y pensamiento científico', concepts: ['Ecuación', 'Incógnita', 'Operación inversa', 'Igualdad'] },
  ];

  const batchDocs: MockBatchDoc[] = [
    {
      id: 'bd-1', assignment_id: 'a-2', file_id: null, filename: 'cruz_ximena_independencia.pdf', student_id: 's-3', match_status: 'matched',
      status: 'graded', ai_score: 68, ai_feedback: 'Identifica las causas sociales pero no menciona las económicas. Cita el libro en una ocasión.',
      error_message: null, low_confidence: false, plagiarism: { status: 'clear', source: null }, job_id: null,
    },
    {
      id: 'bd-2', assignment_id: 'a-2', file_id: null, filename: 'IMG_2041.jpg', student_id: null, match_status: 'unmatched',
      status: 'graded', ai_score: 55, ai_feedback: 'Texto manuscrito legible en su mayoría; la conclusión está incompleta.',
      error_message: null, low_confidence: true, plagiarism: { status: 'clear', source: null }, job_id: null,
    },
  ];

  const materials: MockMaterial[] = [
    {
      id: 'm-1', teacher_id: 'u-doc-1', title: 'Presentación: despejar ecuaciones', filename: 'despejar-ecuaciones.pptx',
      mime_type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', size_bytes: 3_400_000,
      unit_id: 'c-1-u1', unit_name: 'Ecuaciones lineales', class_ids: ['c-1'], status: 'ready', job_id: null, created_at: now - 6 * day,
      text: 'Balanza de ecuaciones. Operaciones inversas. Ejemplos resueltos paso a paso.',
    },
    {
      id: 'm-2', teacher_id: 'u-doc-1', title: 'Ejercicios de proporcionalidad', filename: 'proporcionalidad.pdf', mime_type: 'application/pdf',
      size_bytes: 1_200_000, unit_id: 'c-1-u2', unit_name: 'Proporcionalidad directa', class_ids: ['c-1', 'c-2'], status: 'ready', job_id: null,
      created_at: now - 3 * day, text: 'Tablas de variación, constante de proporcionalidad, problemas de recetas y mapas.',
    },
  ];

  const textbookRequests: MockTextbookRequest[] = [
    {
      id: 'tr-1', school_id: 'sch-demo', title: 'History for the IB Diploma: Paper 2', edition: '2a edición', isbn: '9781510432321', grade: 11,
      subject: 'Historia', file_id: null, status: 'requested', rejection_reason: null, school_name: 'Secundaria Técnica No. 42 "Lázaro Cárdenas"',
      requested_by_name: 'Ricardo Salgado Mena', created_at: now - 2 * day, updated_at: now - 2 * day, chapters: [], job_id: null,
    },
    {
      id: 'tr-0', school_id: 'sch-demo', title: 'Matemáticas 2. Editorial Santillana', edition: '2024', isbn: '9786070140000', grade: 7,
      subject: 'Matemáticas', file_id: null, status: 'ready', rejection_reason: null, school_name: 'Secundaria Técnica No. 42 "Lázaro Cárdenas"',
      requested_by_name: 'Ricardo Salgado Mena', created_at: now - 30 * day, updated_at: now - 20 * day, job_id: null,
      chapters: [
        { title: 'Números con signo', page_start: 10, page_end: 34 },
        { title: 'Ecuaciones lineales', page_start: 35, page_end: 62 },
        { title: 'Proporcionalidad', page_start: 63, page_end: 90 },
      ],
    },
  ];

  const notes: MockNote[] = [
    {
      id: 'n-1', class_id: 'c-1', note_date: new Date((now - day) * 1000).toISOString().slice(0, 10),
      content: 'Repasamos despejes de un paso. Varios estudiantes confunden el orden de las operaciones; retomar con la balanza el lunes.',
      files: [], created_at: now - day, updated_at: now - day,
    },
  ];

  const teacherLimits: MockLimit[] = [
    { id: 'lim-1', teacher_id: 'u-doc-1', grade: 7, group_name: 'B', daily_limit: 25, busca_daily_limit: 10, is_enabled: 1 },
  ];

  const lessons: import('@/api/proposed').LessonPlan[] = [];
  const decks: import('@/api/proposed').SlideDeck[] = [];

  const promptCounts: Record<string, number> = { 'u-stu-1': 12, 'u-stu-1:busca': 3 };

  const curriculum: Record<string, CurriculumResponse> = {
    'c-1': curriculumFor('c-1', 7),
    'c-2': curriculumFor('c-2', 8),
  };

  return { students, teachers, invites, aiSettings, classes, assignments, submissions, audit, curriculum, quizzes, attempts, concepts, promptCounts, batchDocs, materials, textbookRequests, notes, teacherLimits, lessons, decks };
}

function node(id: string, title: string, depth: number, pageStart: number, pageEnd: number, children: CurriculumNode[] = []): CurriculumNode {
  return { id, title, depth, pageStart, pageEnd, isExactScience: true, children };
}

function curriculumFor(classId: string, grade: number): CurriculumResponse {
  const book = grade === 7 ? 'Saberes y pensamiento científico. Segundo grado' : 'Saberes y pensamiento científico. Tercer grado';
  return {
    classId,
    grade,
    subject: 'Saberes y pensamiento científico',
    subjectChunkCount: 3339,
    books: [
      {
        title: book,
        disciplines: [
          {
            name: 'Matemáticas',
            chunkCount: 1420,
            isExactScience: true,
            units: [
              node(`${classId}-u1`, 'Ecuaciones lineales', 1, 78, 96, [
                node(`${classId}-u1s1`, 'Despejar una incógnita', 2, 80, 85),
                node(`${classId}-u1s2`, 'Problemas con ecuaciones', 2, 86, 96),
              ]),
              node(`${classId}-u2`, 'Proporcionalidad directa', 1, 97, 112, [
                node(`${classId}-u2s1`, 'Tablas de variación', 2, 98, 104),
              ]),
              node(`${classId}-u3`, 'Fracciones y decimales', 1, 60, 77),
            ],
          },
          {
            name: 'Biología',
            chunkCount: 980,
            isExactScience: false,
            units: [
              node(`${classId}-u4`, 'La célula', 1, 120, 138, [node(`${classId}-u4s1`, 'Célula animal y vegetal', 2, 124, 130)]),
              node(`${classId}-u5`, 'Nutrición humana', 1, 139, 152),
            ],
          },
        ],
      },
    ],
  };
}

export let db = seed();

export function resetDb() {
  db = seed();
  resetPilot();
}
