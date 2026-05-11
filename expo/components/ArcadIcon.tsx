/**
 * ArcadIcon — unified SVG-based icon + mascot system for ArcadIA.
 * Replaces stock emoji and Ionicons across the app for the brand-critical screens.
 *
 * Drawing language: soft claymorphism — rounded forms, gradient shading,
 * minimal facial features, single light source top-left.
 */
import React from 'react';
import { View, ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { brand, MASCOT_COLOR, MASCOT_SOFT, type MascotName } from '@/constants/brand';

export type ArcadIconName =
  | MascotName
  // utility icons
  | 'wave-hand'
  | 'flame'
  | 'books-stack'
  | 'chat-bubble'
  | 'target'
  | 'grad-cap'
  | 'school'
  | 'students-pair'
  | 'empty-mailbox'
  | 'globe'
  | 'eye'
  | 'trend'
  | 'profile'
  | 'gear'
  | 'shield'
  | 'moon'
  | 'sparkle';

interface Props {
  name: ArcadIconName;
  size?: number;
  style?: ViewStyle;
}

const VB = 200; // shared 200×200 viewBox

export function ArcadIcon({ name, size = 64, style }: Props) {
  return (
    <View style={[{ width: size, height: size }, style]}>
      <Svg width={size} height={size} viewBox={`0 0 ${VB} ${VB}`}>
        {renderIcon(name)}
      </Svg>
    </View>
  );
}

function renderIcon(name: ArcadIconName): React.ReactNode {
  switch (name) {
    case 'lumi':
      return <Lumi />;
    case 'notea':
      return <Notea />;
    case 'estela':
      return <Estela />;
    case 'cronos':
      return <Cronos />;
    case 'veloci':
      return <Veloci />;
    case 'examia':
      return <Examia />;
    case 'conecta':
      return <Conecta />;
    case 'wave-hand':
      return <WaveHand />;
    case 'flame':
      return <Flame />;
    case 'books-stack':
      return <BooksStack />;
    case 'chat-bubble':
      return <ChatBubble />;
    case 'target':
      return <Target />;
    case 'grad-cap':
      return <GradCap />;
    case 'school':
      return <School />;
    case 'students-pair':
      return <StudentsPair />;
    case 'empty-mailbox':
      return <EmptyMailbox />;
    case 'globe':
      return <Globe />;
    case 'eye':
      return <Eye />;
    case 'trend':
      return <Trend />;
    case 'profile':
      return <Profile />;
    case 'gear':
      return <Gear />;
    case 'shield':
      return <Shield />;
    case 'moon':
      return <Moon />;
    case 'sparkle':
      return <Sparkle />;
  }
}

// ─────────────────────────────────────────────────────────────────
// Helper primitives
// ─────────────────────────────────────────────────────────────────

function ClayGradient({
  id,
  base,
  light,
}: {
  id: string;
  base: string;
  light: string;
}) {
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
      <Stop offset="0" stopColor={light} />
      <Stop offset="1" stopColor={base} />
    </LinearGradient>
  );
}

function Eyes({ cx1, cx2, cy, r = 6 }: { cx1: number; cx2: number; cy: number; r?: number }) {
  return (
    <>
      <Ellipse cx={cx1} cy={cy} rx={r} ry={r * 1.2} fill="#1A1A1A" />
      <Ellipse cx={cx2} cy={cy} rx={r} ry={r * 1.2} fill="#1A1A1A" />
      <Circle cx={cx1 - r * 0.35} cy={cy - r * 0.4} r={r * 0.35} fill="#FFFFFF" />
      <Circle cx={cx2 - r * 0.35} cy={cy - r * 0.4} r={r * 0.35} fill="#FFFFFF" />
    </>
  );
}

function SmileArc({
  cx,
  cy,
  width = 18,
  open = false,
}: {
  cx: number;
  cy: number;
  width?: number;
  open?: boolean;
}) {
  if (open) {
    return <Ellipse cx={cx} cy={cy} rx={width * 0.25} ry={width * 0.35} fill="#1A1A1A" />;
  }
  return (
    <Path
      d={`M ${cx - width / 2} ${cy} Q ${cx} ${cy + width * 0.5}, ${cx + width / 2} ${cy}`}
      stroke="#1A1A1A"
      strokeWidth="3"
      fill="none"
      strokeLinecap="round"
    />
  );
}

