/** Realistic student questions for monitor, activity, topics and insights mocks. */
const now = Math.floor(Date.now() / 1000);

export interface MockPrompt {
  id: string;
  student_id: string;
  agent: 'explica' | 'resumia' | 'destaca' | 'planifica' | 'busca';
  subject: string;
  unit: string;
  prompt: string;
  response_preview: string;
  created_at: number;
  bloom: 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';
}

const SAMPLES: Array<Omit<MockPrompt, 'id' | 'student_id' | 'created_at'>> = [
  { agent: 'explica', subject: 'Saberes y pensamiento científico', unit: 'Ecuaciones lineales', bloom: 'understand', prompt: '¿Por qué se resta en los dos lados de la ecuación?', response_preview: 'Porque una ecuación es como una balanza: si quitas lo mismo de ambos lados, sigue equilibrada…' },
  { agent: 'explica', subject: 'Saberes y pensamiento científico', unit: 'Ecuaciones lineales', bloom: 'apply', prompt: 'No entiendo cómo despejar x en 3x + 5 = 20', response_preview: 'Primero resta 5 en ambos lados: 3x = 15. Luego divide entre 3…' },
  { agent: 'busca', subject: 'Saberes y pensamiento científico', unit: 'Ecuaciones lineales', bloom: 'remember', prompt: '¿Qué es una incógnita?', response_preview: 'Es el valor desconocido que buscamos, normalmente representado con una letra…' },
  { agent: 'resumia', subject: 'Saberes y pensamiento científico', unit: 'La célula', bloom: 'understand', prompt: 'Resume las partes de la célula animal', response_preview: 'La célula animal tiene membrana, citoplasma, núcleo y mitocondrias…' },
  { agent: 'destaca', subject: 'Saberes y pensamiento científico', unit: 'La célula', bloom: 'remember', prompt: 'Conceptos clave de la célula vegetal', response_preview: 'Pared celular, cloroplastos y vacuola central…' },
  { agent: 'explica', subject: 'Saberes y pensamiento científico', unit: 'Proporcionalidad directa', bloom: 'analyze', prompt: '¿Cómo sé si dos cantidades son proporcionales?', response_preview: 'Si al multiplicar una por un número la otra se multiplica por el mismo número…' },
  { agent: 'planifica', subject: 'Saberes y pensamiento científico', unit: 'Ecuaciones lineales', bloom: 'create', prompt: 'Hazme un plan para estudiar ecuaciones antes del examen', response_preview: 'Día 1: repasa qué es una ecuación. Día 2: practica despejes de un paso…' },
  { agent: 'explica', subject: 'Saberes y pensamiento científico', unit: 'Ecuaciones lineales', bloom: 'apply', prompt: '¿Cómo resuelvo 2x − 4 = 10?', response_preview: 'Suma 4 en ambos lados: 2x = 14, luego divide entre 2…' },
  { agent: 'busca', subject: 'Ética, naturaleza y sociedades', unit: 'Independencia de México', bloom: 'remember', prompt: '¿Quién fue Miguel Hidalgo?', response_preview: 'Fue un sacerdote que inició el movimiento de Independencia en 1810…' },
  { agent: 'explica', subject: 'Ética, naturaleza y sociedades', unit: 'Independencia de México', bloom: 'evaluate', prompt: '¿Fue más importante la causa económica o la social para la Independencia?', response_preview: 'Ambas se relacionan. Tu libro menciona la desigualdad entre criollos y peninsulares…' },
  { agent: 'explica', subject: 'Saberes y pensamiento científico', unit: 'Proporcionalidad directa', bloom: 'understand', prompt: 'No entiendo la tabla de variación', response_preview: 'Una tabla de variación muestra cómo cambia una cantidad cuando cambia la otra…' },
  { agent: 'resumia', subject: 'Lenguajes', unit: 'El texto argumentativo', bloom: 'understand', prompt: 'Resume qué es un argumento', response_preview: 'Un argumento es una razón que apoya una opinión o tesis…' },
];

const STUDENTS = ['u-stu-1', 's-2', 's-3', 's-4', 's-5', 's-6'];

export const mockPrompts: MockPrompt[] = Array.from({ length: 64 }, (_, i) => {
  const s = SAMPLES[i % SAMPLES.length]!;
  return { ...s, id: `p-${i + 1}`, student_id: STUDENTS[(i * 7) % STUDENTS.length]!, created_at: now - i * 2_700 };
});
