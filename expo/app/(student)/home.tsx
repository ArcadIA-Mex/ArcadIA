import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { FlatList, Image, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { AgentBadge } from '@/components/AgentBadge';
import { User, Settings } from 'lucide-react-native';
import { colors, typography } from '@/constants/theme';
import { AGENTS, SEP_CURRICULUM, getSubjectImage, localizeCatalogText, gradeIdByNumber, gradeById, type AgentKey } from '@/constants/catalog';
import { studentPersonaGradeAndSectionLine, gradeBadgeLabel } from '@/constants/spanishText';
import { student } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLevelTheme } from '@/providers/LevelThemeProvider';
import { useLang } from '@/providers/LanguageProvider';
import { translations } from '@/constants/i18n';

export default function StudentHome() {
  const router = useRouter();
  const { user } = useAuth();
  const { isGrade6, isGrade8, isPrepa, theme, grade } = useLevelTheme();
  const { lang, t } = useLang();
  const name = user?.nombre ?? 'estudiante';

  const grado = gradeById(gradeIdByNumber(grade ?? 7));
  const greetings = translations[lang].student.greetings as readonly string[];
  const accent = theme?.accent ?? '#0B9E8A';

  const [promptsLeft, setPromptsLeft] = useState(20);
  const [streak, setStreak] = useState(0);
  const [sessions, setSessions] = useState(0);

  useEffect(() => {
    Promise.all([student.limits(), student.stats()])
      .then(([limits, stats]) => {
        setPromptsLeft(Math.max(0, limits.dailyLimit - limits.promptsUsedToday));
        setStreak(stats.streak);
        setSessions(stats.sessions);
      })
      .catch(() => {});
  }, []);

  const openAgent = (key: AgentKey) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    router.push(`/(student)/agentes/${key}` as never);
  };

  const groupName = user?.groupName;
  const schoolName = user?.schoolName;
  if (isGrade6) return <Grade1Home name={name} greeting={greetings[new Date().getDate() % greetings.length]} promptsLeft={promptsLeft} streak={streak} sessions={sessions} grado={grado} accent={accent} personaGrade={grade ?? 6} groupName={groupName} openAgent={openAgent} router={router} t={t} lang={lang} />;
  if (isPrepa) return <PrepaHome name={name} groupName={groupName} promptsLeft={promptsLeft} streak={streak} sessions={sessions} grado={grado} accent={accent} personaGrade={grade ?? 10} openAgent={openAgent} router={router} t={t} lang={lang} />;
  if (isGrade8) return <Grade3Home name={name} groupName={groupName} schoolName={schoolName} promptsLeft={promptsLeft} streak={streak} sessions={sessions} grado={grado} accent={accent} personaGrade={grade ?? 8} openAgent={openAgent} router={router} t={t} lang={lang} />;
  return <Grade2Home name={name} streak={streak} sessions={sessions} promptsLeft={promptsLeft} grado={grado} accent={accent} personaGrade={grade ?? 7} groupName={groupName} openAgent={openAgent} router={router} t={t} lang={lang} />;
}

type TFn = (key: string) => string

// Subject card colors for Grade 1 (Grade 6)
const SUBJECT_COLORS = [
  '#7C3AED', '#0B9E8A', '#DC2626', '#2563EB', '#D97706',
  '#EC4899', '#F97316', '#7C3AED', '#059669',
];

// Richer indigo/blue palette for preparatoria
const HS_SUBJECT_COLORS = [
  '#4F46E5', '#7C3AED', '#0369A1', '#0F766E', '#6D28D9',
  '#1D4ED8', '#0891B2', '#5B21B6', '#065F46',
];

