import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleProp, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { AlertCircle, AlertTriangle, BookOpen, GraduationCap, Bot } from 'lucide-react-native';
import {
  btnPrimary, btnSecondary, chipActive, chipStyle, colors, typography,
  surface, ink, line, accent, danger, warn,
} from '@/constants/theme';

export function Chip({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: string;
  testID?: string;
}) {
  return (
    <TouchableOpacity
      onPress={() => {
        if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      style={active ? chipActive : chipStyle}
      testID={testID}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Text
          style={[
            typography.chipLabel,
            { color: active ? accent.text : ink[900] },
          ]}
        >
          {label}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export function SectionHeader({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
        marginTop: 8,
      }}
    >
      <Text style={typography.sectionHead}>{title}</Text>
      {right}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  icon,
  testID,
  style,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  icon?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      onPress={() => {
        if (disabled) return;
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.();
      }}
      disabled={disabled}
      activeOpacity={0.85}
      style={[btnPrimary, disabled && { opacity: 0.5 }, style]}
      testID={testID}
    >
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}

export function SecondaryButton({
  label,
  onPress,
  icon,
  testID,
  style,
}: {
  label: string;
  onPress?: () => void;
  icon?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <TouchableOpacity
      onPress={() => {
        if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      activeOpacity={0.85}
      style={[btnSecondary, style]}
      testID={testID}
    >
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Text style={{ color: ink[900], fontWeight: '600', fontSize: 14 }}>{label}</Text>
      </View>
    </TouchableOpacity>
  );
}

export function DisclaimerBar() {
  return (
    <View
      style={{
        paddingVertical: 14,
        paddingHorizontal: 16,
        borderTopWidth: 1,
        borderTopColor: line.default,
        gap: 6,
        backgroundColor: surface.page,
      }}
    >
      <Text style={typography.caption}>La IA no entrega tareas; te guía paso a paso.</Text>
    </View>
  );
}

export function CitationBadge({
  source = 'SEP',
  bloque,
  unidad,
  pagina,
}: {
  source?: string;
  bloque: number | string;
  unidad: number | string;
  pagina: number | string;
}) {
  return (
    <Text style={typography.citation}>
      Citas: {`{fuente: '${source}', bloque: '${bloque}', unidad: '${unidad}', página: '${pagina}'}`}
    </Text>
  );
}

export function SepCitationBadge({
  bookTitle,
  collection,
  grade,
}: {
  bookTitle: string;
  collection: string;
  grade: string;
}) {
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: line.default,
        paddingTop: 10,
        marginTop: 10,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <BookOpen size={14} color={accent.default} strokeWidth={1.75} />
        <Text style={[typography.captionBold, { color: ink[900] }]} numberOfLines={2}>{bookTitle}</Text>
      </View>
      <Text style={typography.caption}>{collection} · {grade}</Text>
      <Text style={typography.caption}>SEP-CONALITEG · Ciclo 2025-2026</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
        <GraduationCap size={14} color={warn.default} strokeWidth={1.75} />
        <Text style={[typography.caption, { color: warn.default }]}>Alineado al Plan NEM · Fase 6</Text>
      </View>
    </View>
  );
}

export function LoadingCard({ lines = 5 }: { lines?: number }) {
  const v = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(v, { toValue: 0.4, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View
      style={{
        backgroundColor: surface.raised,
        borderRadius: 6,
        padding: 20,
        borderWidth: 1,
        borderColor: line.default,
        gap: 10,
      }}
    >
      {Array.from({ length: lines }).map((_, i) => (
        <Animated.View
          key={i}
          style={{
            height: 12,
            borderRadius: 3,
            backgroundColor: line.default,
            width: `${70 + (i % 3) * 10}%`,
            opacity: v,
          }}
        />
      ))}
    </View>
  );
}

export function ErrorCard({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View
      style={{
        backgroundColor: danger.wash,
        borderRadius: 6,
        padding: 16,
        borderWidth: 1,
        borderColor: danger.default,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <AlertCircle size={20} color={danger.default} strokeWidth={1.75} />
      <Text style={{ flex: 1, color: danger.default, fontSize: 14 }}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry}>
          <Text style={[typography.link, { color: danger.default }]}>Reintentar</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon?: string;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ padding: 20, gap: 8, alignItems: 'flex-start' }}>
      <Text style={{ fontSize: 16, fontWeight: '600', color: ink[900] }}>{title}</Text>
      {subtitle ? (
        <Text style={{ fontSize: 14, color: ink[500] }}>{subtitle}</Text>
      ) : null}
      {actionLabel ? (
        <View style={{ marginTop: 4 }}>
          <SecondaryButton label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

export function PromptLimitBanner({ used, limit }: { used: number; limit: number }) {
  if (used < limit - 2) return null;
  const reached = used >= limit;
  return (
    <View
      style={{
        backgroundColor: reached ? danger.wash : warn.wash,
        borderRadius: 6,
        padding: 10,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: reached ? danger.default : warn.default,
      }}
    >
      <AlertTriangle size={16} color={reached ? danger.default : warn.default} strokeWidth={1.75} />
      <Text style={[typography.caption, { color: ink[900], flex: 1 }]}>
        {reached ? 'Alcanzaste el límite diario de prompts.' : `Usaste ${used}/${limit} prompts hoy`}
      </Text>
    </View>
  );
}

export function DifficultyBadge({ level }: { level: 'Básico' | 'Intermedio' | 'Avanzado' }) {
  const bg = level === 'Básico' ? accent.wash : level === 'Intermedio' ? warn.wash : danger.wash;
  const fg = level === 'Básico' ? accent.text : level === 'Intermedio' ? warn.default : danger.default;
  return (
    <View
      style={{
        height: 20,
        paddingHorizontal: 8,
        borderRadius: 3,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: fg, fontSize: 11, fontWeight: '600' }}>{level}</Text>
    </View>
  );
}

export function StatusDot({ status }: { status: 'active' | 'inactive' | 'disconnected' }) {
  const c = status === 'active' ? accent.default : status === 'inactive' ? warn.default : ink[300];
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />;
}

export function ScoreBar({ score, maxScore = 100 }: { score: number; maxScore?: number }) {
  const pct = Math.max(0, Math.min(1, score / maxScore));
  const c = pct >= 0.6 ? accent.default : danger.default;
  return (
    <View style={{ height: 10, backgroundColor: line.default, borderRadius: 5, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${pct * 100}%`, backgroundColor: c, borderRadius: 5 }} />
    </View>
  );
}

export function ProgressBar({ pct, color, height = 6 }: { pct: number; color?: string; height?: number }) {
  return (
    <View style={{ height, backgroundColor: line.default, borderRadius: height / 2, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color ?? accent.default, borderRadius: height / 2 }} />
    </View>
  );
}

export function AgentIcon({ icon, size = 40 }: { icon?: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 6,
        backgroundColor: accent.wash,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: line.default,
      }}
    >
      <Bot size={size * 0.5} color={accent.default} strokeWidth={1.75} />
    </View>
  );
}
