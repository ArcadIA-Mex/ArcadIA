import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ProgressBar, PrimaryButton, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

export default function AlumnoDetail() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Isabella García" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 18 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.accent }}>
            <Text style={{ color: colors.accent, fontSize: 22, fontWeight: '900' }}>IG</Text>
          </View>
          <View>
            <Text style={typography.agentName}>Isabella García</Text>
            <Text style={typography.caption}>2° B · Activa hace 2 h</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
          {[
            { l: 'Promedio', v: '8.4' },
            { l: 'Prompts', v: '34' },
            { l: 'Racha', v: '7 d' },
            { l: 'Asistencia', v: '94%' },
          ].map((k) => (
            <View key={k.l} style={{ width: '47.5%', backgroundColor: colors.bgCard, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
              <Text style={typography.caption}>{k.l}</Text>
              <Text style={[typography.bodyBold, { fontSize: 20, marginTop: 2 }]}>{k.v}</Text>
            </View>
          ))}
        </View>

        <SectionHeader title="Desempeño por materia" />
        <View style={{ gap: 12, marginBottom: 18 }}>
          {[
            { n: 'Historia', pct: 84 },
            { n: 'Biología', pct: 91 },
            { n: 'Matemáticas', pct: 67 },
            { n: 'Español', pct: 78 },
          ].map((s) => (
            <View key={s.n}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                <Text style={typography.bodyWhite}>{s.n}</Text>
                <Text style={{ color: colors.accent, fontWeight: '700' }}>{s.pct}%</Text>
              </View>
              <ProgressBar pct={s.pct} />
            </View>
          ))}
        </View>

        <PrimaryButton label="Enviar mensaje" icon="chatbubble-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Ver historial completo" icon="time-outline" />
      </ScrollView>
    </View>
  );
}
