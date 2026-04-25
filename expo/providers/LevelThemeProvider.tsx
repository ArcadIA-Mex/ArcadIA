import createContextHook from '@nkzw/create-context-hook';
import { useMemo } from 'react';
import { useAuth, type Level, type GradeNumber } from '@/providers/AuthProvider';
import { AGENTS, type AgentKey } from '@/constants/catalog';
import { GRADE_META } from '@/constants/theme';

export interface LevelPalette {
  bg: string;
  bgCard: string;
  accent: string;
  accentSecondary?: string;
  accentTertiary?: string;
  accentQuaternary?: string;
  textPrimary: string;
}

export interface LevelRadius {
  sm: number;
  md: number;
  lg: number;
  xl: number;
}

export interface LevelThemeConfig {
  palette: LevelPalette;
  fontScale: number;
  radius: LevelRadius;
  touchTarget: number;
  useMascot: boolean;
  showCalendar: boolean;
  agentsVisible: AgentKey[];
  gamification: 'high' | 'medium' | 'low';
  tone: 'playful' | 'standard' | 'professional';
  advancedFeatures?: boolean;
  coleccion?: string;
  gradeLabel?: string;
}

const ALL_AGENTS = AGENTS.map((a) => a.key) as AgentKey[];

const GRADE_1: LevelThemeConfig = {
  palette: {
    bg: '#0A0E27',
    bgCard: '#141B2E',
    accent: '#FF6B9D',
    accentSecondary: '#FFD700',
    accentTertiary: '#00D1B2',
    accentQuaternary: '#A5D8FF',
    textPrimary: '#FFFFFF',
  },
  fontScale: 1.15,
  radius: { sm: 16, md: 20, lg: 24, xl: 32 },
  touchTarget: 60,
  useMascot: true,
  showCalendar: false,
  agentsVisible: ALL_AGENTS,
  gamification: 'high',
  tone: 'playful',
  coleccion: GRADE_META[1].coleccion,
  gradeLabel: GRADE_META[1].label,
};

const GRADE_2: LevelThemeConfig = {
  palette: {
    bg: '#0A0E27',
    bgCard: '#0F1419',
    accent: '#7B5EA7',
    accentSecondary: '#00D1B2',
    textPrimary: '#E0E0E0',
  },
  fontScale: 1.0,
  radius: { sm: 10, md: 14, lg: 16, xl: 20 },
  touchTarget: 52,
  useMascot: false,
  showCalendar: true,
  agentsVisible: ALL_AGENTS,
  gamification: 'medium',
  tone: 'standard',
  coleccion: GRADE_META[2].coleccion,
  gradeLabel: GRADE_META[2].label,
};

const GRADE_3: LevelThemeConfig = {
  palette: {
    bg: '#0A0E27',
    bgCard: '#0F1419',
    accent: '#00D1B2',
    accentSecondary: '#FFD700',
    textPrimary: '#E0E0E0',
  },
  fontScale: 0.95,
  radius: { sm: 6, md: 8, lg: 10, xl: 14 },
  touchTarget: 44,
  useMascot: false,
  showCalendar: true,
  agentsVisible: ALL_AGENTS,
  gamification: 'low',
  tone: 'professional',
  advancedFeatures: true,
  coleccion: GRADE_META[3].coleccion,
  gradeLabel: GRADE_META[3].label,
};

export const GRADE_THEME: Record<GradeNumber, LevelThemeConfig> = {
  1: GRADE_1,
  2: GRADE_2,
  3: GRADE_3,
};

export const LEVEL_THEME: Record<Level, LevelThemeConfig> = {
  Primaria: GRADE_1,
  Secundaria: GRADE_2,
  Prepa: GRADE_3,
};

export const [LevelThemeProvider, useLevelTheme] = createContextHook(() => {
  const { user } = useAuth();
  const grade: GradeNumber = (user?.grade as GradeNumber) ?? 2;
  const theme = GRADE_THEME[grade];
  const level: Level = user?.level ?? 'Secundaria';

  const isAgentVisible = (key: AgentKey) => theme.agentsVisible.includes(key);
  const visibleAgents = AGENTS.filter((a) => theme.agentsVisible.includes(a.key as AgentKey));

  return useMemo(
    () => ({
      level,
      grade,
      theme,
      isAgentVisible,
      visibleAgents,
      isPrimaria: grade === 1,
      isSecundaria: grade === 2,
      isPrepa: grade === 3,
      isGrade1: grade === 1,
      isGrade2: grade === 2,
      isGrade3: grade === 3,
    }),
    [grade, level, theme, visibleAgents],
  );
});
