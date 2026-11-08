import type { AssessmentDraft } from '@shared/assessments/draftContract';
import type { AssistantTurn } from '@shared/assistant/contract';
import type { StudentAssistantTurn } from '@shared/assistant/studentContract';
import type { LessonPlan } from '@shared/lessons/lessonPlanContract';
import type { StudyItem } from '@shared/study/studyContract';
import type { AssignmentQuestion, AssignmentType, CurriculumNode, CurriculumResponse, SubmissionFile } from '@/api';
import type { GradeAuditEntry, OpenAnswerGrade, ReviewStatus, Rubric, SubmissionReview } from '@/api/proposed';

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
  rubricSource?: string;
  rubricPlan?: import('@/api/rubric').RubricPlan;
  rubricVersion?: number;
  papers?: Array<{id:string; file:SubmissionFile; studentId?:string; submissionId?:string; status:'pending'|'error'|'graded'}>;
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
  gradingError?: string;
  regradeGuidance?: string;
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

  const promptCounts: Record<string, number> = { 'u-stu-1': 12, 'u-stu-1:busca': 3 };

  const curriculum: Record<string, CurriculumResponse> = {
    'c-1': curriculumFor('c-1', 7),
    'c-2': curriculumFor('c-2', 8),
  };

  /** Unpublished assessments, stored with their owner the way the backend's assessment_drafts table does. */
  const drafts: Array<AssessmentDraft & { teacherId: string }> = [];
  /** Assistant turns, like the backend's assistant_turns and assistant_actions tables. */
  const assistantTurns: Array<AssistantTurn & { teacherId: string }> = [];
  /** Lesson plans, stored with their owner the way the backend's lesson_plans table does. */
  const lessons: MockLesson[] = seedLessons();
  /** Mi estudio items, stored with their owner the way the backend's student_study_items table does. */
  const studyItems: MockStudyItem[] = seedStudyItems();
  /** Student assistant turns, like the backend's assistant_turns rows with role estudiante. */
  const studentTurns: Array<StudentAssistantTurn & { studentId: string }> = [];
  return { students, teachers, invites, aiSettings, classes, assignments, submissions, audit, curriculum, quizzes, attempts, concepts, promptCounts, notes, teacherLimits, drafts, assistantTurns, lessons, studyItems, studentTurns };
}

export type MockLesson = LessonPlan & { teacherId: string };
export type MockStudyItem = StudyItem & { studentId: string };

const BOOK_2 = 'Saberes y pensamiento científico. Segundo grado';
const BOOK_3 = 'Saberes y pensamiento científico. Tercer grado';
const SABERES = 'Saberes y pensamiento científico';
const isoDay = (offsetDays: number) => new Date((now + offsetDays * 86400) * 1000).toISOString().slice(0, 10);

