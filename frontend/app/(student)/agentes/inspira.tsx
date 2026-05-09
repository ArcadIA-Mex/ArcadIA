import React, { useState } from 'react';
import { ScrollView, Text, View, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, PrimaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

const MESSAGES = [
  'Cada página que lees te acerca a la versión que quieres ser.',
  'Un estudio corto y constante vale más que una maratón eventual.',
  'Tu curiosidad es el motor más poderoso que tienes.',
  'Pequeños pasos, grandes resultados. Sigue avanzando.',
];

const GOALS = [
  { title: 'Pasar examen de Biología', pct: 72, date: '30 abr' },
  { title: 'Leer 3 libros del semestre', pct: 40, date: '15 may' },
  { title: 'Mejorar promedio a 9.0', pct: 55, date: '01 jun' },
];

const BADGES = [
  { emoji: '🔥', title: '7 días seguidos', desc: 'Estudia 7 días sin faltar', unlocked: true },
  { emoji: '📚', title: 'Lector voraz', desc: 'Completa 10 resúmenes', unlocked: true },
  { emoji: '🧠', title: 'Mente brillante', desc: 'Saca 100 en un examen', unlocked: false },
  { emoji: '🎯', title: 'Enfocado', desc: 'Termina un plan de estudio', unlocked: false },
];

export default function Inspira() {
  const { user } = useAuth();
  const [msgIdx, setMsgIdx] = useState<number>(0);
  const days = user?.streakDays ?? 14;
  const week = Array.from({ length: 7 }).map((_, i) => ({ day: ['L', 'M', 'M', 'J', 'V', 'S', 'D'][i], done: i < 5 }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Inspira" showBack onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <LinearGradient
          colors={[colors.accentBg, colors.bg]}
          style={{ borderRadius: 20, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: colors.accent }}
        >
          <Text style={{ fontSize: 64 }}>🔥</Text>
          <Text style={[typography.statLG, { marginTop: 4 }]}>{days} días</Text>
          <Text style={{ color: colors.accent, fontWeight: '800', marginTop: 4 }}>¡Sigue así!</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 18 }}>
            {week.map((d, i) => (
              <View key={i} style={{ alignItems: 'center', gap: 4 }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    backgroundColor: d.done ? colors.accent : colors.bgCardElevated,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1,
                    borderColor: d.done ? colors.accent : colors.border,
                  }}
                >
                  {d.done ? <Ionicons name="checkmark" size={14} color={colors.textInverse} /> : null}
                </View>
                <Text style={typography.caption}>{d.day}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>

        <View style={{ height: 22 }} />
        <View
          style={{
            backgroundColor: colors.bgCardElevated,
            borderRadius: 16,
            padding: 20,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Ionicons name="sparkles" size={26} color={colors.accent} />
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontStyle: 'italic', lineHeight: 24, marginTop: 10 }}>
            "{MESSAGES[msgIdx]}"
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
            <Text style={typography.caption}>Generado para ti hoy</Text>
            <TouchableOpacity onPress={() => setMsgIdx((i) => (i + 1) % MESSAGES.length)}>
              <Ionicons name="refresh" size={18} color={colors.accent} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead]}>Mis metas</Text>
        <View style={{ gap: 10 }}>
          {GOALS.map((g) => (
            <View
              key={g.title}
              style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                <Text style={[typography.bodyBold, { flex: 1 }]}>{g.title}</Text>
                <Text style={typography.caption}>{g.date}</Text>
              </View>
              <View style={{ height: 6, backgroundColor: colors.border, borderRadius: 3 }}>
                <View style={{ height: '100%', width: `${g.pct}%`, backgroundColor: colors.accent, borderRadius: 3 }} />
              </View>
              <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700', marginTop: 6 }}>{g.pct}%</Text>
            </View>
          ))}
        </View>
        <View style={{ height: 10 }} />
        <PrimaryButton label="Nueva meta" icon="add-circle-outline" />

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead]}>Logros desbloqueados</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
          {BADGES.map((b) => (
            <View
              key={b.title}
              style={{
                width: 150,
                backgroundColor: colors.bgCard,
                padding: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: b.unlocked ? colors.accent : colors.border,
                opacity: b.unlocked ? 1 : 0.5,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontSize: 40 }}>{b.emoji}</Text>
              <Text style={[typography.bodyBold, { fontSize: 13, marginTop: 8, textAlign: 'center' }]}>{b.title}</Text>
              <Text style={[typography.caption, { textAlign: 'center', marginTop: 4 }]}>{b.desc}</Text>
              {!b.unlocked ? (
                <Ionicons name="lock-closed" size={14} color={colors.textMuted} style={{ marginTop: 8 }} />
              ) : null}
            </View>
          ))}
        </ScrollView>
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
