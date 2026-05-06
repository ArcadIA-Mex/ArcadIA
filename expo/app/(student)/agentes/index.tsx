import { Ionicons } from '@expo/vector-icons';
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
      <TopBar title={isPrimaria ? '¡Mis agentes!' : 'Agentes IA'} rightIcon="information-circle-outline" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!isPrimaria ? (
          <View
            style={{
              backgroundColor: colors.bgCard,
              borderRadius: 12,
              padding: 14,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 20,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
              <Text style={typography.bodyBold}>Prompts hoy</Text>
              <Text style={{ color: reached ? colors.danger : colors.accent, fontWeight: '800' }}>
                {used}/{limit}
              </Text>
            </View>
            <ProgressBar pct={(used / limit) * 100} color={reached ? colors.danger : colors.accent} />
            <Text style={[typography.caption, { marginTop: 8 }]}>
              {reached ? 'Límite alcanzado. Vuelve mañana o contacta al docente.' : 'Cada agente cuenta como 1 prompt.'}
            </Text>
          </View>
        ) : (
          <View
            style={{
              backgroundColor: colors.bgCard,
              borderRadius: tileRadius,
              padding: 16,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 20,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <Text style={{ fontSize: 32 }}>🌟</Text>
            <Text style={[typography.bodyBold, { flex: 1, fontSize: 16 }]}>
              ¡Hoy has aprendido mucho! Sigue así.
            </Text>
          </View>
        )}

        <SectionHeader title={isPrimaria ? 'Elige un agente' : 'Agentes principales'} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {primaryAgents.map((a, i) => {
            const tint = isPrimaria ? PRIMARIA_TINTS[i % PRIMARIA_TINTS.length] : colors.accent;
            return (
              <TouchableOpacity
                key={a.key}
                onPress={() => router.push(`/(student)/agentes/${a.key}` as never)}
                style={{
                  width: '47.5%',
                  minHeight: isPrimaria ? 160 : undefined,
                  backgroundColor: colors.bgCard,
                  padding: 16,
                  borderRadius: tileRadius,
                  borderWidth: 1,
                  borderColor: colors.border,
                  gap: 10,
                }}
                testID={`agent-${a.key}`}
              >
                <View
                  style={{
                    width: isPrimaria ? 52 : 40,
                    height: isPrimaria ? 52 : 40,
                    borderRadius: isPrimaria ? 16 : 10,
                    backgroundColor: tint + '22',
                    borderWidth: 1,
                    borderColor: tint,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={a.icon as never} size={isPrimaria ? 28 : 22} color={tint} />
                </View>
                <Text style={[typography.bodyBold, { fontSize: isPrimaria ? 18 : 16 }]}>{a.name}</Text>
                {!isPrimaria ? (
                  <Text style={[typography.caption, { minHeight: 32 }]}>{a.desc}</Text>
                ) : null}
                {!isPrimaria ? (
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 999,
                      backgroundColor: reached ? '#2A1515' : colors.accentBg,
                      borderWidth: 1,
                      borderColor: reached ? colors.danger : colors.accent,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '700', color: reached ? colors.danger : colors.accent }}>
                      {reached ? 'Límite' : 'Disponible'}
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </View>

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
                    borderWidth: 1,
                    borderColor: colors.border,
                    gap: 10,
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      backgroundColor: colors.accentBg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons name={a.icon as never} size={20} color={colors.accent} />
                  </View>
                  <Text style={[typography.bodyBold, { fontSize: 15 }]}>{a.name}</Text>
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