/** Two plans for the demo teacher. The first one's cierre has no textbook source, so the editor shows "sin fuente". */
function seedLessons(): MockLesson[] {
  const source = (libro: string, pagina: number, excerpt: string) => ({ chunkId: `chunk-demo-${libro.length}-${pagina}`, libro, materia: SABERES, pagina, excerpt });
  return [
    {
      id: 'l-1', teacherId: 'u-doc-1', classId: 'c-1', grade: 7, groupName: 'B', subject: SABERES,
      title: 'Despejar la incógnita en ecuaciones lineales', topic: 'Ecuaciones lineales', unitId: 'c-1-u1',
      minutes: 50, lessonDate: isoDay(1), revision: 1, createdAt: now - 2 * 86400, updatedAt: now - 2 * 86400,
      content: {
        version: 1,
        objective: 'Resolver ecuaciones lineales de la forma ax + b = c despejando la incógnita paso a paso.',
        sections: {
          inicio: {
            minutes: 10,
            activities: [
              'Plantea en el pizarrón: "Pensé un número, lo multipliqué por 3 y le sumé 4; obtuve 19. ¿Qué número pensé?"',
              'Pide a tres alumnos que expliquen cómo lo resolvieron sin escribir una ecuación.',
            ],
            fuentes: [source(BOOK_2, 80, 'Una ecuación es una igualdad en la que hay un valor desconocido, llamado incógnita.')],
          },
          desarrollo: {
            minutes: 30,
            activities: [
              'Con el libro, muestra cómo traducir el acertijo a la ecuación 3x + 4 = 19.',
              'Resuelve con el grupo dos ecuaciones despejando la incógnita: primero se resta y después se divide en ambos lados.',
              'En parejas, resuelven los problemas de la página 86 y comprueban su resultado sustituyendo el valor de x.',
            ],
            fuentes: [
              source(BOOK_2, 81, 'Para despejar la incógnita se aplica la misma operación en ambos miembros de la igualdad.'),
              source(BOOK_2, 86, 'Resuelve los siguientes problemas planteando una ecuación de primer grado.'),
            ],
          },
          cierre: {
            minutes: 10,
            activities: [
              'Cada pareja escribe un acertijo propio y otra pareja lo resuelve con una ecuación.',
              'Recapitula en grupo los pasos para despejar una incógnita.',
            ],
            fuentes: [],
          },
        },
        materials: ['Libro de texto, páginas 80 a 96', 'Cuaderno', 'Tarjetas con acertijos'],
        assessment: 'Boleto de salida: resuelve 5x − 7 = 18 y explica cada paso en una línea.',
      },
    },
    {
      id: 'l-2', teacherId: 'u-doc-1', classId: 'c-2', grade: 8, groupName: 'A', subject: SABERES,
      title: 'Tablas de variación proporcional', topic: 'Proporcionalidad directa', unitId: 'c-2-u2',
      minutes: 45, lessonDate: null, revision: 3, createdAt: now - 6 * 86400, updatedAt: now - 5 * 86400,
      content: {
        version: 1,
        objective: 'Reconocer una relación de proporcionalidad directa en una tabla y calcular su constante.',
        sections: {
          inicio: {
            minutes: 8,
            activities: ['Pregunta cuánto cuestan 2, 4 y 8 cuadernos si uno cuesta 15 pesos y anota las respuestas en una tabla.'],
            fuentes: [source(BOOK_3, 98, 'Dos cantidades son directamente proporcionales cuando al multiplicar una por un número, la otra se multiplica por el mismo número.')],
          },
          desarrollo: {
            minutes: 30,
            activities: [
              'Lee con el grupo la explicación de la página 98 sobre la constante de proporcionalidad.',
              'En equipos, completan las tablas de variación del libro y calculan la constante de cada una.',
            ],
            fuentes: [source(BOOK_3, 100, 'La constante de proporcionalidad se obtiene al dividir cualquier valor de una cantidad entre su correspondiente.')],
          },
          cierre: {
            minutes: 7,
            activities: ['Cada equipo presenta una tabla y explica si es proporcional o no.'],
            fuentes: [source(BOOK_3, 104, 'No toda tabla de variación representa una relación proporcional.')],
          },
        },
        materials: ['Libro de texto, páginas 97 a 104', 'Calculadora'],
        assessment: 'Ejercicio breve: decide si dos tablas son proporcionales y calcula la constante de la que sí lo es.',
      },
    },
  ];
}

/**
 * Mi estudio for the demo student: flashcards on a section, a study plan that links a
 * section and open work, and a practice quiz with a last attempt.
 */
