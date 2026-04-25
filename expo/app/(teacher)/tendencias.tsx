import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { ProgressBar, SectionHeader } from '@/components/ui';

type Range = '7d' | '30d' | 'cycle';

interface Keyword {
  word: string;
  count: number;
  subject: 'matematicas' | 'biologia' | 'historia' | 'lenguajes' | 'quimica' | 'fisica';
}

const KEYWORDS: Keyword[] = [
  { word: 'ecuaciones', count: 47, subject: 'matematicas' },
  { word: 'movimiento', count: 31, subject: 'fisica' },
  { word: 'independencia', count: 28, subject: 'historia' },
  { word: 'fotosíntesis', count: 24, subject: 'biologia' },
  { word: 'célula', count: 22, subject: 'biologia' },
  { word: 'ácidos', count: 19, subject: 'quimica' },
  { word: 'fracciones', count: 17, subject: 'matematicas' },
  { word: 'argumentación', count: 15, subject: 'lenguajes' },
  { word: 'velocidad', count: 14, subject: 'fisica' },
  { word: 'revolución', count: 13, subject: 'historia' },
  { word: 'biodiversidad', count: 12, subject: 'biologia' },
  { word: 'tabla periódica', count: 11, subject: 'quimica' },
  { word: 'álgebra', count: 10, subject: 'matematicas' },
  { word: 'literatura', count: 8, subject: 'lenguajes' },
];

const SUBJECT_COLORS: Record<Keyword['subject'], string> = {
  matematicas: '#00D1B2',
  biologia: '#10B981',
  historia: '#FFD700',
  lenguajes: '#F59E0B',
  quimica: '#A855F7',
  fisica: '#7B5EA7',
};

const PROBLEM_UNITS = [
  { rank: 1, emoji: '🧮', name: 'Ecuaciones Lineales', subject: 'Matemáticas · 2°', queries: 47, students: 18, trend: 'up' as const },
  { rank: 2, emoji: '🌋', name: 'Placas Tectónicas', subject: 'Geografía · 1°', queries: 31, students: 12, trend: 'up' as const },
  { rank: 3, emoji: '⚗️', name: 'Ácidos y Bases', subject: 'Química · 3°', queries: 28, students: 10, trend: 'flat' as const },
  { rank: 4, emoji: '🏃', name: 'El Movimiento', subject: 'Física · 2°', queries: 22, students: 9, trend: 'up' as const },
  { rank: 5, emoji: '🦠', name: 'La Célula', subject: 'Biología · 1°', queries: 19, students: 8, trend: 'down' as const },
];

const INSIGHTS = [
  '💡 Tus alumnos usan Explica 3× más en Física que en Historia',
  '💡 La actividad sube los martes de 4-6pm',
  '💡 1er Grado es el grupo más activo esta semana',
  '⚠️ Probable área de dificultad: Ecuaciones Lineales (18 alumnos)',
];

