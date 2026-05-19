import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LogOut } from 'lucide-react-native';
import { TopBar } from '@/components/TopBar';
import { ProgressBar } from '@/components/ui';
import { localizeCatalogText } from '@/constants/catalog';
import { studentPersonaGradeAndSectionLine } from '@/constants/spanishText';
import { colors, typography } from '@/constants/theme';
import { student, type StudentStats } from '@/lib/api';
import { WeeklyScheduleCalendar } from '@/components/WeeklyScheduleCalendar';
import type { ScheduleClassRow } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

const BADGES = ['🔥', '📚', '🧠', '🎯', '⭐'];
const AVATAR_COLORS = ['#7C3AED', '#0B9E8A', '#1E40AF', '#DC2626', '#D97706'];

export default function Perfil() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { lang, t } = useLang();
  const [stats, setStats] = useState<StudentStats | null>(null);
  const [schedule, setSchedule] = useState<ScheduleClassRow[]>([]);
  const [loadingSchedule, setLoadingSchedule] = useState(true);

  useEffect(() => {
    student.stats().then(setStats).catch(() => {});
    student.schedule()
      .then(setSchedule)
      .catch(() => setSchedule([]))
      .finally(() => setLoadingSchedule(false));
  }, []);

  const streak = stats?.streak ?? 0;
  const sessions = stats?.sessions ?? 0;
  const totalPrompts = stats?.totalPrompts ?? 0;

  const STATS = [
    { label: t('student.streakDaysTitle'), value: `🔥 ${streak}`, color: '#F59E0B' },
    { label: t('student.sessionsTitle'), value: `📊 ${sessions}`, color: '#0B9E8A' },
    { label: t('student.queriesTitle'), value: `💬 ${totalPrompts}`, color: '#3B82F6' },
  ];

  const maxSubjectCount = Math.max(...(stats?.subjects.map((s) => s.count) ?? [1]), 1);
  const SUBJECTS = stats?.subjects.map((s) => ({
    name: localizeCatalogText(s.subject, lang),
    pct: Math.round((s.count / maxSubjectCount) * 100),
  })) ?? [];

  const nombre = user?.nombre ?? '';
  const apellido = user?.apellido ?? '';
  const initials = [nombre[0], apellido[0]].filter(Boolean).join('').toUpperCase() || 'U';
  const fullName = user ? `${nombre} ${apellido}`.trim() : 'Usuario';

  // Pick avatar color based on name
  const avatarColor = AVATAR_COLORS[fullName.length % AVATAR_COLORS.length];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('tabs.profile')} rightIcon="settings" rightAction={() => router.push('/(student)/perfil/configuracion')} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {/* Avatar section — full-width header banner */}
        <View style={{ alignItems: 'center', paddingVertical: 28, backgroundColor: colors.bgCardElevated, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ position: 'relative' }}>
            <View style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              backgroundColor: avatarColor,
              alignItems: 'center',
              justifyContent: 'center',
              shadowColor: avatarColor,
              shadowOpacity: 0.3,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 6,
            }}>
              <Text style={{ color: '#FFFFFF', fontSize: 36, fontWeight: '900' }}>{initials}</Text>
            </View>
            {/* Star badge */}
            <View style={{
              position: 'absolute',
              bottom: 0,
              right: 0,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: '#F59E0B',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: '#FFFFFF',
            }}>
              <Text style={{ fontSize: 14 }}>⭐</Text>
            </View>
          </View>
          <Text style={[typography.agentName, { marginTop: 14, fontSize: 22 }]}>{fullName}</Text>
          <Text style={[typography.caption, { marginTop: 6, fontSize: 13 }]}>
            {studentPersonaGradeAndSectionLine(user?.grade, user?.groupName, t)} · {user?.schoolName ?? 'Colegio'}
          </Text>
        </View>

        {/* Content column — centered with max width on wide screens (web). */}
        <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>

        {/* Stats cards */}
        <View style={{ flexDirection: 'row', paddingHorizontal: 16, gap: 10, marginTop: 16 }}>
          {STATS.map((s) => (
            <View key={s.label} style={{
              flex: 1,
              backgroundColor: colors.bgCard,
              padding: 12,
              borderRadius: 14,
              alignItems: 'center',
              borderWidth: 1,
              borderColor: colors.border,
              shadowColor: '#000',
              shadowOpacity: 0.03,
              shadowRadius: 6,
              shadowOffset: { width: 0, height: 2 },
              elevation: 1,
            }}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: s.color }}>{s.value}</Text>
              <Text style={[typography.caption, { marginTop: 4, textAlign: 'center', fontSize: 11 }]}>{s.label}</Text>
            </View>
          ))}
        </View>

        {/* Mis materias */}
        {SUBJECTS.length > 0 && (
          <View style={{ padding: 16 }}>
            <Text style={[typography.sectionHead]}>{t('student.mySubjects')}</Text>
            <View style={{ gap: 14, marginTop: 4, backgroundColor: colors.bgCard, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border }}>
              {SUBJECTS.map((s) => (
                <View key={s.name}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                    <Text style={[typography.bodyBold, { fontSize: 14, flex: 1, marginRight: 8 }]} numberOfLines={2}>{s.name}</Text>
                    <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{s.pct}%</Text>
                  </View>
                  <ProgressBar pct={s.pct} color={colors.accent} height={7} />
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Weekly schedule — subjects for this student's grade + section */}
        <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
          <Text style={[typography.sectionHead, { marginBottom: 10 }]}>Horario semanal</Text>
          {loadingSchedule ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <WeeklyScheduleCalendar
              classes={schedule}
              lt={t}
              forStudent
              emptyHint="Tu horario aparecerá cuando el administrador asigne días y horas a las clases de tu sección."
            />
          )}
        </View>

        {/* Logros / Achievements */}
        <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
          <Text style={[typography.sectionHead]}>{t('student.achievements')}</Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {BADGES.map((b, i) => (
              <View key={i} style={{
                width: 58,
                height: 58,
                borderRadius: 29,
                backgroundColor: colors.bgCardElevated,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: colors.border,
                shadowColor: '#000',
                shadowOpacity: 0.04,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 2 },
                elevation: 1,
              }}>
                <Text style={{ fontSize: 26 }}>{b}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Logout — compact pill, centered */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 20, alignItems: 'center' }}>
          <TouchableOpacity
            onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 10,
              paddingHorizontal: 20,
              borderRadius: 999,
              borderWidth: 1.5,
              backgroundColor: '#FEF2F2',
              borderColor: colors.danger,
            }}
          >
            <LogOut size={18} color={colors.danger} strokeWidth={2} />
            <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 13 }}>{t('student.logout')}</Text>
          </TouchableOpacity>
        </View>

        </View>{/* end content column */}
      </ScrollView>
    </View>
  );
}