function Shadow({ cx = 100, cy = 184, rx = 60, ry = 8 }) {
  return <Ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="#000000" opacity={0.18} />;
}

// ─────────────────────────────────────────────────────────────────
// Mascots
// ─────────────────────────────────────────────────────────────────

function Lumi() {
  return (
    <G>
      <Defs>
        <ClayGradient id="lumi-bulb" base={MASCOT_COLOR.lumi} light={MASCOT_SOFT.lumi} />
      </Defs>
      <Shadow rx={48} />
      {/* base */}
      <Rect x="78" y="138" width="44" height="22" rx="8" fill="#7A6230" />
      <Rect x="84" y="158" width="32" height="14" rx="6" fill="#5C4A24" />
      {/* bulb body */}
      <Path
        d="M 100 24 C 64 24, 40 50, 40 84 C 40 108, 56 124, 76 138 L 124 138 C 144 124, 160 108, 160 84 C 160 50, 136 24, 100 24 Z"
        fill="url(#lumi-bulb)"
      />
      {/* highlight */}
      <Ellipse cx="74" cy="58" rx="14" ry="22" fill="#FFFFFF" opacity={0.35} />
      {/* face */}
      <Eyes cx1={84} cx2={116} cy={92} r={7} />
      <SmileArc cx={100} cy={112} width={20} />
    </G>
  );
}

function Notea() {
  return (
    <G>
      <Defs>
        <ClayGradient id="notea-paper" base={MASCOT_COLOR.notea} light={MASCOT_SOFT.notea} />
      </Defs>
      <Shadow rx={56} />
      {/* paper body w/ dog-eared corner */}
      <Path
        d="M 36 36 L 148 36 L 172 60 L 172 168 C 172 174, 168 178, 162 178 L 36 178 C 30 178, 26 174, 26 168 L 26 46 C 26 40, 30 36, 36 36 Z"
        fill="url(#notea-paper)"
      />
      {/* folded corner */}
      <Path d="M 148 36 L 172 60 L 148 60 Z" fill={MASCOT_SOFT.notea} opacity={0.7} />
      <Path
        d="M 148 36 L 172 60 L 148 60 Z"
        stroke={MASCOT_COLOR.notea}
        strokeWidth="2"
        fill="none"
      />
      {/* lines */}
      <Rect x="50" y="120" width="100" height="4" rx="2" fill="#FFFFFF" opacity={0.4} />
      <Rect x="50" y="136" width="80" height="4" rx="2" fill="#FFFFFF" opacity={0.4} />
      {/* sleepy eyes (gentle arcs) */}
      <Path
        d="M 76 92 Q 84 86 92 92"
        stroke="#1A1A1A"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d="M 108 92 Q 116 86 124 92"
        stroke="#1A1A1A"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <SmileArc cx={100} cy={106} width={18} />
    </G>
  );
}

function Estela() {
  // rounded star with face
  const path =
    'M 100 18 C 106 18, 110 22, 114 30 L 128 64 L 164 70 C 174 72, 178 82, 172 90 L 146 116 L 152 154 C 154 164, 144 172, 134 168 L 100 150 L 66 168 C 56 172, 46 164, 48 154 L 54 116 L 28 90 C 22 82, 26 72, 36 70 L 72 64 L 86 30 C 90 22, 94 18, 100 18 Z';
  return (
    <G>
      <Defs>
        <ClayGradient id="estela" base={MASCOT_COLOR.estela} light={MASCOT_SOFT.estela} />
      </Defs>
      <Shadow rx={64} />
      <Path d={path} fill="url(#estela)" />
      <Ellipse cx="78" cy="58" rx="10" ry="14" fill="#FFFFFF" opacity={0.35} />
      <Eyes cx1={86} cx2={114} cy={98} r={6} />
      <SmileArc cx={100} cy={120} width={16} open />
      {/* sparkles */}
      <Circle cx="40" cy="40" r="3" fill={brand.lumi} />
      <Circle cx="160" cy="44" r="2.5" fill={brand.lumi} />
      <Circle cx="170" cy="140" r="2" fill={brand.lumi} />
    </G>
  );
}

