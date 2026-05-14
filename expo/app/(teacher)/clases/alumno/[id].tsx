import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { ProgressBar, PrimaryButton, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { teacher, type StudentDetailResponse } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

export default function AlumnoDetail() {
  const { t: lt } = useLang();
  const params = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<StudentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (params.id) {
      teacher.studentDetail(params.id)
        .then(setData)
        .catch(() => {})
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [params.id]);

  const fullName = data ? `${data.nombre} ${data.apellido}` : '…';
  const initials = data
    ? `${data.nombre[0] ?? ''}${data.apellido[0] ?? ''}`.toUpperCase()
    : '?';
  const maxSubjectCount = Math.max(...(data?.subjects.map((s) => s.count) ?? [1]), 1);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={fullName} showBack onBack={() => router.back()} />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 18 }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.accent }}>
              <Text style={{ color: colors.accent, fontSize: 22, fontWeight: '900' }}>{initials}</Text>
            </View>
            <View>
              <Text style={typography.agentName}>{fullName}</Text>
              {data ? (
                <Text style={typography.caption}>{gradeFullSecundariaLine(data.grade, lt)} · {data.group_name}</Text>
              ) : null}
            </View>
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
            {[
              { l: 'Consultas hoy', v: String(data?.promptsToday ?? 0) },
              { l: 'Total consultas', v: String(data?.totalPrompts ?? 0) },
              { l: 'Sesiones', v: String(data?.sessions ?? 0) },
            ].map((k) => (
              <View key={k.l} style={{ width: '47.5%', backgroundColor: colors.bgCard, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
                <Text style={typography.caption}>{k.l}</Text>
                <Text style={[typography.bodyBold, { fontSize: 20, marginTop: 2 }]}>{k.v}</Text>
              </View>
            ))}
          </View>

          {data?.subjects && data.subjects.length > 0 ? (
            <>
              <SectionHeader title="Actividad por materia" />
              <View style={{ gap: 12, marginBottom: 18 }}>
                {data.subjects.map((s) => (
                  <View key={s.subject}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={typography.bodyWhite}>{s.subject}</Text>
                      <Text style={{ color: colors.accent, fontWeight: '700' }}>{s.count} consultas</Text>
                    </View>
                    <ProgressBar pct={Math.round((s.count / maxSubjectCount) * 100)} />
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Text style={[typography.caption, { marginBottom: 18 }]}>Sin actividad registrada aún.</Text>
          )}

          <PrimaryButton label="Enviar mensaje" icon="chatbubble-outline" />
          <View style={{ height: 8 }} />
          <SecondaryButton label="Ver historial completo" icon="time-outline" />
        </ScrollView>
      )}
    </View>
  );
}