export default function TendenciasScreen() {
  const [range, setRange] = useState<Range>('7d');

  const heatmap = useMemo(() => {
    const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
    const hours = [8, 10, 12, 14, 16, 18, 20];
    const grid: { day: string; hour: number; intensity: number }[] = [];
    days.forEach((d, di) => {
      hours.forEach((h, hi) => {
        const peak = di < 5 && hi >= 3 && hi <= 5 ? 0.9 : Math.random() * 0.6;
        grid.push({ day: d, hour: h, intensity: peak });
      });
    });
    return { days, hours, grid };
  }, []);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          <Text style={typography.screenTitle}>Tendencias</Text>
          <Text style={typography.caption}>Patrones y dificultades de tu grupo</Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
          {([
            { id: '7d' as const, label: 'Esta semana' },
            { id: '30d' as const, label: 'Este mes' },
            { id: 'cycle' as const, label: 'Ciclo escolar' },
          ]).map((r) => (
            <TouchableOpacity
              key={r.id}
              onPress={() => setRange(r.id)}
              style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: range === r.id ? colors.accent : colors.bgCardElevated, borderWidth: 1, borderColor: range === r.id ? colors.accent : colors.border }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: range === r.id ? colors.textInverse : colors.textPrimary }}>{r.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 16 }}>
          <SectionHeader title="Términos más buscados" />
          <View style={{ padding: 16, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
            <Text style={[typography.caption, { marginBottom: 12 }]}>Esta semana tus alumnos buscan mucho:</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              {KEYWORDS.map((k) => {
                const size = 11 + Math.min(12, k.count / 4);
                const color = SUBJECT_COLORS[k.subject];
                return (
                  <View
                    key={k.word}
                    style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: color + '18', borderWidth: 1, borderColor: color + '55' }}
                  >
                    <Text style={{ fontSize: size, fontWeight: '700', color }}>{k.word}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SectionHeader title="Top 5 unidades problemáticas" />
          <View style={{ gap: 10 }}>
            {PROBLEM_UNITS.map((u) => (
              <View key={u.name} style={{ padding: 12, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 14, fontWeight: '800', color: colors.accent }}>{u.rank}</Text>
                </View>
                <Text style={{ fontSize: 22 }}>{u.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={typography.bodyBold} numberOfLines={1}>{u.name}</Text>
                  <Text style={typography.caption}>{u.subject}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={[typography.bodyBold, { color: colors.accent }]}>{u.queries}</Text>
                  <Text style={typography.caption}>{u.students} alumnos</Text>
                </View>
                <Ionicons
                  name={u.trend === 'up' ? 'trending-up' : u.trend === 'down' ? 'trending-down' : 'remove'}
                  size={18}
                  color={u.trend === 'up' ? colors.danger : u.trend === 'down' ? colors.success : colors.textMuted}
                />
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SectionHeader title="Insights automáticos" />
          <View style={{ gap: 8 }}>
            {INSIGHTS.map((i) => (
              <View key={i} style={{ padding: 12, borderRadius: 10, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
                <Text style={[typography.body, { fontSize: 13 }]}>{i}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SectionHeader title="Mapa de uso semanal" />
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
            <Text style={[typography.caption, { marginBottom: 10 }]}>Pico: martes 4-6pm</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <View style={{ width: 22, gap: 6, paddingTop: 14 }}>
                {heatmap.hours.map((h) => (
                  <Text key={h} style={{ fontSize: 9, color: colors.textMuted, height: 18 }}>{h}h</Text>
                ))}
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginBottom: 4 }}>
                  {heatmap.days.map((d, i) => (
                    <Text key={i} style={{ fontSize: 10, color: colors.textMuted, fontWeight: '700' }}>{d}</Text>
                  ))}
                </View>
                {heatmap.hours.map((h, hi) => (
                  <View key={h} style={{ flexDirection: 'row', justifyContent: 'space-around', height: 18, marginBottom: 6 }}>
                    {heatmap.days.map((_, di) => {
                      const cell = heatmap.grid.find((c) => c.day === heatmap.days[di] && c.hour === h);
                      const intensity = cell?.intensity ?? 0;
                      return (
                        <View
                          key={`${di}-${hi}`}
                          style={{
                            width: 28,
                            height: 18,
                            borderRadius: 4,
                            backgroundColor: `rgba(0, 209, 178, ${0.1 + intensity * 0.85})`,
                          }}
                        />
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SectionHeader title="Distribución por agente" />
          <View style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
            {[
              { name: 'Explica', pct: 38, color: '#F59E0B' },
              { name: 'ResumIA', pct: 24, color: '#4ECDC4' },
              { name: 'Evalúa', pct: 16, color: '#EF4444' },
              { name: 'Destaca', pct: 11, color: '#FFD700' },
              { name: 'Planifica', pct: 7, color: '#10B981' },
              { name: 'Analiza', pct: 4, color: '#A855F7' },
            ].map((a) => (
              <View key={a.name}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                  <Text style={typography.caption}>{a.name}</Text>
                  <Text style={[typography.captionBold, { color: a.color }]}>{a.pct}%</Text>
                </View>
                <ProgressBar pct={a.pct} color={a.color} />
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