function Cronos() {
  return (
    <G>
      <Defs>
        <ClayGradient id="cronos" base={MASCOT_COLOR.cronos} light={MASCOT_SOFT.cronos} />
      </Defs>
      <Shadow rx={56} />
      {/* clip */}
      <Rect x="86" y="20" width="28" height="14" rx="4" fill="#3A5BC4" />
      {/* page */}
      <Path
        d="M 38 36 L 162 36 C 168 36, 172 40, 172 46 L 172 172 C 172 178, 168 182, 162 182 L 38 182 C 32 182, 28 178, 28 172 L 28 46 C 28 40, 32 36, 38 36 Z"
        fill="url(#cronos)"
      />
      {/* header strip */}
      <Path
        d="M 38 36 L 162 36 C 168 36, 172 40, 172 46 L 172 64 L 28 64 L 28 46 C 28 40, 32 36, 38 36 Z"
        fill={MASCOT_SOFT.cronos}
        opacity={0.6}
      />
      {/* "17" date numerals */}
      <Path
        d="M 84 138 L 84 96 L 92 96 L 92 138 Z M 100 96 L 124 96 L 116 138 L 108 138 Z"
        fill="#FFFFFF"
        opacity={0.85}
      />
      {/* eyes serious */}
      <Rect x="62" y="76" width="8" height="3" rx="1.5" fill="#FFFFFF" />
      <Rect x="130" y="76" width="8" height="3" rx="1.5" fill="#FFFFFF" />
    </G>
  );
}

function Veloci() {
  return (
    <G>
      <Defs>
        <ClayGradient id="veloci" base={MASCOT_COLOR.veloci} light={MASCOT_SOFT.veloci} />
      </Defs>
      <Shadow rx={64} />
      {/* motion lines */}
      <Rect x="18" y="78" width="20" height="5" rx="2.5" fill={MASCOT_COLOR.veloci} opacity={0.5} />
      <Rect x="14" y="100" width="28" height="5" rx="2.5" fill={MASCOT_COLOR.veloci} opacity={0.4} />
      <Rect x="22" y="122" width="16" height="5" rx="2.5" fill={MASCOT_COLOR.veloci} opacity={0.3} />
      {/* handle */}
      <Rect
        x="130"
        y="138"
        width="44"
        height="16"
        rx="8"
        fill={MASCOT_COLOR.veloci}
        transform="rotate(40 152 146)"
      />
      {/* ring */}
      <Circle cx="104" cy="92" r="58" fill="url(#veloci)" />
      <Circle cx="104" cy="92" r="44" fill="#FFFFFF" opacity={0.9} />
      {/* face inside */}
      <Path
        d="M 86 86 Q 94 80 100 86"
        stroke="#1A1A1A"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d="M 108 86 Q 116 80 122 86"
        stroke="#1A1A1A"
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <SmileArc cx={104} cy={104} width={14} />
    </G>
  );
}

function Examia() {
  return (
    <G>
      <Defs>
        <ClayGradient id="examia" base={MASCOT_COLOR.examia} light={MASCOT_SOFT.examia} />
      </Defs>
      <Shadow rx={56} />
      {/* clip */}
      <Rect x="84" y="18" width="32" height="16" rx="4" fill="#0A6E3A" />
      {/* board */}
      <Path
        d="M 36 36 L 164 36 C 170 36, 174 40, 174 46 L 174 174 C 174 180, 170 184, 164 184 L 36 184 C 30 184, 26 180, 26 174 L 26 46 C 26 40, 30 36, 36 36 Z"
        fill="url(#examia)"
      />
      {/* check rows */}
      <Rect x="50" y="64" width="20" height="20" rx="4" fill="#FFFFFF" />
      <Path
        d="M 54 74 L 60 80 L 68 68"
        stroke={MASCOT_COLOR.examia}
        strokeWidth="3.5"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Rect x="80" y="68" width="80" height="12" rx="6" fill="#FFFFFF" opacity={0.6} />
      <Rect x="50" y="100" width="20" height="20" rx="4" fill="#FFFFFF" />
      <Rect x="80" y="104" width="60" height="12" rx="6" fill="#FFFFFF" opacity={0.6} />
      {/* face checkbox (third row, smiling) */}
      <Rect x="50" y="136" width="20" height="20" rx="4" fill="#FFFFFF" />
      <Eyes cx1={56} cx2={64} cy={143} r={2} />
      <SmileArc cx={60} cy={150} width={10} />
      <Rect x="80" y="140" width="48" height="12" rx="6" fill="#FFFFFF" opacity={0.6} />
    </G>
  );
}