function seedStudyItems(): MockStudyItem[] {
  const src = (pagina: number, excerpt: string) => ({ chunkId: `chunk-demo-study-${pagina}`, libro: BOOK_2, materia: SABERES, pagina, excerpt });
  const section = (id: string, title: string) => ({ type: 'textbook_section' as const, subject: SABERES, id, title });
  return [
    {
      id: 'st-1', studentId: 'u-stu-1', kind: 'flashcards', subject: SABERES, sectionId: 'c-1-u1s1',
      title: 'Despejar una incógnita', revision: 1, createdAt: now - 3 * day, updatedAt: now - 2 * day,
      lastAttempt: { score: 3, total: 5, known: [0, 1, 3], submittedAt: now - 2 * day },
      content: {
        version: 1,
        topic: 'Despejar una incógnita',
        cards: [
          { front: '¿Qué es una incógnita?', back: 'El valor desconocido de una ecuación, casi siempre representado con una letra como x.', sources: [src(80, 'Una ecuación es una igualdad en la que hay un valor desconocido, llamado incógnita.')] },
          { front: '¿Qué significa despejar?', back: 'Dejar sola a la incógnita en un lado de la igualdad para conocer su valor.', sources: [src(81, 'Despejar una incógnita es dejarla sola en uno de los miembros de la igualdad.')] },
          { front: '¿Por qué se hace la misma operación en ambos lados?', back: 'Porque así la igualdad se mantiene, como una balanza que sigue equilibrada.', sources: [src(81, 'Para despejar la incógnita se aplica la misma operación en ambos miembros de la igualdad.')] },
          { front: '¿Qué operación deshace una suma?', back: 'La resta. Si a la x le suman 4, restas 4 en ambos lados.', sources: [src(82, 'La resta es la operación inversa de la suma.')] },
          { front: '¿Cómo compruebas tu resultado?', back: 'Sustituye el valor de x en la ecuación original y revisa que ambos lados den lo mismo.', sources: [] },
        ],
      },
    },
    {
      id: 'st-2', studentId: 'u-stu-1', kind: 'study_plan', subject: SABERES, sectionId: 'c-1-u1',
      title: 'Plan para ecuaciones lineales', revision: 2, createdAt: now - day, updatedAt: now - 3600, lastAttempt: null,
      content: {
        version: 1,
        goal: 'Resolver ecuaciones lineales sin ayuda antes de entregar la práctica.',
        days: [
          { day: 1, date: isoDay(0), tasks: [
            { text: 'Lee la sección y anota en tu cuaderno los pasos para despejar.', done: true, link: section('c-1-u1s1', 'Despejar una incógnita') },
            { text: 'Repasa tus tarjetas de despejes.', done: true },
          ] },
          { day: 2, date: isoDay(1), tasks: [
            { text: 'Resuelve los problemas del libro con ecuaciones.', done: false, link: section('c-1-u1s2', 'Problemas con ecuaciones') },
            { text: 'Empieza la práctica de ecuaciones.', done: false, link: { type: 'student_work', kind: 'assignment', id: 'a-1', title: 'Ecuaciones lineales: práctica', dueAt: now + 3 * day } },
          ] },
          { day: 3, date: isoDay(2), tasks: [
            { text: 'Contesta el cuestionario 3.', done: false, link: { type: 'student_work', kind: 'quiz', id: 'q-1', title: 'Cuestionario 3', dueAt: null } },
            { text: 'Repasa los errores que tuviste y termina la práctica.', done: false },
          ] },
        ],
      },
    },
    {
      id: 'st-3', studentId: 'u-stu-1', kind: 'practice_quiz', subject: SABERES, sectionId: 'c-1-u2',
      title: 'Proporcionalidad directa', revision: 1, createdAt: now - 5 * day, updatedAt: now - 4 * day,
      lastAttempt: { score: 2, total: 3, answers: ['45 pesos', '3', 'No'], submittedAt: now - 4 * day },
      content: {
        version: 1,
        topic: 'Proporcionalidad directa',
        questions: [
          { question: 'Si un cuaderno cuesta 15 pesos, ¿cuánto cuestan 3 cuadernos?', options: ['30 pesos', '45 pesos', '18 pesos', '60 pesos'], answer: '45 pesos', explanation: 'Es proporcional: 3 × 15 = 45.', sources: [src(98, 'Dos cantidades son directamente proporcionales cuando al multiplicar una por un número, la otra se multiplica por el mismo número.')] },
          { question: 'En una tabla, 2 kg cuestan 60 pesos y 4 kg cuestan 120 pesos. ¿Cuál es la constante de proporcionalidad?', options: ['30', '2', '60', '3'], answer: '30', explanation: 'Divide cualquier precio entre su cantidad: 60 ÷ 2 = 30.', sources: [src(100, 'La constante de proporcionalidad se obtiene al dividir cualquier valor de una cantidad entre su correspondiente.')] },
          { question: '¿Toda tabla de variación es proporcional?', options: ['Sí', 'No'], answer: 'No', explanation: 'Solo lo es cuando el cociente entre las cantidades es siempre el mismo.', sources: [src(104, 'No toda tabla de variación representa una relación proporcional.')] },
        ],
      },
    },
  ];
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
/** Mock uploaded files share the session lifetime of the rest of the in-memory database. */
export const submissionFiles = new Map<string, SubmissionFile>();

export function resetDb() {
  db = seed();
  submissionFiles.clear();
}