function Grade1Home({ name, greeting, promptsLeft, streak, sessions, grado, accent, personaGrade, groupName, openAgent, router, t, lang }: { name: string; greeting: string; promptsLeft: number; streak: number; sessions: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; personaGrade: number; groupName?: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn; lang: 'es' | 'en' }) {
  const primariaAgentTile = (a: (typeof AGENTS)[number]) => (
    <View key={a.key} style={{ flex: 1, minWidth: 0 }}>
      <TouchableOpacity onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.85}
        style={{
          width: '100%',
          minHeight: 156,
          borderRadius: 20,
          backgroundColor: colors.bgCard,
          borderWidth: 2,
          borderColor: a.color + '66',
          padding: 15,
          justifyContent: 'space-between',
          shadowColor: '#000',
          shadowOpacity: 0.04,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }}>
        <AgentBadge icon={a.icon} color={a.color} backgroundColor={a.badgeBg} size={24} containerSize={44} />
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: colors.textPrimary }} numberOfLines={2}>{localizeCatalogText(a.name, lang)}</Text>
          <Text style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 15 }} numberOfLines={2}>{localizeCatalogText(a.desc, lang)}</Text>
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accentBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4 }}>
            <Text style={{ fontSize: 10, fontWeight: '700', color: colors.accent }}>{t('student.available')}</Text>
          </View>
        </View>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40, flexGrow: 1, width: '100%', alignSelf: 'stretch' }} showsVerticalScrollIndicator={false}>
        {/* Top bar */}
        <View style={{ paddingHorizontal: 20, paddingTop: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: accent + '22', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: accent }}>
              <User size={20} color={accent} strokeWidth={2} />
            </View>
            <View>
              <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
              <Text style={{ fontSize: 11, color: colors.textMuted }}>{studentPersonaGradeAndSectionLine(personaGrade, groupName, t)}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: accent }}>ArcadIA</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FEF3C7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 14 }}>🔥</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>{streak}</Text>
            </View>
          </View>
        </View>

        {/* Welcome card */}
        <View style={{
          marginHorizontal: 20,
          marginTop: 16,
          borderRadius: 24,
          padding: 20,
          backgroundColor: '#F0FDF9',
          borderWidth: 1.5,
          borderColor: accent + '55',
        }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: colors.textPrimary }}>
            {t('student.helloGreeting').replace('{name}', name)}
          </Text>
          <Text style={{ fontSize: 14, color: colors.textSecondary, marginTop: 6 }}>
            {t('student.thisWeek')}: {sessions ?? 0} {t('student.sessions')} · {t('student.streak')}: {streak} {t('student.days')} 🔥⭐🎯
          </Text>
          <Text style={{ fontSize: 13, color: colors.textMuted, marginTop: 4 }}>{greeting}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <View style={{ backgroundColor: accent + '22', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ fontSize: 12, color: accent, fontWeight: '700' }}>🎯 {promptsLeft} {t('student.promptsLabel')}</Text>
            </View>
          </View>
        </View>

        {/* Mis materias */}
        <View style={{ marginTop: 24 }}>
          <Text style={{ paddingHorizontal: 20, fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 }}>
            {t('student.mySubjects')}
          </Text>
          <FlatList
            data={grado.materias}
            keyExtractor={(m) => m.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item, index }) => {
              const bgColor = SUBJECT_COLORS[index % SUBJECT_COLORS.length];
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    router.push(`/(student)/explorar/${encodeURIComponent(item.nombre)}?from=home` as never);
                  }}
                  activeOpacity={0.85}
                  style={{ width: 150, height: 130, borderRadius: 24, backgroundColor: bgColor + '15', padding: 16, justifyContent: 'space-between', borderWidth: 2, borderColor: bgColor + '55' }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: bgColor + '22', borderWidth: 1, borderColor: bgColor + '44', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <Image source={{ uri: getSubjectImage(item.nombre) }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textPrimary, fontWeight: '700' }} numberOfLines={2}>{localizeCatalogText(item.nombre, lang)}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        {/* AI Assistants: 3-column grid; row 2 keeps column widths (Planifica under Explica) */}
        <View style={{ paddingHorizontal: 20, marginTop: 28, width: '100%' }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 }}>{t('student.myAgents')}</Text>
          <View style={{ gap: 12, width: '100%' }}>
            <View style={{ flexDirection: 'row', gap: 12, width: '100%', alignSelf: 'stretch' }}>
              {AGENTS.slice(0, 3).map(primariaAgentTile)}
            </View>
            {/* Same 3 columns as row 1: Planifica under Explica, Busca under ResumIA, empty under Destaca */}
            <View style={{ flexDirection: 'row', gap: 12, width: '100%', alignSelf: 'stretch' }}>
              {primariaAgentTile(AGENTS[3])}
              {primariaAgentTile(AGENTS[4])}
              <View style={{ flex: 1, minWidth: 0 }} />
            </View>
          </View>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function Grade2Home({ name, streak, sessions, promptsLeft, grado, accent, personaGrade, groupName, openAgent, router, t, lang }: { name: string; streak: number; sessions: number; promptsLeft: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; personaGrade: number; groupName?: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn; lang: 'es' | 'en' }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* Top bar */}
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: accent + '22', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: accent }}>
              <User size={18} color={accent} strokeWidth={2} />
            </View>
            <View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
              <Text style={{ fontSize: 10, color: colors.textMuted }}>{studentPersonaGradeAndSectionLine(personaGrade, groupName, t)}</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: accent }}>ArcadIA</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FEF3C7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 13 }}>🔥</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>{streak}</Text>
            </View>
          </View>
        </View>

        {/* Welcome card */}
        <View style={{
          marginHorizontal: 16,
          marginTop: 12,
          borderRadius: 16,
          padding: 18,
          backgroundColor: colors.accentBg,
          borderWidth: 1,
          borderColor: accent + '55',
        }}>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary }}>{t('student.helloGreeting').replace('{name}', name)}</Text>
          <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 5 }}>
            {t('student.thisWeek')}: {sessions} {t('student.sessions')} · {t('student.streak')}: {streak} {t('student.days')} 🔥
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ fontSize: 12, color: accent, fontWeight: '700' }}>🎯 {promptsLeft} {t('student.promptsLabel')}</Text>
            </View>
          </View>
        </View>

        {/* Mis materias */}
        <View style={{ marginTop: 20 }}>
          <Text style={{ paddingHorizontal: 16, fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 }}>
            {t('student.mySubjects')}
          </Text>
          <FlatList
            data={grado.materias}
            keyExtractor={(m) => m.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
            renderItem={({ item, index }) => {
              const bgColor = SUBJECT_COLORS[index % SUBJECT_COLORS.length];
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    router.push(`/(student)/explorar/${encodeURIComponent(item.nombre)}?from=home` as never);
                  }}
                  activeOpacity={0.85}
                  style={{ width: 150, height: 130, borderRadius: 24, backgroundColor: bgColor + '15', padding: 16, justifyContent: 'space-between', borderWidth: 2, borderColor: bgColor + '55' }}
                >
                  <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: bgColor + '22', borderWidth: 1, borderColor: bgColor + '44', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <Image source={{ uri: getSubjectImage(item.nombre) }} style={{ width: 36, height: 36, borderRadius: 18 }} />
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textPrimary, fontWeight: '700' }} numberOfLines={2}>{localizeCatalogText(item.nombre, lang)}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        {/* Agents section */}
        <View style={{ paddingHorizontal: 16, marginTop: 4 }}>
          <Text style={[typography.sectionHead, { fontSize: 16 }]}>{t('student.agents')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.85}
                style={{
                  width: 180,
                  height: 120,
                  borderRadius: 16,
                  backgroundColor: colors.bgCard,
                  borderWidth: 1.5,
                  borderColor: a.color + '66',
                  padding: 14,
                  justifyContent: 'space-between',
                  shadowColor: '#000',
                  shadowOpacity: 0.04,
                  shadowRadius: 6,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 2,
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AgentBadge icon={a.icon} color={a.color} backgroundColor={a.badgeBg} size={16} containerSize={28} />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textPrimary }}>{localizeCatalogText(a.name, lang)}</Text>
                </View>
                <View>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }} numberOfLines={2}>{localizeCatalogText(a.desc, lang)}</Text>
                  <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accentBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 6 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: accent }}>{t('student.available')}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}