function Conecta() {
  return (
    <G>
      <Defs>
        <ClayGradient id="conecta" base={MASCOT_COLOR.conecta} light={MASCOT_SOFT.conecta} />
      </Defs>
      <Shadow rx={70} />
      {/* lines */}
      <Path d="M 50 50 L 100 100" stroke={MASCOT_SOFT.conecta} strokeWidth="4" />
      <Path d="M 150 50 L 100 100" stroke={MASCOT_SOFT.conecta} strokeWidth="4" />
      <Path d="M 50 150 L 100 100" stroke={MASCOT_SOFT.conecta} strokeWidth="4" />
      <Path d="M 150 150 L 100 100" stroke={MASCOT_SOFT.conecta} strokeWidth="4" />
      {/* satellites */}
      <Circle cx="50" cy="50" r="16" fill={MASCOT_COLOR.conecta} />
      <Circle cx="150" cy="50" r="16" fill={MASCOT_COLOR.conecta} />
      <Circle cx="50" cy="150" r="16" fill={MASCOT_COLOR.conecta} />
      <Circle cx="150" cy="150" r="16" fill={MASCOT_COLOR.conecta} />
      {/* center w/ face */}
      <Circle cx="100" cy="100" r="42" fill="url(#conecta)" />
      <Ellipse cx="86" cy="86" rx="8" ry="10" fill="#FFFFFF" opacity={0.3} />
      <Path
        d="M 84 96 Q 90 100 96 96"
        stroke="#FFFFFF"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d="M 104 96 Q 110 100 116 96"
        stroke="#FFFFFF"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <SmileArc cx={100} cy={114} width={14} />
    </G>
  );
}

// ─────────────────────────────────────────────────────────────────
// Utility icons — no faces, just objects
// ─────────────────────────────────────────────────────────────────

function WaveHand() {
  return (
    <G>
      <Defs>
        <ClayGradient id="wave" base={brand.lumi} light={brand.lumiSoft} />
      </Defs>
      <Shadow rx={56} />
      {/* palm */}
      <Path
        d="M 60 110 C 60 86, 76 70, 100 70 L 130 70 C 152 70, 168 86, 168 110 L 168 140 C 168 164, 152 180, 128 180 L 96 180 C 76 180, 60 164, 60 144 Z"
        fill="url(#wave)"
      />
      {/* fingers */}
      <Rect x="76" y="40" width="18" height="60" rx="9" fill="url(#wave)" />
      <Rect x="100" y="28" width="18" height="72" rx="9" fill="url(#wave)" />
      <Rect x="124" y="36" width="18" height="64" rx="9" fill="url(#wave)" />
      <Rect x="148" y="48" width="18" height="52" rx="9" fill="url(#wave)" />
      {/* thumb */}
      <Path
        d="M 50 120 C 40 116, 36 128, 44 138 L 64 154 L 76 140 Z"
        fill="url(#wave)"
      />
      {/* motion lines */}
      <Path
        d="M 30 50 Q 40 56 50 50"
        stroke={brand.lumi}
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d="M 24 76 Q 36 82 48 76"
        stroke={brand.lumi}
        strokeWidth="4"
        fill="none"
        strokeLinecap="round"
        opacity={0.6}
      />
    </G>
  );
}

function Flame() {
  return (
    <G>
      <Defs>
        <LinearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={brand.lumi} />
          <Stop offset="0.7" stopColor="#FF8A3B" />
          <Stop offset="1" stopColor="#E04A2C" />
        </LinearGradient>
      </Defs>
      <Shadow rx={48} />
      <Path
        d="M 100 20 C 108 50, 140 60, 142 100 C 144 124, 134 144, 116 156 C 138 156, 156 138, 156 110 C 156 80, 130 70, 124 40 C 118 60, 102 60, 96 40 C 88 60, 74 70, 60 90 C 46 110, 48 140, 76 158 C 60 148, 56 130, 64 110 C 72 90, 92 80, 100 20 Z"
        fill="url(#flame)"
      />
      <Eyes cx1={90} cx2={114} cy={120} r={5} />
    </G>
  );
}

function BooksStack() {
  return (
    <G>
      <Shadow rx={64} />
      <Rect x="28" y="130" width="144" height="34" rx="8" fill="#4D7EF2" />
      <Rect x="36" y="138" width="20" height="6" rx="2" fill="#FFFFFF" opacity={0.4} />
      <Rect x="40" y="92" width="120" height="34" rx="8" fill="#F25C54" />
      <Rect x="48" y="100" width="20" height="6" rx="2" fill="#FFFFFF" opacity={0.4} />
      <Rect x="36" y="54" width="128" height="34" rx="8" fill={brand.mint} />
      <Rect x="44" y="62" width="20" height="6" rx="2" fill="#FFFFFF" opacity={0.5} />
    </G>
  );
}

