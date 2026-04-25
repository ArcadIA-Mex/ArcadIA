import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chip, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

interface KPI {
  label: string;
  value: string;
  unit?: string;
  sub?: string;
  delta: string;
  positive: boolean;
}

const KPIS: KPI[] = [
  { label: 'Inscripción total', value: '1,247', unit: 'estudiantes', delta: '+3.2%', positive: true },
  { label: 'Promedio general', value: '8.7/10', delta: '+0.4', positive: true },
  { label: 'Tasa de retención', value: '94.3%', sub: 'meta: 95%', delta: '-0.7%', positive: false },
  { label: 'Uso ArcadIA', value: '847', unit: 'hrs/sem', delta: '89% meta', positive: true },
];

const STAFF = [
  { name: 'Prof. Martínez', groups: 5, students: 156, engagement: 92, rating: 9.1 },
  { name: 'Prof. Rodríguez', groups: 4, students: 128, engagement: 78, rating: 8.3 },
  { name: 'Prof. López', groups: 6, students: 189, engagement: 85, rating: 8.8 },
  { name: 'Prof. García', groups: 3, students: 95, engagement: 95, rating: 9.5 },
];

const TREND = [5, 6, 7, 6.5, 7.5, 8, 8.2, 8.4, 8.3, 8.6, 8.7, 8.9];

export default function DirectorHome() {
  const [period, setPeriod] = useState<'Mensual' | 'Trimestral' | 'Anual'>('Trimestral');

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <TouchableOpacity>
            <Ionicons name="menu" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={typography.appTitle}>Colegio San Patricio</Text>
          <TouchableOpacity>
            <Ionicons name="notifications-outline" size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
          <Text style={typography.screenTitle}>Panel Directivo</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>Ciclo 2025–2026</Text>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['Mensual', 'Trimestral', 'Anual'] as const).map((p) => (
              <Chip key={p} label={p} active={period === p} onPress={() => setPeriod(p)} />
            ))}
          </View>
          <TouchableOpacity>
            <Text style={typography.link}>PDF →</Text>
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <SectionHeader title="Indicadores clave" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {KPIS.map((k) => (
              <View
                key={k.label}
                style={{
                  width: '47.5%',
                  backgroundColor: colors.bgCard,
                  padding: 14,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={typography.caption}>{k.label}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: 6 }}>
                  <Text style={[typography.statMD, { fontSize: 26 }]}>{k.value}</Text>
                </View>
                {k.unit ? <Text style={typography.caption}>{k.unit}</Text> : null}
                {k.sub ? <Text style={typography.caption}>{k.sub}</Text> : null}
                <Text style={{ color: k.positive ? colors.accent : colors.danger, fontWeight: '800', fontSize: 12, marginTop: 6 }}>
                  {k.delta}
                </Text>
              </View>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title="Tendencia mensual" />
          <View style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 110, gap: 6 }}>
              {TREND.map((v, i) => (
                <View key={i} style={{ flex: 1, alignItems: 'center' }}>
                  <View
                    style={{
                      height: `${(v / 10) * 100}%`,
                      width: '100%',
                      backgroundColor: colors.accent,
                      borderRadius: 4,
                      opacity: 0.35 + (i / TREND.length) * 0.65,
                    }}
                  />
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
              {['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((m, i) => (
                <Text key={i} style={[typography.caption, { flex: 1, textAlign: 'center', fontSize: 10 }]}>{m}</Text>
              ))}
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 22 }}>
          <SectionHeader title="Docentes" right={<Text style={typography.link}>Ver todos →</Text>} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {STAFF.map((s) => (
              <View
                key={s.name}
                style={{ width: '47.5%', backgroundColor: colors.bgCard, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}
              >
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 13 }}>{s.name}</Text>
                <Text style={[typography.bodyWhite, { fontSize: 12, marginTop: 4 }]}>{s.groups} grupos · {s.students} alumnos</Text>
                <Text style={[typography.caption, { marginTop: 4 }]}>{s.engagement}% eng · {s.rating}/10</Text>
                <View style={{ height: 4, marginTop: 8, backgroundColor: colors.border, borderRadius: 2, overflow: 'hidden' }}>
                  <View style={{ height: '100%', width: `${s.engagement}%`, backgroundColor: colors.accent }} />
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
