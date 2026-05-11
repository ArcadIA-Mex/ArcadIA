import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { colors, typography } from '@/constants/theme';
import { AGENTS, SEP_CURRICULUM, type AgentKey } from '@/constants/catalog';
import { student } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLevelTheme } from '@/providers/LevelThemeProvider';
import { useLang } from '@/providers/LanguageProvider';
import { translations } from '@/constants/i18n';
import { LangToggle } from '@/components/LangToggle';
import { ArcadIcon } from '@/components/ArcadIcon';
import { XpBar, StreakPill, DailyChallengeCard } from '@/components/Gamification';
import { AGENT_MASCOT, brand } from '@/constants/brand';

const SUBJECT_ICON: Record<string, { icon: 'globe' | 'books-stack' | 'chat-bubble' | 'students-pair' | 'target' | 'sparkle'; color: string }> = {
  'Ética, Naturaleza y Sociedades': { icon: 'globe', color: brand.veloci },
  'Saberes y Pensamiento Científico': { icon: 'sparkle', color: brand.examia },
  'Lenguajes': { icon: 'books-stack', color: brand.estela },
  'Múltiples Lenguajes': { icon: 'books-stack', color: '#EC4899' },
  'De lo Humano y lo Comunitario': { icon: 'students-pair', color: brand.cronos },
  'Nuestro Libro de Proyectos': { icon: 'target', color: brand.lumi },
  'Projects and Readings': { icon: 'chat-bubble', color: '#EC4899' },
  'Historia del Pueblo Mexicano': { icon: 'globe', color: brand.estela },
};

export default function StudentHome() {
  const router = useRouter();
  const { user } = useAuth();
  const { isGrade6, isGrade8, theme, grade } = useLevelTheme();
  const { lang, t } = useLang();
  const name = user?.nombre ?? 'estudiante';

  const gradeIndex = Math.max(0, (grade ?? 7) - 1);
  const grado = SEP_CURRICULUM.grados[gradeIndex] ?? SEP_CURRICULUM.grados[1];
  const greetings = translations[lang].student.greetings as readonly string[];
  const accent = theme?.accent ?? '#7B5EA7';

  const [promptsLeft, setPromptsLeft] = useState(20);
  const [promptsUsed, setPromptsUsed] = useState(0);
  const [streak, setStreak] = useState(0);
  const [sessions, setSessions] = useState(0);

  useEffect(() => {
    Promise.all([student.limits(), student.stats()])
      .then(([limits, stats]) => {
        setPromptsLeft(Math.max(0, limits.dailyLimit - limits.promptsUsedToday));
        setPromptsUsed(limits.promptsUsedToday ?? 0);
        setStreak(stats.streak);
        setSessions(stats.sessions);
      })
      .catch(() => {});
  }, []);

  const openAgent = (key: AgentKey) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    router.push(`/(student)/agentes/${key}` as never);
  };

  if (isGrade6) return <Grade1Home name={name} greeting={greetings[new Date().getDate() % greetings.length]} promptsLeft={promptsLeft} promptsUsed={promptsUsed} streak={streak} grado={grado} accent={accent} openAgent={openAgent} router={router} t={t} />;
  if (isGrade8) return <Grade3Home name={name} user={user} promptsLeft={promptsLeft} promptsUsed={promptsUsed} streak={streak} sessions={sessions} grado={grado} accent={accent} openAgent={openAgent} router={router} t={t} />;
  return <Grade2Home name={name} streak={streak} sessions={sessions} promptsLeft={promptsLeft} promptsUsed={promptsUsed} grado={grado} accent={accent} openAgent={openAgent} router={router} t={t} />;
}

type TFn = (key: string) => string