function ChatBubble() {
  return (
    <G>
      <Defs>
        <ClayGradient id="chat" base={brand.mint} light={brand.mintLight} />
      </Defs>
      <Shadow rx={56} />
      <Path
        d="M 28 56 C 28 42, 40 30, 54 30 L 146 30 C 160 30, 172 42, 172 56 L 172 124 C 172 138, 160 150, 146 150 L 92 150 L 60 178 L 64 150 L 54 150 C 40 150, 28 138, 28 124 Z"
        fill="url(#chat)"
      />
      <Circle cx="70" cy="90" r="8" fill="#FFFFFF" />
      <Circle cx="100" cy="90" r="8" fill="#FFFFFF" />
      <Circle cx="130" cy="90" r="8" fill="#FFFFFF" />
    </G>
  );
}

function Target() {
  return (
    <G>
      <Shadow rx={64} />
      <Circle cx="100" cy="100" r="80" fill={brand.estela} />
      <Circle cx="100" cy="100" r="58" fill="#FFFFFF" />
      <Circle cx="100" cy="100" r="38" fill={brand.estela} />
      <Circle cx="100" cy="100" r="18" fill="#FFFFFF" />
      <Circle cx="100" cy="100" r="6" fill={brand.estela} />
    </G>
  );
}

function GradCap() {
  return (
    <G>
      <Shadow rx={64} />
      <Path
        d="M 18 88 L 100 50 L 182 88 L 100 126 Z"
        fill={brand.conecta}
      />
      <Path
        d="M 60 102 L 60 140 C 60 152, 76 162, 100 162 C 124 162, 140 152, 140 140 L 140 102 L 100 122 Z"
        fill={brand.conecta}
      />
      <Path d="M 100 122 L 100 158" stroke={brand.lumi} strokeWidth="4" />
      <Circle cx="100" cy="160" r="8" fill={brand.lumi} />
    </G>
  );
}

function School() {
  return (
    <G>
      <Shadow rx={64} />
      <Path d="M 36 80 L 100 38 L 164 80 L 164 90 L 36 90 Z" fill={brand.mint} />
      <Rect x="42" y="90" width="116" height="84" rx="6" fill={brand.mintLight} />
      <Rect x="86" y="120" width="28" height="54" fill={brand.mint} />
      <Rect x="56" y="106" width="20" height="20" rx="3" fill={brand.mint} />
      <Rect x="124" y="106" width="20" height="20" rx="3" fill={brand.mint} />
      <Rect x="98" y="14" width="4" height="28" fill={brand.lumi} />
      <Path d="M 102 14 L 122 24 L 102 32 Z" fill={brand.estela} />
    </G>
  );
}

function StudentsPair() {
  return (
    <G>
      <Shadow rx={70} />
      <Circle cx="70" cy="74" r="26" fill={brand.cronos} />
      <Path
        d="M 30 168 C 30 138, 50 122, 70 122 C 90 122, 110 138, 110 168 Z"
        fill={brand.cronos}
      />
      <Circle cx="130" cy="74" r="26" fill={brand.estela} />
      <Path
        d="M 90 168 C 90 138, 110 122, 130 122 C 150 122, 170 138, 170 168 Z"
        fill={brand.estela}
      />
    </G>
  );
}

function EmptyMailbox() {
  return (
    <G>
      <Shadow rx={64} />
      <Rect x="92" y="120" width="14" height="60" fill="#6B83D1" />
      <Path
        d="M 40 70 C 40 56, 52 44, 66 44 L 154 44 C 168 44, 180 56, 180 70 L 180 130 L 40 130 Z"
        fill={brand.cronos}
      />
      <Path
        d="M 40 70 C 40 56, 52 44, 66 44 L 66 130 L 40 130 Z"
        fill={brand.cronosSoft}
      />
      <Rect x="60" y="84" width="40" height="6" rx="3" fill={brand.cronos} />
      {/* flag down */}
      <Rect x="170" y="84" width="6" height="34" fill="#6B83D1" />
      <Path d="M 176 84 L 196 88 L 176 96 Z" fill={brand.estela} />
    </G>
  );
}

