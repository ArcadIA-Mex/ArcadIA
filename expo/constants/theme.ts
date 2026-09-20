import { TextStyle, ViewStyle } from 'react-native';

// ═══════════════════════════════════════════════════════════════════════════
// Design System Tokens — cream surfaces, navy ink, teal accent
// ═══════════════════════════════════════════════════════════════════════════

// ── Surfaces ─────────────────────────────────────────────────────────────────
export const surface = {
  page: '#f5efd9',    // page ground — the single biggest differentiator
  card: '#fdf7e1',    // cards sit lighter than the page
  raised: '#fffdf4',  // raised inputs, sheets
} as const;

// ── Ink ramp (navy-derived) ──────────────────────────────────────────────────
export const ink = {
  900: '#14232e',
  700: '#2d3f4e',
  500: '#4a5c6b',
  400: '#6b7a87',
  300: '#8a959d',
} as const;

// ── Lines ────────────────────────────────────────────────────────────────────
export const line = {
  default: '#e8e2cc',
  strong: '#d4ccb0',
} as const;

// ── Accent (teal — the ONLY action color) ────────────────────────────────────
export const accent = {
  default: '#2fb889',
  text: '#1a8a64',
  wash: '#e0f5ed',
} as const;

// ── Danger (coral — error/destructive only) ──────────────────────────────────
export const danger = {
  default: '#e8604c',
  wash: '#fdeae7',
} as const;

// ── Warning (gold — always with icon + label) ────────────────────────────────
export const warn = {
  default: '#f5c842',
  wash: '#fef5d4',
} as const;

// ── Chart series only (never in UI) ──────────────────────────────────────────
export const chart = {
  lavender: '#b9a9e0',
} as const;

// ── Fonts ────────────────────────────────────────────────────────────────────
export const fonts = {
  sans: 'Inter',
  serif: 'SourceSerif4',
} as const;

// ── Typography (exactly five sizes) ──────────────────────────────────────────
export const type = {
  pageTitle: { fontSize: 24, fontWeight: '700' as const, lineHeight: 32, color: ink[900], fontFamily: fonts.sans } as TextStyle,
  section:   { fontSize: 16, fontWeight: '600' as const, lineHeight: 22, color: ink[900], fontFamily: fonts.sans } as TextStyle,
  body:      { fontSize: 14, fontWeight: '400' as const, lineHeight: 20, color: ink[700], fontFamily: fonts.sans } as TextStyle,
  label:     { fontSize: 13, fontWeight: '500' as const, lineHeight: 18, color: ink[500], fontFamily: fonts.sans } as TextStyle,
  overline:  { fontSize: 11, fontWeight: '600' as const, lineHeight: 16, color: ink[500], letterSpacing: 0.7, textTransform: 'uppercase' as const, fontFamily: fonts.sans } as TextStyle,
} as const;

// ── Spacing (4px baseline) ────────────────────────────────────────────────────
export const space = {
  1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48,
} as const;

// ── Radii (one radius: 6px, 3px for badges/inputs) ───────────────────────────
export const radii = {
  card: 6,
  badge: 3,
  input: 3,
} as const;

// ── Component presets ────────────────────────────────────────────────────────
export const components = {
  button: { height: 34, paddingHorizontal: 12, borderRadius: 6 },
  input: { height: 34, paddingHorizontal: 12, borderRadius: 3 },
  tableRow: { height: 40 },
  badge: { height: 20, paddingHorizontal: 8, borderRadius: 3 },
  sidebar: { width: 240, collapsedWidth: 64 },
  topbar: { height: 56 },
} as const;

// ═══════════════════════════════════════════════════════════════════════════
// Backward-compatible aliases — old export names mapped to new tokens
// so existing code works while screens are gradually updated.
// ═══════════════════════════════════════════════════════════════════════════

export const colors = {
  bg: surface.page,
  bgCard: surface.card,
  bgCardElevated: surface.raised,
  bgCardWarm: surface.card,
  bgCardCream: surface.card,
  bgInput: surface.raised,
  bgModal: surface.card,

  border: line.default,
  borderFocus: accent.default,

  accent: accent.default,
  accentDim: accent.text,
  accentSoft: accent.text,
  accentBg: accent.wash,

  gold: warn.default,
  goldSoft: warn.default,

  textPrimary: ink[900],
  textSecondary: ink[500],
  textMuted: ink[300],
  textInverse: '#ffffff',

  success: accent.default,
  danger: danger.default,
  warning: warn.default,
  info: '#3b82f6',

  tabActive: accent.default,
  tabInactive: ink[300],
  tabBg: surface.card,
  tabBorder: line.default,
} as const;

