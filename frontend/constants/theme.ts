import { TextStyle, ViewStyle } from 'react-native';

export const colors = {
  bg: '#0A0E27',
  bgCard: '#0F1419',
  bgCardElevated: '#141B2E',
  bgCardWarm: '#1A1410',
  bgCardCream: '#2A1F14',
  bgInput: '#0F1419',
  bgModal: '#070A1A',

  border: '#2A3F5F',
  borderFocus: '#00D1B2',

  accent: '#00D1B2',
  accentDim: '#00B39A',
  accentSoft: '#66E8D4',
  accentBg: '#0C2A2A',

  gold: '#FFD700',
  goldSoft: '#F8D85A',

  textPrimary: '#E0E0E0',
  textSecondary: '#A0A0A0',
  textMuted: '#6C7B8F',
  textInverse: '#0A0E27',

  success: '#51CF66',
  danger: '#FF6B6B',
  warning: '#FFD166',
  info: '#60A5FA',

  tabActive: '#00D1B2',
  tabInactive: '#6C7B8F',
  tabBg: '#0A0E27',
  tabBorder: '#2A3F5F',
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
  backgroundColor: '#3D1515',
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
  1: '#FF6B9D',
  2: '#7B5EA7',
  3: '#00D1B2',
};

export const GRADE_META = {
  1: { label: '1er Grado', age: '12 años', coleccion: 'Colección Ximhai', accent: '#FF6B9D', radius: 24, fontSize: 18, touchTarget: 60, cardPadding: 20 },
  2: { label: '2do Grado', age: '13 años', coleccion: 'Colección Sk\'asolil', accent: '#7B5EA7', radius: 16, fontSize: 16, touchTarget: 52, cardPadding: 16 },
  3: { label: '3er Grado', age: '14-15 años', coleccion: 'Colección Nanahuatzin', accent: '#00D1B2', radius: 10, fontSize: 15, touchTarget: 44, cardPadding: 14 },
} as const;