function Globe() {
  return (
    <G>
      <Defs>
        <ClayGradient id="globe" base={brand.cronos} light={brand.cronosSoft} />
      </Defs>
      <Shadow rx={64} />
      <Circle cx="100" cy="100" r="80" fill="url(#globe)" />
      <Path
        d="M 30 100 Q 100 70 170 100"
        stroke="#FFFFFF"
        strokeWidth="3"
        fill="none"
        opacity={0.6}
      />
      <Path
        d="M 30 100 Q 100 130 170 100"
        stroke="#FFFFFF"
        strokeWidth="3"
        fill="none"
        opacity={0.6}
      />
      <Ellipse cx="100" cy="100" rx="30" ry="80" stroke="#FFFFFF" strokeWidth="3" fill="none" opacity={0.6} />
    </G>
  );
}

function Eye() {
  return (
    <G>
      <Shadow rx={64} />
      <Path
        d="M 20 100 C 50 50, 150 50, 180 100 C 150 150, 50 150, 20 100 Z"
        fill={brand.mintLight}
      />
      <Circle cx="100" cy="100" r="32" fill={brand.mint} />
      <Circle cx="100" cy="100" r="16" fill="#1A1A1A" />
      <Circle cx="92" cy="92" r="6" fill="#FFFFFF" />
    </G>
  );
}

function Trend() {
  return (
    <G>
      <Shadow rx={64} />
      <Rect x="36" y="120" width="32" height="50" rx="8" fill={brand.cronosSoft} />
      <Rect x="84" y="92" width="32" height="78" rx="8" fill={brand.notea} />
      <Rect x="132" y="60" width="32" height="110" rx="8" fill={brand.estela} />
      <Path d="M 150 30 L 165 45 M 165 30 L 150 45" stroke={brand.lumi} strokeWidth="4" strokeLinecap="round" />
      <Circle cx="158" cy="38" r="3" fill={brand.lumi} />
    </G>
  );
}

function Profile() {
  return (
    <G>
      <Shadow rx={64} />
      <Circle cx="100" cy="76" r="34" fill={brand.mint} />
      <Path
        d="M 30 184 C 30 148, 60 130, 100 130 C 140 130, 170 148, 170 184 Z"
        fill={brand.mint}
      />
    </G>
  );
}

function Gear() {
  return (
    <G>
      <Shadow rx={64} />
      <Path
        d="M 100 14 L 116 30 L 138 24 L 144 46 L 166 52 L 162 74 L 178 92 L 162 108 L 168 130 L 146 134 L 138 156 L 116 152 L 100 168 L 84 152 L 62 156 L 56 134 L 34 130 L 38 108 L 22 92 L 38 74 L 34 52 L 56 46 L 62 24 L 84 30 Z"
        fill={brand.conecta}
      />
      <Circle cx="100" cy="92" r="28" fill={brand.mintLight} />
    </G>
  );
}

function Shield() {
  return (
    <G>
      <Shadow rx={56} />
      <Path
        d="M 100 18 L 168 44 L 168 100 C 168 140, 138 170, 100 184 C 62 170, 32 140, 32 100 L 32 44 Z"
        fill={brand.mint}
      />
      <Path
        d="M 64 96 L 90 122 L 138 74"
        stroke="#FFFFFF"
        strokeWidth="10"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </G>
  );
}

function Moon() {
  return (
    <G>
      <Defs>
        <RadialGradient id="moon" cx="40%" cy="40%">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor={brand.cronosSoft} />
        </RadialGradient>
      </Defs>
      <Shadow rx={56} />
      <Path
        d="M 130 30 C 80 30, 40 70, 40 120 C 40 168, 78 198, 124 188 C 90 178, 70 144, 70 110 C 70 76, 90 50, 130 30 Z"
        fill="url(#moon)"
      />
      <Circle cx="156" cy="40" r="3" fill={brand.lumi} />
      <Circle cx="170" cy="80" r="2.5" fill={brand.lumi} />
      <Circle cx="160" cy="120" r="2" fill={brand.lumi} />
    </G>
  );
}

function Sparkle() {
  return (
    <G>
      <Path
        d="M 100 20 L 112 88 L 180 100 L 112 112 L 100 180 L 88 112 L 20 100 L 88 88 Z"
        fill={brand.lumi}
      />
    </G>
  );
}
