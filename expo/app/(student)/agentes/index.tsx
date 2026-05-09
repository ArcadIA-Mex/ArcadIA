import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, ProgressBar, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { student, type LimitsResponse } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLevelTheme } from '@/providers/LevelThemeProvider';

const PRIMARIA_TINTS = ['#5BE584', '#FFD166', '#FF9AA2', '#A5D8FF', '#FFB26B'];

// Card border colors per agent (matches design)
const AGENT_BORDER_COLORS: Record<string, string> = {
  explica: '#FCD34D',
  resumia: '#0B9E8A',
  destaca: '#FCD34D',
  planifica: '#3B82F6',
  busca: '#94A3B8',
};

export default function AgentsHub() {
  const router = useRouter();
  const { user } = useAuth();
  const { visibleAgents, isPrimaria, theme } = useLevelTheme();
  const [limits, setLimits] = useState<LimitsResponse | null>(null);

  useEffect(() => {
    student.limits().then(setLimits).catch(() => {});
  }, []);

  const used = limits?.promptsUsedToday ?? 0;
  const limit = limits?.dailyLimit ?? 30;
  const reached = used >= limit;

  const primaryAgents = visibleAgents.slice(0, isPrimaria ? visibleAgents.length : 4);
  const moreAgents = isPrimaria ? [] : visibleAgents.slice(4);

  const tileRadius = theme.radius.lg;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={isPrimaria ? '¡Mis agentes!' : 'Agentes IA'} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Prompt counter card */}
        {!isPrimaria ? (
          <View style={{
            backgroundColor: colors.bgCard,
            borderRadius: 14,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 20,
            shadowColor: '#000',
            shadowOpacity: 0.04,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text style={[typography.bodyBold, { fontSize: 15 }]}>Prompts hoy</Text>
                <Text style={[typography.caption, { marginTop: 2 }]}>Cada agente cuenta como 1 prompt.</Text>
              </View>
              <Text style={{ color: reached ? colors.danger : colors.accent, fontWeight: '900', fontSize: 22 }}>
                {used}/{limit}
              </Text>
            </View>
            <ProgressBar pct={(used / limit) * 100} color={reached ? colors.danger : colors.accent} height={8} />
            {reached ? (
              <Text style={[typography.caption, { marginTop: 8, color: colors.danger }]}>
                Límite alcanzado. Vuelve mañana o contacta al docente.
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={{
            backgroundColor: colors.bgCardElevated,
            borderRadius: tileRadius,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}>
            <Text style={{ fontSize: 32 }}>🌟</Text>
            <Text style={[typography.bodyBold, { flex: 1, fontSize: 16 }]}>
              ¡Hoy has aprendido mucho! Sigue así.
            </Text>
          </View>
        )}

        {/* Primary agents grid */}
        <SectionHeader title={isPrimaria ? 'Elige un agente' : 'Agentes principales'} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {primaryAgents.map((a, i) => {
            const borderColor = isPrimaria
              ? PRIMARIA_TINTS[i % PRIMARIA_TINTS.length]
              : (AGENT_BORDER_COLORS[a.key] ?? colors.border);
            const tint = isPrimaria ? PRIMARIA_TINTS[i % PRIMARIA_TINTS.length] : colors.accent;
            return (
              <TouchableOpacity
                key={a.key}
                onPress={() => router.push(`/(student)/agentes/${a.key}` as never)}
                style={{
                  width: '47.5%',
                  minHeight: isPrimaria ? 160 : 180,
                  backgroundColor: colors.bgCard,
                  padding: 16,
                  borderRadius: tileRadius,
                  borderWidth: 2,
                  borderColor: borderColor,
                  gap: 10,
                  shadowColor: '#000',
                  shadowOpacity: 0.04,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 2,
                }}
                testID={`agent-${a.key}`}
              >
                <View style={{
                  width: isPrimaria ? 52 : 44,
                  height: isPrimaria ? 52 : 44,
                  borderRadius: isPrimaria ? 16 : 12,
                  backgroundColor: tint + '22',
                  borderWidth: 1,
                  borderColor: tint + '66',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  <Text style={{ fontSize: isPrimaria ? 28 : 24 }}>{a.emoji}</Text>
                </View>
                <Text style={[typography.bodyBold, { fontSize: isPrimaria ? 18 : 15 }]}>{a.name}</Text>
                {!isPrimaria ? (
                  <Text style={[typography.caption, { minHeight: 32, lineHeight: 18 }]}>{a.desc}</Text>
                ) : null}
                {!isPrimaria ? (
                  <TouchableOpacity
                    onPress={() => router.push(`/(student)/agentes/${a.key}` as never)}
                    style={{
                      backgroundColor: reached ? '#FEF2F2' : colors.accent,
                      borderRadius: 8,
                      paddingVertical: 8,
                      alignItems: 'center',
                      marginTop: 4,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: reached ? colors.danger : '#FFFFFF' }}>
                      {reached ? 'Límite' : 'Disponible'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* More tools section */}
        {moreAgents.length > 0 ? (
          <>
            <View style={{ height: 24 }} />
            <SectionHeader title="Más herramientas" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              {moreAgents.map((a) => (
                <TouchableOpacity
                  key={a.key}
                  onPress={() => router.push(`/(student)/agentes/${a.key}` as never)}
                  style={{
                    width: 180,
                    backgroundColor: colors.bgCard,
                    padding: 14,
                    borderRadius: 14,
                    borderWidth: 1.5,
                    borderColor: AGENT_BORDER_COLORS[a.key] ?? colors.border,
                    gap: 8,
                    shadowColor: '#000',
                    shadowOpacity: 0.03,
                    shadowRadius: 6,
                    shadowOffset: { width: 0, height: 1 },
                    elevation: 1,
                  }}
                >
                  <View style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    backgroundColor: colors.accentBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <Text style={{ fontSize: 20 }}>{a.emoji}</Text>
                  </View>
                  <Text style={[typography.bodyBold, { fontSize: 14 }]}>{a.name}</Text>
                  <Text style={[typography.caption, { minHeight: 32 }]}>{a.desc}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