export const typography = {
  appTitle: { fontSize: 16, fontWeight: '700' as const, color: ink[900] } as TextStyle,
  screenTitle: { fontSize: 24, fontWeight: '700' as const, color: ink[900] } as TextStyle,
  sectionHead: { fontSize: 16, fontWeight: '600' as const, color: ink[900], marginBottom: 12 } as TextStyle,
  agentName: { fontSize: 16, fontWeight: '600' as const, color: ink[900] } as TextStyle,
  bodyWhite: { fontSize: 14, fontWeight: '400' as const, color: ink[900], lineHeight: 20 } as TextStyle,
  bodyBold: { fontSize: 14, fontWeight: '700' as const, color: ink[900] } as TextStyle,
  body: { fontSize: 14, fontWeight: '400' as const, color: ink[700], lineHeight: 20 } as TextStyle,
  caption: { fontSize: 13, fontWeight: '400' as const, color: ink[300] } as TextStyle,
  captionBold: { fontSize: 13, fontWeight: '600' as const, color: ink[500] } as TextStyle,
  citation: { fontSize: 13, fontWeight: '400' as const, color: accent.text, fontStyle: 'italic' as const } as TextStyle,
  statXL: { fontSize: 24, fontWeight: '700' as const, color: ink[900] } as TextStyle,
  statLG: { fontSize: 24, fontWeight: '700' as const, color: ink[900] } as TextStyle,
  statMD: { fontSize: 16, fontWeight: '600' as const, color: ink[900] } as TextStyle,
  chipLabel: { fontSize: 13, fontWeight: '600' as const, color: ink[900] } as TextStyle,
  tabLabel: { fontSize: 11, fontWeight: '600' as const } as TextStyle,
  link: { fontSize: 14, fontWeight: '600' as const, color: accent.default } as TextStyle,
  tagline: { fontSize: 13, fontWeight: '400' as const, color: ink[300], fontStyle: 'italic' as const, textAlign: 'center' as const } as TextStyle,
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };
export const radius = { sm: 3, md: 6, lg: 6, xl: 6, full: 999 };

export const card: ViewStyle = {
  backgroundColor: surface.card,
  borderRadius: 6,
  borderWidth: 1,
  borderColor: line.default,
  padding: 20,
  marginBottom: 12,
};

export const cardElevated: ViewStyle = {
  backgroundColor: surface.raised,
  borderRadius: 6,
  borderWidth: 1,
  borderColor: line.default,
  padding: 20,
  marginBottom: 12,
};

export const btnPrimary: ViewStyle = {
  backgroundColor: accent.default,
  borderRadius: 6,
  height: 34,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 12,
};

export const btnSecondary: ViewStyle = {
  backgroundColor: surface.raised,
  borderRadius: 6,
  height: 34,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 12,
  borderWidth: 1,
  borderColor: line.default,
};

export const btnDanger: ViewStyle = {
  backgroundColor: danger.wash,
  borderRadius: 6,
  height: 34,
  alignItems: 'center',
  justifyContent: 'center',
  paddingHorizontal: 12,
  borderWidth: 1,
  borderColor: danger.default,
};

export const chipStyle: ViewStyle = {
  backgroundColor: surface.raised,
  borderRadius: 3,
  paddingHorizontal: 8,
  paddingVertical: 4,
  borderWidth: 1,
  borderColor: line.default,
};

export const chipActive: ViewStyle = {
  backgroundColor: accent.wash,
  borderRadius: 3,
  paddingHorizontal: 8,
  paddingVertical: 4,
};

export const input: ViewStyle & TextStyle = {
  backgroundColor: surface.raised,
  borderRadius: 3,
  borderWidth: 1,
  borderColor: line.default,
  color: ink[900],
  height: 34,
  paddingHorizontal: 12,
  fontSize: 14,
};

export const divider: ViewStyle = { height: 1, backgroundColor: line.default, marginVertical: 8 };
export const row: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
export const rowBetween: ViewStyle = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' };

export const GRADE_ACCENT: Record<1 | 2 | 3, string> = {
  1: '#2fb889',
  2: '#2fb889',
  3: '#2fb889',
};

export const GRADE_META = {
  1: { label: '1er Grado', age: '12 años', coleccion: 'Colección Ximhai', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
  2: { label: '2do Grado', age: '13 años', coleccion: 'Colección Sk\'asolil', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
  3: { label: '3er Grado', age: '14-15 años', coleccion: 'Colección Nanahuatzin', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
  10: { label: 'Cuarto Semestre', age: '15-16 años', coleccion: 'Bachillerato General', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
  11: { label: 'Quinto Semestre', age: '16-17 años', coleccion: 'Bachillerato General', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
  12: { label: 'Sexto Semestre', age: '17-18 años', coleccion: 'Bachillerato General', accent: '#2fb889', radius: 6, fontSize: 14, touchTarget: 34, cardPadding: 20 },
} as const;
