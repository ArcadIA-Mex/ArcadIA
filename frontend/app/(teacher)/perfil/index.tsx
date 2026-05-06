import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { LangToggle } from '@/components/LangToggle';
import { SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { teacher, type ClassRow, type TrendsData } from '@/lib/api';

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export default function TeacherPerfil() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [trends, setTrends] = useState<TrendsData | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const [cls, tr] = await Promise.all([
          teacher.classes(),
          teacher.trends({ days: 7 }),
        ]);
        setClasses(cls);
        setTrends(tr);
      } catch {}
      setLoadingStats(false);
    })();
  }, []);

  const totalStudents = classes.reduce((s, c) => s + c.student_count, 0);
  const totalPrompts = trends?.agentStats.reduce((s, r) => s + r.count, 0) ?? 0;
  const topSubject = trends?.subjectStats[0]?.subject ?? '—';

  const mostActiveDay = (() => {
    if (!trends?.dailyUsage.length) return '—';
    const sorted = [...trends.dailyUsage].sort((a, b) => b.count - a.count);
    const top = sorted[0];
    if (!top) return '—';
    const date = new Date(top.day);
    return isNaN(date.getTime()) ? top.day : DAY_NAMES[date.getDay()];
  })();

  const initials = `${user?.nombre ?? 'D'} ${user?.apellido ?? ''}`
    .trim()
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {/* Avatar + name */}
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View
            style={{
              width: 90,
              height: 90,
              borderRadius: 45,
              backgroundColor: colors.accentBg,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: colors.accent,
            }}
          >
            <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>
              {initials}
            </Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>
            Prof. {user ? `${user.nombre} ${user.apellido}` : 'Docente'}
          </Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {user?.schoolName ?? 'Escuela'}
          </Text>
        </View>

        {/* Stats — real data */}
        {loadingStats ? (
          <View
            style={{
              height: 68,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 20,
            }}
          >
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
            {[
              { l: 'Grupos', v: classes.length.toString() },
              { l: 'Alumnos', v: totalStudents.toString() },
              { l: 'Prompts (7d)', v: totalPrompts.toString() },
              {
                l: 'Tema top',
                v: topSubject.length > 8 ? topSubject.slice(0, 7) + '…' : topSubject,
              },
            ].map((s) => (
              <View
                key={s.l}
                style={{
                  flex: 1,
                  backgroundColor: colors.bgCard,
                  padding: 12,
                  borderRadius: 12,
                  alignItems: 'center',
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text
                  style={[typography.bodyBold, { fontSize: 14 }]}
                  numberOfLines={1}
                >
                  {s.v}
                </Text>
                <Text
                  style={[
                    typography.caption,
                    { marginTop: 4, textAlign: 'center', fontSize: 10 },
                  ]}
                >
                  {s.l}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* Trends snapshot */}
        {trends && (
          <View
            style={{
              backgroundColor: colors.bgCard,
              borderRadius: 12,
              padding: 14,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 16,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <Text style={typography.bodyBold}>Tendencias (7 días)</Text>
              <TouchableOpacity
                onPress={() => router.push('/(teacher)/tendencias' as never)}
              >
                <Text
                  style={[
                    typography.caption,
                    { color: colors.accent, fontWeight: '700' },
                  ]}
                >
                  Ver análisis →
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              {[
                {
                  icon: 'key-outline' as const,
                  label: 'Palabra clave',
                  value: trends.keywords[0]?.word ?? '—',
                  color: colors.accent,
                },
                {
                  icon: 'calendar-outline' as const,
                  label: 'Día más activo',
                  value: mostActiveDay,
                  color: colors.warning,
                },
              ].map((item) => (
                <View
                  key={item.label}
                  style={{
                    flex: 1,
                    backgroundColor: colors.bgCardElevated,
                    borderRadius: 10,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Ionicons
                    name={item.icon}
                    size={16}
                    color={item.color}
                    style={{ marginBottom: 6 }}
                  />
                  <Text
                    style={{
                      color: item.color,
                      fontWeight: '800',
                      fontSize: 14,
                    }}
                    numberOfLines={1}
                  >
                    {item.value}
                  </Text>
                  <Text
                    style={[typography.caption, { marginTop: 2, fontSize: 10 }]}
                  >
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>

            {trends.keywords.length > 0 && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {trends.keywords.slice(0, 8).map((k) => (
                  <View
                    key={k.word}
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: colors.accentBg,
                      borderWidth: 1,
                      borderColor: colors.accent + '44',
                    }}
                  >
                    <Text
                      style={{
                        color: colors.accentSoft,
                        fontSize: 11,
                        fontWeight: '600',
                      }}
                    >
                      {k.word}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Quick actions */}
        <Text style={[typography.captionBold, { marginBottom: 10 }]}>
          Acceso rápido
        </Text>
        {[
          {
            icon: 'bulb-outline' as const,
            label: 'Conceptos clave',
            desc: 'Define los conceptos por materia y grado',
            color: colors.warning,
            route: '/(teacher)/conceptos',
          },
          {
            icon: 'document-text-outline' as const,
            label: 'Crear quiz / tarea',
            desc: 'Genera preguntas con IA sobre cualquier tema',
            color: colors.info,
            route: '/(teacher)/quiz',
          },
          {
            icon: 'options-outline' as const,
            label: 'Límites de IA',
            desc: 'Controla cuántos prompts pueden hacer tus alumnos',
            color: colors.success,
            route: '/(teacher)/limites',
          },
          {
            icon: 'trending-up-outline' as const,
            label: 'Tendencias completas',
            desc: 'Análisis detallado por grado, hora y tema',
            color: colors.accent,
            route: '/(teacher)/tendencias',
          },
        ].map((a) => (
          <TouchableOpacity
            key={a.label}
            onPress={() => router.push(a.route as never)}
            style={{
              backgroundColor: colors.bgCard,
              borderRadius: 12,
              padding: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 10,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                backgroundColor: a.color + '22',
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1,
                borderColor: a.color + '44',
              }}
            >
              <Ionicons name={a.icon} size={20} color={a.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyBold}>{a.label}</Text>
              <Text style={[typography.caption, { marginTop: 2 }]}>{a.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ))}

        <View style={{ height: 12 }} />

        {/* Language & logout */}
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
            backgroundColor: colors.bgCard,
            padding: 14,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 10,
          }}
        >
          <Text style={typography.bodyBold}>Idioma / Language</Text>
          <LangToggle size="md" />
        </View>
        <SecondaryButton
          label="Cerrar sesión"
          icon="log-out-outline"
          onPress={async () => {
            await logout();
            router.replace('/(auth)/welcome');
          }}
        />
      </ScrollView>
    </View>
  );
}