function Grade1Home({ name, greeting, promptsLeft, promptsUsed, streak, grado, accent, openAgent, router, t }: { name: string; greeting: string; promptsLeft: number; promptsUsed: number; streak: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 8 }}>
            <LangToggle />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ArcadIcon name="wave-hand" size={36} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 26, fontWeight: '800', color: '#FFFFFF', lineHeight: 32 }}>
                  ¡Hola, {name}!
                </Text>
                <Text style={{ fontSize: 16, color: colors.textSecondary, marginTop: 2 }}>{greeting}</Text>
              </View>
            </View>
            <View style={{ gap: 6, alignItems: 'flex-end' }}>
              <StreakPill days={streak} />
            </View>
          </View>
          <View style={{ marginTop: 16 }}>
            <XpBar promptsUsed={promptsUsed} />
          </View>
          <View style={{ marginTop: 16 }}>
            <DailyChallengeCard onAccept={() => router.push('/(student)/search' as never)} />
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <Text style={{ paddingHorizontal: 20, fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12 }}>
            {t('student.mySubjects')}
          </Text>
          <FlatList
            data={grado.materias}
            keyExtractor={(m) => m.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item }) => {
              const meta = SUBJECT_ICON[item.nombre] ?? { icon: 'sparkle' as const, color: brand.mint };
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    router.push(`/(student)/explorar/${item.nombre}` as never);
                  }}
                  activeOpacity={0.85}
                  style={{ width: 152, height: 180, borderRadius: 24, backgroundColor: colors.bgCardElevated, padding: 14, justifyContent: 'space-between', borderWidth: 1, borderColor: meta.color + '55' }}
                >
                  <View style={{ alignSelf: 'center', backgroundColor: meta.color + '15', borderRadius: 16, padding: 8 }}>
                    <ArcadIcon name={meta.icon} size={84} />
                  </View>
                  <View>
                    <Text style={{ fontSize: 14, color: '#FFF', fontWeight: '700' }} numberOfLines={2}>{item.nombre}</Text>
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }}>SEP · {item.unidades.length} unidades</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: 28 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12 }}>{t('student.myAgents')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {AGENTS.map((a) => {
              const mascot = AGENT_MASCOT[a.key] ?? 'lumi';
              return (
                <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.85}
                  style={{ width: '48%', height: 150, borderRadius: 24, backgroundColor: colors.bgCardElevated, borderWidth: 2, borderColor: a.color + '44', padding: 14, justifyContent: 'space-between' }}>
                  <ArcadIcon name={mascot} size={64} />
                  <View>
                    <Text style={{ fontSize: 18, fontWeight: '800', color: a.color }}>{a.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }} numberOfLines={2}>{a.desc}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
          <Pressable onPress={() => router.push('/(student)/search' as never)}
            style={{ height: 60, borderRadius: 30, backgroundColor: colors.bgCardElevated, borderWidth: 2, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 }}>
            <ArcadIcon name="veloci" size={36} />
            <Text style={{ fontSize: 16, color: colors.textMuted, flex: 1 }}>{t('student.searchPlaceholder')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Grade2Home({ name, streak, sessions, promptsLeft, promptsUsed, grado, accent, openAgent, router, t }: { name: string; streak: number; sessions: number; promptsLeft: number; promptsUsed: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
          <TouchableOpacity style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bgCardElevated, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
            <Ionicons name="person-outline" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.accent }}>ArcadIA</Text>
          <LangToggle />
          <TouchableOpacity style={{ position: 'relative' }} onPress={() => router.push('/(student)/perfil/configuracion')}>
            <Ionicons name="notifications-outline" size={22} color={colors.textSecondary} />
            <View style={{ position: 'absolute', top: -2, right: -2, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }} />
          </TouchableOpacity>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 12, borderRadius: 16, padding: 16, backgroundColor: accent + '22', borderWidth: 1, borderColor: accent + '55', flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <ArcadIcon name="wave-hand" size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#FFF' }}>Hola, {name}</Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 2 }}>
              {t('student.thisWeek')}: {sessions} {t('student.sessions')} · {streak} {t('student.days')}
            </Text>
          </View>
          <StreakPill days={streak} />
        </View>
        <View style={{ marginHorizontal: 16, marginTop: 14 }}>
          <XpBar promptsUsed={promptsUsed} />
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 16, gap: 8 }}>
          {grado.materias.map((m) => (
            <TouchableOpacity key={m.id} onPress={() => router.push(`/(student)/explorar/${m.nombre}` as never)}
              style={{ height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: accent + '88', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
              <Text style={{ fontSize: 14 }}>{m.emoji}</Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, fontWeight: '600' }}>{m.nombre}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, marginTop: 4 }}>
          <Text style={[typography.sectionHead, { fontSize: 16 }]}>{t('student.agents')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            {AGENTS.map((a) => {
              const mascot = AGENT_MASCOT[a.key] ?? 'lumi';
              return (
                <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.85}
                  style={{ width: 200, height: 120, borderRadius: 16, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: a.color + '55', padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <ArcadIcon name={mascot} size={56} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: a.color }}>{a.name}</Text>
                    <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }} numberOfLines={2}>{a.desc}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function Grade3Home({ name, user, promptsLeft, promptsUsed, streak, sessions, grado, accent, openAgent, router, t }: { name: string; user: ReturnType<typeof useAuth>['user']; promptsLeft: number; promptsUsed: number; streak: number; sessions: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn }) {
  const firstMateria = grado.materias[2];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
            <Text style={{ fontSize: 11, color: colors.textMuted }}>{user?.schoolName ?? ''} · {grado.nombre}</Text>
          </View>
          <LangToggle />
          <TouchableOpacity style={{ padding: 6 }}>
            <Ionicons name="notifications-outline" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity style={{ padding: 6 }} onPress={() => router.push('/(student)/perfil/configuracion')}>
            <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCard, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>💬 {promptsLeft} {t('student.queriesToday')}</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>🔥 {streak} {t('student.days')}</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 {sessions} {t('student.sessions')}</Text>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: colors.bgCard, borderLeftWidth: 3, borderLeftColor: accent, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 11, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' }}>{t('student.activeContext')}</Text>
          <Text style={{ fontSize: 14, color: colors.textPrimary, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
            {grado.nombre} · {firstMateria?.nombre}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
            {t('student.lastSession')}: hace 3 horas · con Explica
          </Text>
          <TouchableOpacity onPress={() => router.push('/(student)/explorar')} style={{ marginTop: 8 }}>
            <Text style={{ fontSize: 13, color: accent, fontWeight: '600' }}>{t('student.changeSubject')}</Text>
          </TouchableOpacity>
        </View>

        <Pressable onPress={() => router.push('/(student)/search' as never)}
          style={{ marginHorizontal: 16, marginTop: 14, height: 40, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <Text style={{ fontSize: 13, color: colors.textMuted, flex: 1 }}>{t('student.searchSEP2')}</Text>
        </Pressable>

        <View style={{ marginHorizontal: 16, marginTop: 16 }}>
          <XpBar promptsUsed={promptsUsed} />
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Text style={[typography.captionBold, { textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10, color: colors.textMuted }]}>{t('student.assistants')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AGENTS.map((a) => {
              const mascot = AGENT_MASCOT[a.key] ?? 'lumi';
              return (
                <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.8}
                  style={{ width: '48.5%', height: 84, padding: 10, borderRadius: 10, backgroundColor: a.color + '10', borderWidth: 1, borderColor: a.color + '33', flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <ArcadIcon name={mascot} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>{a.name}</Text>
                    <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 2 }} numberOfLines={1}>{a.desc}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 20, padding: 12, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 {sessions} {t('student.sessions')} · 🏆 {t('student.streak')} {streak} {t('student.days')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function BubblePill({ color, textColor, label }: { color: string; textColor: string; label: string }) {
  return (
    <View style={{ paddingHorizontal: 12, height: 28, borderRadius: 14, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: textColor, fontSize: 12, fontWeight: '800' }}>{label}</Text>
    </View>
  );
}
