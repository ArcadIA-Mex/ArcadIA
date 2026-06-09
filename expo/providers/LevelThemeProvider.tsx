import createContextHook from '@nkzw/create-context-hook';
import { useMemo } from 'react';
import { useAuth } from '@/providers/AuthProvider';
import { AGENTS, type AgentKey } from '@/constants/catalog';
import { GRADE_META } from '@/constants/theme';

export interface LevelThemeConfig {
  accent: string;
  radius: { sm: number; md: number; lg: number; xl: number };
  fontScale: number;
  touchTarget: number;
  gamification: 'high' | 'medium' | 'low';
  coleccion: string;
  gradeLabel: string;
}

const ALL_AGENTS = AGENTS.map((a) => a.key) as AgentKey[];

// Grade 6 → playful, Grade 7 → standard, Grade 8 → professional
// Grade 10-12 → high school (sharp, minimal, dark accents)
const GRADE_CONFIGS: Record<number, LevelThemeConfig> = {
  6: {
    accent: '#FF6B9D',
    radius: { sm: 16, md: 20, lg: 24, xl: 32 },
    fontScale: 1.1,
    touchTarget: 56,
    gamification: 'high',
    coleccion: GRADE_META[1].coleccion,
    gradeLabel: '6° Grado',
  },
  7: {
    accent: '#7B5EA7',
    radius: { sm: 10, md: 14, lg: 16, xl: 20 },
    fontScale: 1.0,
    touchTarget: 52,
    gamification: 'medium',
    coleccion: GRADE_META[2].coleccion,
    gradeLabel: '7° Grado',
  },
  8: {
    accent: '#00D1B2',
    radius: { sm: 6, md: 8, lg: 10, xl: 14 },
    fontScale: 0.95,
    touchTarget: 44,
    gamification: 'low',
    coleccion: GRADE_META[3].coleccion,
    gradeLabel: '8° Grado',
  },
  // ── Preparatoria ────────────────────────────────────────────────────────────
  10: {
    accent: '#4F46E5',
    radius: { sm: 4, md: 8, lg: 10, xl: 14 },
    fontScale: 0.93,
    touchTarget: 44,
    gamification: 'low',
    coleccion: GRADE_META[10].coleccion,
    gradeLabel: 'Cuarto Semestre',
  },
  11: {
    accent: '#0369A1',
    radius: { sm: 4, md: 8, lg: 10, xl: 14 },
    fontScale: 0.93,
    touchTarget: 44,
    gamification: 'low',
    coleccion: GRADE_META[11].coleccion,
    gradeLabel: 'Quinto Semestre',
  },
  12: {
    accent: '#0F766E',
    radius: { sm: 4, md: 8, lg: 10, xl: 14 },
    fontScale: 0.92,
    touchTarget: 44,
    gamification: 'low',
    coleccion: GRADE_META[12].coleccion,
    gradeLabel: 'Sexto Semestre',
  },
};

const DEFAULT_CONFIG = GRADE_CONFIGS[7];

export const [LevelThemeProvider, useLevelTheme] = createContextHook(() => {
  const { user } = useAuth();
  const grade = user?.grade ?? 7;
  const theme = GRADE_CONFIGS[grade] ?? DEFAULT_CONFIG;

  return useMemo(
    () => ({
      grade,
      theme,
      visibleAgents: AGENTS.filter((a) => ALL_AGENTS.includes(a.key as AgentKey)),
      isGrade6: grade === 6,
      isGrade7: grade === 7,
      isGrade8: grade === 8,
      isPrepa: grade >= 10,
      isPrimaria: false,
    }),
    [grade, theme],
  );
});
