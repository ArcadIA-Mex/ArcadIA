import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const AGENTS = [
  { name: 'ExplicaIA', pct: 35, color: '#4ADE80' },
  { name: 'GuideIA', pct: 28, color: '#22C55E' },
  { name: 'AssessIA', pct: 15, color: '#86EFAC' },
  { name: 'CreaIA', pct: 10, color: '#6B7A6B' },
  { name: 'AdaptaIA', pct: 7, color: '#6B7A6B' },
  { name: 'ComunicaIA', pct: 5, color: '#6B7A6B' },
];

const STAFF = [
  { name: 'Prof. Martínez', groups: 5, students: 156, engagement: 92, rating: 9.1 },
  { name: 'Prof. Rodríguez', groups: 4, students: 128, engagement: 78, rating: 8.3 },
  { name: 'Prof. López', groups: 6, students: 189, engagement: 85, rating: 8.8 },
  { name: 'Prof. García', groups: 3, students: 95, engagement: 95, rating: 9.5 },
  { name: 'Prof. Pérez', groups: 5, students: 160, engagement: 80, rating: 8.5 },
  { name: 'Prof. Sánchez', groups: 4, students: 130, engagement: 88, rating: 9.0 },
];

export default function Docentes() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Docentes" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>Métricas del equipo docente</Text>

        <View style={{ height: 18 }} />
        <SectionHeader title="Uso de agentes IA" />
        <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
          <Text style={typography.caption}>Distribución diaria</Text>
          <Text style={[typography.statLG, { marginTop: 6 }]}>35%</Text>
          <View style={{ flexDirection: 'row', gap: 2, marginTop: 10, height: 18, borderRadius: 6, overflow: 'hidden' }}>
            {AGENTS.map((a) => (
              <View key={a.name} style={{ flex: a.pct, backgroundColor: a.color }} />
            ))}
          </View>
          <View style={{ marginTop: 14, gap: 8 }}>
            {AGENTS.map((a) => (
              <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: a.color }} />
                <Text style={[typography.bodyWhite, { flex: 1, fontSize: 13 }]}>{a.name}</Text>
                <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{a.pct}%</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Equipo docente" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {STAFF.map((s) => (
            <View
              key={s.name}
              style={{
                width: '47.5%',
                backgroundColor: colors.bgCard,
                padding: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 14 }}>{s.name}</Text>
              <Text style={[typography.bodyWhite, { fontSize: 12, marginTop: 4 }]}>{s.groups} grupos · {s.students}</Text>
              <Text style={[typography.caption, { marginTop: 4 }]}>{s.engagement}% · {s.rating}/10</Text>
              <View style={{ height: 5, marginTop: 8, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' }}>
                <View style={{ height: '100%', width: `${s.engagement}%`, backgroundColor: colors.accent }} />
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
