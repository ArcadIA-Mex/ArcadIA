import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const DOUBTS = [
  { name: 'Isabella M.', time: '12:00 PM', resource: 'Pág. 40', prompt: 'Causas de la Guerra de Reforma' },
  { name: 'Carlos R.', time: '11:42 AM', resource: 'Pág. 56', prompt: '¿Qué es la Constitución de 1917?' },
  { name: 'Ana P.', time: '10:30 AM', resource: 'Pág. 42', prompt: 'Dame 3 ejemplos de reformas' },
];

const AGENT_USAGE = [
  { name: 'Resume', count: 45 },
  { name: 'Analiza', count: 30 },
  { name: 'Destaca', count: 60 },
  { name: 'Explica', count: 25 },
];

export default function ClaseDetail() {
  const params = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const max = Math.max(...AGENT_USAGE.map((a) => a.count));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="2° B · Historia de México" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <SectionHeader title="Temas con más dudas" />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          <Chip label="Unidad 1 (12)" active />
          <Chip label="Unidad 2 (8)" />
          <Chip label="Unidad 3 (5)" />
        </View>

        <SectionHeader title="Conceptos mal comprendidos" />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 18 }}>
          {['Independencia', 'Revolución', 'Constitución', 'Guerra', 'Tratados'].map((c) => <Chip key={c} label={c} />)}
        </View>

        <SectionHeader title="Prompts por mini-agente" />
        <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 18 }}>
          {AGENT_USAGE.map((a) => (
            <View key={a.name} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={typography.bodyWhite}>{a.name}</Text>
                <Text style={{ color: colors.accent, fontWeight: '800' }}>{a.count}</Text>
              </View>
              <View style={{ height: 8, backgroundColor: colors.border, borderRadius: 4, overflow: 'hidden' }}>
                <View style={{ width: `${(a.count / max) * 100}%`, height: '100%', backgroundColor: colors.accent }} />
              </View>
            </View>
          ))}
        </View>

        <SectionHeader title="Prompts de estudiantes" />
        <View style={{ gap: 10 }}>
          {DOUBTS.map((d, i) => (
            <View key={i} style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={typography.bodyBold}>{d.name}</Text>
                <Text style={typography.caption}>{d.time}</Text>
              </View>
              <Text style={[typography.caption, { marginBottom: 4 }]}>Recurso SEP · {d.resource}</Text>
              <Text style={[typography.bodyWhite, { fontSize: 14 }]}>{d.prompt}</Text>
            </View>
          ))}
        </View>

        <View style={{ height: 18 }} />
        <PrimaryButton label="Sesión en vivo" icon="radio-outline" onPress={() => router.push(`/(teacher)/clases/sesion/${params.id}` as never)} />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Enviar retroalimentación" icon="paper-plane-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Exportar resumen del grupo" icon="download-outline" />
      </ScrollView>
    </View>
  );
}
