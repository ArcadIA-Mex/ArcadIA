/**
 * ArcadIA Brand Tokens + Gamification system.
 * Additive layer on top of the existing theme.ts — keeps the dark-themed app
 * usable while introducing the mint brand language, mascot palette, and level system.
 */

export const brand = {
  // Brand
  mint: '#3FB28F',
  mintDeep: '#2A8C70',
  mintLight: '#A9E0CC',
  mintBg: '#0F2A22', // dark-mode tinted variant of #EAF7F2
  mintBgLight: '#EAF7F2',

  // Crew mascot palette
  lumi: '#FFC857',
  lumiSoft: '#FFE9A8',
  notea: '#3FB28F',
  noteaSoft: '#A9E0CC',
  estela: '#F25C54',
  estelaSoft: '#FAA295',
  cronos: '#4D7EF2',
  cronosSoft: '#A8BFF7',
  veloci: '#8B5CF6',
  velociSoft: '#C4ADFB',
  examia: '#0FA958',
  examiaSoft: '#7DD9A1',
  conecta: '#1F3A8A',
  conectaSoft: '#6B83D1',

  // Subject themes
  subjectEtica: '#8B5CF6',
  subjectSaberes: '#0FA958',
  subjectLenguajes: '#F25C54',
  subjectHumano: '#4D7EF2',
  subjectProyectos: '#FFC857',
  subjectIngles: '#EC4899',

  // Status
  live: '#EF4444',
  liveBg: '#3A1B1B',
  warn: '#FFC857',
} as const;

/** Maps an agent key to its mascot name. */
export const AGENT_MASCOT: Record<string, MascotName> = {
  explica: 'lumi',
  resumia: 'notea',
  destaca: 'estela',
  planifica: 'cronos',
  busca: 'veloci',
  evalua: 'examia',
  analisis: 'conecta',
};

export const MASCOT_COLOR: Record<MascotName, string> = {
  lumi: brand.lumi,
  notea: brand.notea,
  estela: brand.estela,
  cronos: brand.cronos,
  veloci: brand.veloci,
  examia: brand.examia,
  conecta: brand.conecta,
};

export const MASCOT_SOFT: Record<MascotName, string> = {
  lumi: brand.lumiSoft,
  notea: brand.noteaSoft,
  estela: brand.estelaSoft,
  cronos: brand.cronosSoft,
  veloci: brand.velociSoft,
  examia: brand.examiaSoft,
  conecta: brand.conectaSoft,
};

export type MascotName =
  | 'lumi'
  | 'notea'
  | 'estela'
  | 'cronos'
  | 'veloci'
  | 'examia'
  | 'conecta';

/** Level / XP system. XP = prompts * 10 (front-end derived). */
export interface LevelInfo {
  level: number;
  title: string;
  min: number;
  max: number;
}

const LEVELS: LevelInfo[] = [
  { level: 1, title: 'Aprendiz Novato', min: 0, max: 50 },
  { level: 2, title: 'Aprendiz Curioso', min: 51, max: 150 },
  { level: 3, title: 'Explorador', min: 151, max: 300 },
  { level: 4, title: 'Investigador', min: 301, max: 600 },
  { level: 5, title: 'Erudito', min: 601, max: 1000 },
  { level: 6, title: 'Sabio', min: 1001, max: 1800 },
  { level: 7, title: 'Maestro ArcadIA', min: 1801, max: Infinity },
];

export function xpFromPrompts(prompts: number): number {
  return Math.max(0, prompts) * 10;
}

export function getLevelInfo(xp: number): LevelInfo & {
  progressPct: number;
  toNext: number;
} {
  const info = LEVELS.find((l) => xp >= l.min && xp <= l.max) ?? LEVELS[0];
  const span = info.max === Infinity ? 1 : info.max - info.min + 1;
  const into = Math.max(0, xp - info.min);
  const progressPct = info.max === Infinity ? 1 : Math.min(1, into / span);
  const toNext = info.max === Infinity ? 0 : info.max - xp + 1;
  return { ...info, progressPct, toNext };
}