function Grade3Home({ name, groupName, schoolName, promptsLeft, streak, sessions, grado, accent, personaGrade, openAgent, router, t, lang }: { name: string; groupName?: string; schoolName?: string; promptsLeft: number; streak: number; sessions: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; personaGrade: number; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn; lang: 'es' | 'en' }) {
  const firstMateria = grado.materias[2];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {/* Top bar */}
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
            <Text style={{ fontSize: 10, color: colors.textMuted }}>
              {[studentPersonaGradeAndSectionLine(personaGrade, groupName, t), schoolName].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: accent }}>ArcadIA</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity style={{ padding: 6 }} onPress={() => router.push('/(student)/perfil/configuracion')}>
              <Settings size={20} color={colors.textMuted} strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Stats bar */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCardElevated, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>💬 {promptsLeft} {t('student.queriesToday')}</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>🔥 {streak} {t('student.days')}</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 {sessions} {t('student.sessions')}</Text>
        </View>

        {/* Active context card */}
        <View style={{ marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: colors.bgCard, borderLeftWidth: 3, borderLeftColor: accent, borderWidth: 1, borderColor: colors.border, shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}>
          <Text style={{ fontSize: 10, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' }}>{t('student.activeContext')}</Text>
          <Text style={{ fontSize: 14, color: colors.textPrimary, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
            {localizeCatalogText(grado.nombre, lang)} · {firstMateria ? localizeCatalogText(firstMateria.nombre, lang) : ''}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
            {t('student.lastSession')}: {t('student.lastSessionWithAgent').replace('{agent}', localizeCatalogText('Explica', lang))}
          </Text>
          <TouchableOpacity onPress={() => router.push('/(student)/explorar')} style={{ marginTop: 8 }}>
            <Text style={{ fontSize: 13, color: accent, fontWeight: '600' }}>{t('student.changeSubject')}</Text>
          </TouchableOpacity>
        </View>

        {/* Assistants grid */}
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Text style={[typography.captionBold, { textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10, color: colors.textMuted }]}>{t('student.assistants')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.8}
                style={{ width: '48.5%', height: 72, padding: 12, borderRadius: 10, backgroundColor: colors.bgCard, borderWidth: 1.5, borderColor: a.color + '66', justifyContent: 'space-between', shadowColor: '#000', shadowOpacity: 0.03, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AgentBadge icon={a.icon} color={a.color} backgroundColor={a.badgeBg} size={14} containerSize={24} />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>{localizeCatalogText(a.name, lang)}</Text>
                </View>
                <Text style={{ fontSize: 10, color: accent, fontWeight: '600' }}>{t('student.available')}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Stats card */}
        <View style={{ marginHorizontal: 16, marginTop: 20, padding: 12, borderRadius: 8, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 {sessions} {t('student.sessions')} · 🏆 {t('student.streak')} {streak} {t('student.days')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Preparatoria home ─────────────────────────────────────────────────────────

function PrepaHome({ name, groupName, promptsLeft, streak, sessions, grado, accent, personaGrade, openAgent, router, t, lang }: {
  name: string; groupName?: string; promptsLeft: number; streak: number; sessions: number;
  grado: typeof SEP_CURRICULUM.grados[0]; accent: string; personaGrade: number;
  openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter>; t: TFn; lang: 'es' | 'en';
}) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>

        {/* Top bar */}
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: accent + '22', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: accent }}>
              <User size={18} color={accent} strokeWidth={2} />
            </View>
            <View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
              <Text style={{ fontSize: 10, color: colors.textMuted }}>{studentPersonaGradeAndSectionLine(personaGrade, groupName, t)}</Text>
            </View>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: accent }}>ArcadIA</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FEF3C7', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
            <Text style={{ fontSize: 13 }}>🔥</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#D97706' }}>{streak}</Text>
          </View>
        </View>

        {/* Welcome card — purple/indigo theme */}
        <View style={{
          marginHorizontal: 16, marginTop: 12, borderRadius: 14,
          padding: 18, backgroundColor: '#F5F3FF',
          borderWidth: 1, borderColor: accent + '55',
        }}>
          <View style={{ alignSelf: 'flex-start', backgroundColor: accent + '20', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 10 }}>
            <Text style={{ fontSize: 9, fontWeight: '800', color: accent, letterSpacing: 1.5 }}>PREPARATORIA</Text>
          </View>
          <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary }}>
            {t('student.helloGreeting').replace('{name}', name)}
          </Text>
          <Text style={{ fontSize: 13, color: colors.textSecondary, marginTop: 5 }}>
            {t('student.thisWeek')}: {sessions} {t('student.sessions')} · {t('student.streak')}: {streak} {t('student.days')} 🔥
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: accent + '30' }}>
              <Text style={{ fontSize: 12, color: accent, fontWeight: '700' }}>🎯 {promptsLeft} {t('student.promptsLabel')}</Text>
            </View>
          </View>
        </View>

        {/* Mis materias */}
        <View style={{ marginTop: 20 }}>
          <Text style={{ paddingHorizontal: 16, fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 }}>
            {t('student.mySubjects')}
          </Text>
          <FlatList
            data={grado.materias}
            keyExtractor={(m) => m.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }}
            renderItem={({ item, index }) => {
              const bgColor = HS_SUBJECT_COLORS[index % HS_SUBJECT_COLORS.length];
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    router.push(`/(student)/explorar/${encodeURIComponent(item.nombre)}?from=home` as never);
                  }}
                  activeOpacity={0.85}
                  style={{ width: 150, height: 130, borderRadius: 12, backgroundColor: bgColor + '12', padding: 16, justifyContent: 'space-between', borderWidth: 1.5, borderColor: bgColor + '40' }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: bgColor + '20', borderWidth: 1, borderColor: bgColor + '44', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                    <Image source={{ uri: getSubjectImage(item.nombre) }} style={{ width: 32, height: 32, borderRadius: 6 }} />
                  </View>
                  <Text style={{ fontSize: 13, color: colors.textPrimary, fontWeight: '700' }} numberOfLines={2}>{localizeCatalogText(item.nombre, lang)}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        {/* Asistentes IA */}
        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 12 }}>{t('student.myAgents')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 8 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity key={a.key} onPress={() => openAgent(a.key as AgentKey)} activeOpacity={0.85}
                style={{
                  width: 160, height: 108, borderRadius: 10,
                  backgroundColor: colors.bgCard,
                  borderWidth: 1.5, borderColor: a.color + '66',
                  padding: 12, justifyContent: 'space-between',
                }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                  <AgentBadge icon={a.icon} color={a.color} backgroundColor={a.badgeBg} size={14} containerSize={26} />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>{localizeCatalogText(a.name, lang)}</Text>
                </View>
                <View>
                  <Text style={{ fontSize: 11, color: colors.textSecondary }} numberOfLines={2}>{localizeCatalogText(a.desc, lang)}</Text>
                  <View style={{ alignSelf: 'flex-start', backgroundColor: accent + '15', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 5 }}>
                    <Text style={{ fontSize: 10, fontWeight: '700', color: accent }}>{t('student.available')}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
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

