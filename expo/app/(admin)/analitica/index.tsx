import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const SUBJECTS = [
  { name: 'Matemáticas', color: '#4ADE80', data: [8, 10, 12, 11, 14, 9, 6] },
  { name: 'Historia', color: '#60A5FA', data: [5, 7, 9, 8, 11, 7, 4] },
  { name: 'Ciencias', color: '#FBBF24', data: [6, 8, 10, 12, 9, 8, 5] },
];
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

const FRICTION = [
  { name: 'Historia U3', pct: '42%', time: '18 min' },
  { name: 'Biología U5', pct: '38%', time: '22 min' },
  { name: 'Matemáticas U2', pct: '31%', time: '14 min' },
];

export default function Analitica() {
  const [limit, setLimit] = useState<number>(10);
  const [blockOpen, setBlockOpen] = useState<boolean>(true);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Analítica de escuela" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <SectionHeader title="Tendencias por materia · uso semanal" />
        <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: 'row', gap: 6, height: 140, alignItems: 'flex-end' }}>
            {DAYS.map((d, di) => (
              <View key={di} style={{ flex: 1, flexDirection: 'row', gap: 2, alignItems: 'flex-end', justifyContent: 'center' }}>
                {SUBJECTS.map((s) => (
                  <View
                    key={s.name}
                    style={{
                      width: 8,
                      height: `${(s.data[di] / 15) * 100}%`,
                      backgroundColor: s.color,
                      borderRadius: 2,
                    }}
                  />
                ))}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 2, marginTop: 8 }}>
            {DAYS.map((d, i) => (
              <Text key={i} style={[typography.caption, { flex: 1, textAlign: 'center', fontSize: 10 }]}>{d}</Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
            {SUBJECTS.map((s) => (
              <View key={s.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
                <Text style={typography.caption}>{s.name}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Uso por hora · mapa de calor" />
        <View style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
          {DAYS.map((d, di) => (
            <View key={di} style={{ flexDirection: 'row', gap: 2, marginBottom: 2, alignItems: 'center' }}>
              <Text style={[typography.caption, { width: 20 }]}>{d}</Text>
              {Array.from({ length: 12 }).map((_, hi) => {
                const intensity = Math.max(0.05, Math.min(1, (Math.sin(di + hi) + 1.1) / 2));
                return (
                  <View
                    key={hi}
                    style={{
                      flex: 1,
                      height: 22,
                      borderRadius: 3,
                      backgroundColor: `rgba(74, 222, 128, ${intensity.toFixed(2)})`,
                    }}
                  />
                );
              })}
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 2, marginTop: 4, paddingLeft: 22 }}>
            {Array.from({ length: 12 }).map((_, hi) => (
              <Text key={hi} style={[typography.caption, { flex: 1, textAlign: 'center', fontSize: 9 }]}>
                {hi + 7}
              </Text>
            ))}
          </View>
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Unidades con fricción" />
        <View style={{ gap: 10 }}>
          {FRICTION.map((u) => (
            <View key={u.name} style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={typography.bodyWhite}>{u.name}</Text>
              <Text style={typography.caption}>{u.pct} dudas · {u.time}</Text>
            </View>
          ))}
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Controles de uso responsable" />
        <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border, gap: 14 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={typography.bodyWhite}>Límite diario de prompts</Text>
            <Text style={{ color: colors.accent, fontWeight: '800' }}>{limit}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[5, 10, 15, 20, 30].map((n) => (
              <View
                key={n}
                onTouchEnd={() => setLimit(n)}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  borderRadius: 8,
                  alignItems: 'center',
                  backgroundColor: limit === n ? colors.accent : colors.bgCardElevated,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: limit === n ? colors.textInverse : colors.textPrimary, fontWeight: '700' }}>{n}</Text>
              </View>
            ))}
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyWhite}>Bloquear prompts abiertos</Text>
              <Text style={typography.caption}>Solo presets predefinidos para alumnos</Text>
            </View>
            <Switch
              value={blockOpen}
              onValueChange={setBlockOpen}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        <View style={{ height: 16 }} />
        <PrimaryButton label="Exportar reporte" icon="download-outline" />
        <Text style={[typography.caption, { marginTop: 12, textAlign: 'center' }]}>
          Datos agregados/anónimos para analítica; prompts auditables con fines pedagógicos.
        </Text>
      </ScrollView>
    </View>
  );
}
