import { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  bg: '#FFFFFF',
  bgCard: '#FFFFFF',
  bgCardElevated: '#F8FAFF',
  bgCardWarm: '#FFF8F0',
  bgCardCream: '#FFFBF0',
  bgInput: '#F1F5F9',
  bgModal: '#FFFFFF',

  border: '#E2E8F0',
  borderFocus: '#0B9E8A',

  accent: '#0B9E8A',
  accentDim: '#089080',
  accentSoft: '#6DD5C8',
  accentBg: '#E6F7F5',

  gold: '#F59E0B',
  goldSoft: '#FCD34D',

  textPrimary: '#1A1A2E',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  textInverse: '#FFFFFF',

  success: '#10B981',
  danger: '#EF4444',
  warning: '#F59E0B',
  info: '#3B82F6',

  tabActive: '#0B9E8A',
  tabInactive: '#94A3B8',
  tabBg: '#FFFFFF',
  tabBorder: '#E2E8F0',
} as const;

export const typography = {
  appTitle: { fontSize: 18, fontWeight: '700' as const, color: colors.textPrimary, letterSpacing: 0.2 } as TextStyle,
  screenTitle: { fontSize: 22, fontWeight: '800' as const, color: colors.textPrimary } as TextStyle,
  sectionHead: { fontSize: 18, fontWeight: '700' as const, color: colors.textPrimary, marginBottom: 12 } as TextStyle,
  agentName: { fontSize: 20, fontWeight: '800' as const, color: colors.textPrimary } as TextStyle,
  bodyWhite: { fontSize: 15, fontWeight: '400' as const, color: colors.textPrimary, lineHeight: 22 } as TextStyle,
  bodyBold: { fontSize: 15, fontWeight: '700' as const, color: colors.textPrimary } as TextStyle,
  body: { fontSize: 15, fontWeight: '400' as const, color: colors.textSecondary, lineHeight: 22 } as TextStyle,
  caption: { fontSize: 12, fontWeight: '400' as const, color: colors.textMuted } as TextStyle,
  captionBold: { fontSize: 12, fontWeight: '600' as const, color: colors.textSecondary } as TextStyle,
  citation: { fontSize: 12, fontWeight: '400' as const, color: colors.accentSoft, fontStyle: 'italic' as const } as TextStyle,
  statXL: { fontSize: 52, fontWeight: '900' as const, color: colors.textPrimary } as TextStyle,
  statLG: { fontSize: 36, fontWeight: '800' as const, color: colors.textPrimary } as TextStyle,
  statMD: { fontSize: 28, fontWeight: '700' as const, color: colors.textPrimary } as TextStyle,
  chipLabel: { fontSize: 13, fontWeight: '600' as const, color: colors.textPrimary } as TextStyle,
  tabLabel: { fontSize: 11, fontWeight: '500' as const } as TextStyle,
  link: { fontSize: 14, fontWeight: '600' as const, color: colors.accent } as TextStyle,
  tagline: { fontSize: 13, fontWeight: '400' as const, color: colors.textMuted, fontStyle: 'italic' as const, textAlign: 'center' as const } as TextStyle,
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, full: 999 };

export const card: ViewStyle = {
  backgroundColor: colors.bgCard,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: colors.border,
  padding: 16,
  marginBottom: 12,
};
export const cardElevated: ViewStyle = {
  backgroundColor: colors.bgCardElevated,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: colors.border,
  padding: 16,
  marginBottom: 12,
};
export const btnPrimary: ViewStyle = {
  backgroundColor: colors.accent,
  borderRadius: 12,
  height: 52,
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
};
export const btnSecondary: ViewStyle = {
  backgroundColor: colors.bgCardElevated,
  borderRadius: 12,
  height: 52,
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  borderWidth: 1,
  borderColor: colors.border,
};
export const btnDanger: ViewStyle = {
  backgroundColor: '#FEF2F2',
  borderRadius: 12,
  height: 52,
  alignItems: 'center',
  justifyContent: 'center',
  width: '100%',
  borderWidth: 1,
  borderColor: colors.danger,
};
export const chipStyle: ViewStyle = {
  backgroundColor: colors.bgCardElevated,
  borderRadius: 999,
  paddingHorizontal: 14,
  paddingVertical: 7,
  borderWidth: 1,
  borderColor: colors.border,
};
export const chipActive: ViewStyle = {
  backgroundColor: colors.accent,
  borderRadius: 999,
  paddingHorizontal: 14,
  paddingVertical: 7,
};
export const input: ViewStyle & TextStyle = {
  backgroundColor: colors.bgInput,
  borderRadius: 12,
  borderWidth: 1,
  borderColor: colors.border,
  color: colors.textPrimary,
  height: 52,
  paddingHorizontal: 16,
  fontSize: 15,
};
export const divider: ViewStyle = { height: 1, backgroundColor: colors.border, marginVertical: 8 };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const rowBetween: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' };

export const GRADE_ACCENT: Record<1 | 2 | 3, string> = {
  1: '#7C3AED',
  2: '#0B9E8A',
  3: '#1E40AF',
};

export const GRADE_META = {
  1: { label: '1er Grado', age: '12 años', coleccion: 'Colección Ximhai', accent: '#7C3AED', radius: 24, fontSize: 18, touchTarget: 60, cardPadding: 20 },
  2: { label: '2do Grado', age: '13 años', coleccion: 'Colección Sk\'asolil', accent: '#0B9E8A', radius: 16, fontSize: 16, touchTarget: 52, cardPadding: 16 },
  3: { label: '3er Grado', age: '14-15 años', coleccion: 'Colección Nanahuatzin', accent: '#1E40AF', radius: 10, fontSize: 15, touchTarget: 44, cardPadding: 14 },
  // High school (preparatoria) semesters
  10: { label: 'Cuarto Semestre', age: '15-16 años', coleccion: 'Bachillerato General', accent: '#4F46E5', radius: 8, fontSize: 15, touchTarget: 44, cardPadding: 14 },
  11: { label: 'Quinto Semestre', age: '16-17 años', coleccion: 'Bachillerato General', accent: '#0369A1', radius: 8, fontSize: 15, touchTarget: 44, cardPadding: 14 },
  12: { label: 'Sexto Semestre',  age: '17-18 años', coleccion: 'Bachillerato General', accent: '#0F766E', radius: 8, fontSize: 15, touchTarget: 44, cardPadding: 14 },
} as const;
