import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { btnPrimary, btnSecondary, chipActive, chipStyle, colors, typography } from '@/constants/theme';

export function Chip({
  label,
  active,
  onPress,
  icon,
  testID,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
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
        {icon ? (
          <Ionicons
            name={icon}
            size={14}
            color={active ? colors.textInverse : colors.textPrimary}
          />
        ) : null}
        <Text
          style={[
            typography.chipLabel,
            { color: active ? colors.textInverse : colors.textPrimary },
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
  icon?: keyof typeof Ionicons.glyphMap;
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
        {icon ? <Ionicons name={icon} size={18} color={colors.textInverse} /> : null}
        <Text style={{ color: colors.textInverse, fontWeight: '800', fontSize: 16 }}>{label}</Text>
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
  icon?: keyof typeof Ionicons.glyphMap;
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
        {icon ? <Ionicons name={icon} size={18} color={colors.textPrimary} /> : null}
        <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>{label}</Text>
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
        borderTopColor: colors.border,
        gap: 6,
        backgroundColor: colors.bg,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="shield-checkmark" size={13} color={colors.accent} />
          <Text style={typography.citation}>Alineado a SEP · Sin subir archivos</Text>
        </View>
        <Ionicons name="options-outline" size={16} color={colors.textMuted} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={typography.caption}>La IA no entrega tareas; te guía paso a paso.</Text>
        <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
      </View>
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
        borderTopColor: colors.border,
        paddingTop: 10,
        marginTop: 10,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name="library" size={13} color={colors.accent} />
        <Text style={[typography.captionBold, { color: colors.textPrimary }]} numberOfLines={2}>{bookTitle}</Text>
      </View>
      <Text style={typography.caption}>{collection} · {grade}</Text>
      <Text style={typography.caption}>SEP-CONALITEG · Ciclo 2025-2026</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
        <Ionicons name="school" size={12} color={colors.gold} />
        <Text style={[typography.caption, { color: colors.goldSoft }]}>Alineado al Plan NEM · Fase 6</Text>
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
        backgroundColor: colors.bgCardElevated,
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.border,
        gap: 10,
      }}
    >
      {Array.from({ length: lines }).map((_, i) => (
        <Animated.View
          key={i}
          style={{
            height: 12,
            borderRadius: 6,
            backgroundColor: colors.border,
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
        backgroundColor: '#2A1515',
        borderRadius: 12,
        padding: 16,
        borderWidth: 1,
        borderColor: colors.danger,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <Ionicons name="alert-circle" size={22} color={colors.danger} />
      <Text style={{ flex: 1, color: colors.textPrimary, fontSize: 14 }}>{message}</Text>
      {onRetry ? (
        <TouchableOpacity onPress={onRetry}>
          <Text style={[typography.link, { color: colors.danger }]}>Reintentar</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function EmptyState({
  icon = 'file-tray-outline',
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, paddingHorizontal: 24 }}>
      <View
        style={{
          width: 72,
          height: 72,
          borderRadius: 36,
          backgroundColor: colors.bgCardElevated,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 16,
          borderWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Ionicons name={icon} size={32} color={colors.accent} />
      </View>
      <Text style={[typography.agentName, { textAlign: 'center', marginBottom: 6 }]}>{title}</Text>
      {subtitle ? (
        <Text style={[typography.body, { textAlign: 'center', marginBottom: 16 }]}>{subtitle}</Text>
      ) : null}
      {actionLabel ? <PrimaryButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}

export function PromptLimitBanner({ used, limit }: { used: number; limit: number }) {
  if (used < limit - 2) return null;
  const reached = used >= limit;
  return (
    <View
      style={{
        backgroundColor: reached ? '#2A1515' : '#2A1F0A',
        borderRadius: 10,
        padding: 10,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        borderWidth: 1,
        borderColor: reached ? colors.danger : colors.warning,
      }}
    >
      <Ionicons name={reached ? 'alert-circle' : 'warning'} color={reached ? colors.danger : colors.warning} size={16} />
      <Text style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}>
        {reached ? 'Alcanzaste el límite diario de prompts.' : `Usaste ${used}/${limit} prompts hoy`}
      </Text>
    </View>
  );
}

export function DifficultyBadge({ level }: { level: 'Básico' | 'Intermedio' | 'Avanzado' }) {
  const bg = level === 'Básico' ? colors.accent : level === 'Intermedio' ? colors.warning : colors.danger;
  return (
    <View
      style={{
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: bg + '22',
        borderWidth: 1,
        borderColor: bg,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: bg, fontSize: 11, fontWeight: '700' }}>{level}</Text>
    </View>
  );
}

export function StatusDot({ status }: { status: 'active' | 'inactive' | 'disconnected' }) {
  const c = status === 'active' ? colors.accent : status === 'inactive' ? colors.warning : colors.textMuted;
  return <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />;
}

export function ScoreBar({ score, maxScore = 100 }: { score: number; maxScore?: number }) {
  const pct = Math.max(0, Math.min(1, score / maxScore));
  const color = pct >= 0.6 ? colors.accent : colors.danger;
  return (
    <View style={{ height: 10, backgroundColor: colors.border, borderRadius: 5, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${pct * 100}%`, backgroundColor: color, borderRadius: 5 }} />
    </View>
  );
}

export function ProgressBar({ pct, color = colors.accent, height = 6 }: { pct: number; color?: string; height?: number }) {
  return (
    <View style={{ height, backgroundColor: colors.border, borderRadius: height / 2, overflow: 'hidden' }}>
      <View style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color, borderRadius: height / 2 }} />
    </View>
  );
}

export function AgentIcon({ icon, size = 40 }: { icon: keyof typeof Ionicons.glyphMap; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: 10,
        backgroundColor: colors.accentBg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Ionicons name={icon} size={size * 0.55} color={colors.accent} />
    </View>
  );
}
