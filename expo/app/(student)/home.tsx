import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { colors, typography } from '@/constants/theme';
import { AGENTS, SEP_CURRICULUM, type AgentKey } from '@/constants/catalog';
import { useAuth } from '@/providers/AuthProvider';
import { useLevelTheme } from '@/providers/LevelThemeProvider';

const GREETINGS = [
  '¿Qué quieres aprender hoy?',
  '¡Vamos a explorar!',
  'Estoy listo para ayudarte',
  '¿Listo para una aventura?',
  '¡Hoy será un gran día!',
];

export default function StudentHome() {
  const router = useRouter();
  const { user } = useAuth();
  const { isGrade1, isGrade2, isGrade3, theme, grade } = useLevelTheme();
  const name = user?.name?.split(' ')[0] ?? 'estudiante';

  const grado = SEP_CURRICULUM.grados[grade - 1];
  const promptsLeft = Math.max(0, (user?.promptsLimit ?? 20) - (user?.promptsUsedToday ?? 0));

  const openAgent = (key: AgentKey) => {
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    router.push(`/(student)/agentes/${key === 'resumia' ? 'resumia' : key === 'analiza' ? 'analiza' : key}` as never);
  };

  if (isGrade1) return <Grade1Home name={name} greeting={GREETINGS[new Date().getDate() % GREETINGS.length]} promptsLeft={promptsLeft} streak={user?.streakDays ?? 0} grado={grado} accent={theme.palette.accent} openAgent={openAgent} router={router} />;
  if (isGrade3) return <Grade3Home name={name} user={user} grado={grado} accent={theme.palette.accent} openAgent={openAgent} router={router} />;
  return <Grade2Home name={name} streak={user?.streakDays ?? 0} sessions={23} promptsLeft={promptsLeft} grado={grado} accent={theme.palette.accent} openAgent={openAgent} router={router} />;
}

function Grade1Home({ name, greeting, promptsLeft, streak, grado, accent, openAgent, router }: { name: string; greeting: string; promptsLeft: number; streak: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter> }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 28, fontWeight: '800', color: '#FFFFFF', lineHeight: 34 }}>
                ¡Hola, {name}! 👋
              </Text>
              <Text style={{ fontSize: 18, color: colors.textSecondary, marginTop: 4 }}>{greeting}</Text>
            </View>
            <View style={{ gap: 6, alignItems: 'flex-end' }}>
              <BubblePill color={colors.gold} textColor="#1A1410" label={`🔥 ${streak} días`} />
              <BubblePill color={accent} textColor="#fff" label={`🎯 ${promptsLeft}`} />
            </View>
          </View>
        </View>

        <View style={{ marginTop: 24 }}>
          <Text style={{ paddingHorizontal: 20, fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12 }}>
            Mis materias
          </Text>
          <FlatList
            data={grado.materias}
            keyExtractor={(m) => m.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
            renderItem={({ item, index }) => {
              const gradients = ['#1a2f4a', '#2d1b4a', '#0f2d1a', '#2a1a0f', '#1a0f2d', '#0f1a2d', '#2d2a0f', '#0f2d2a'];
              return (
                <TouchableOpacity
                  onPress={() => {
                    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
                    router.push(`/(student)/explorar/${item.nombre}` as never);
                  }}
                  activeOpacity={0.85}
                  style={{
                    width: 160,
                    height: 120,
                    borderRadius: 24,
                    backgroundColor: gradients[index % gradients.length],
                    padding: 16,
                    justifyContent: 'space-between',
                    borderWidth: 2,
                    borderColor: colors.border,
                  }}
                >
                  <Text style={{ fontSize: 44 }}>{item.emoji}</Text>
                  <Text style={{ fontSize: 14, color: '#FFF', fontWeight: '700' }} numberOfLines={2}>{item.nombre}</Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: 28 }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#FFF', marginBottom: 12 }}>Mis asistentes IA</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity
                key={a.key}
                onPress={() => openAgent(a.key as AgentKey)}
                activeOpacity={0.85}
                style={{
                  width: '48%',
                  height: 140,
                  borderRadius: 24,
                  backgroundColor: colors.bgCardElevated,
                  borderWidth: 2,
                  borderColor: a.color + '44',
                  padding: 16,
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ fontSize: 36 }}>{a.emoji}</Text>
                <View>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: a.color }}>{a.name}</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }} numberOfLines={2}>{a.desc}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
          <Pressable
            onPress={() => router.push('/(student)/search' as never)}
            style={{
              height: 60,
              borderRadius: 30,
              backgroundColor: colors.bgCardElevated,
              borderWidth: 2,
              borderColor: colors.border,
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 20,
              gap: 12,
            }}
          >
            <Text style={{ fontSize: 22 }}>🔍</Text>
            <Text style={{ fontSize: 16, color: colors.textMuted, flex: 1 }}>Pregunta lo que quieras... ✨</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Grade2Home({ name, streak, sessions, promptsLeft, grado, accent, openAgent, router }: { name: string; streak: number; sessions: number; promptsLeft: number; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter> }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 56 }}>
          <TouchableOpacity style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bgCardElevated, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}>
            <Ionicons name="person-outline" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={{ fontSize: 17, fontWeight: '800', color: colors.accent }}>ArcadIA</Text>
          <TouchableOpacity style={{ position: 'relative' }} onPress={() => router.push('/(student)/perfil/configuracion')}>
            <Ionicons name="notifications-outline" size={22} color={colors.textSecondary} />
            <View style={{ position: 'absolute', top: -2, right: -2, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger }} />
          </TouchableOpacity>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 12, borderRadius: 16, padding: 18, backgroundColor: accent + '22', borderWidth: 1, borderColor: accent + '55' }}>
          <Text style={{ fontSize: 20, fontWeight: '800', color: '#FFF' }}>Hola, {name}</Text>
          <Text style={{ fontSize: 14, color: colors.textSecondary, marginTop: 4 }}>
            Esta semana: {sessions} sesiones · Racha: {streak} días 🔥
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 16, gap: 8 }}>
          {grado.materias.map((m) => (
            <TouchableOpacity
              key={m.id}
              onPress={() => router.push(`/(student)/explorar/${m.nombre}` as never)}
              style={{ height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: accent + '88', backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}
            >
              <Text style={{ fontSize: 14 }}>{m.emoji}</Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, fontWeight: '600' }}>{m.nombre}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={{ paddingHorizontal: 16, marginTop: 4 }}>
          <Text style={[typography.sectionHead, { fontSize: 16 }]}>Asistentes IA</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 8 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity
                key={a.key}
                onPress={() => openAgent(a.key as AgentKey)}
                activeOpacity={0.85}
                style={{ width: 180, height: 110, borderRadius: 16, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: a.color + '55', padding: 14, justifyContent: 'space-between' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={a.icon as keyof typeof Ionicons.glyphMap} size={22} color={a.color} />
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.textPrimary }}>{a.name}</Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.textSecondary }} numberOfLines={2}>{a.desc}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
          <Text style={[typography.caption, { marginBottom: 8 }]}>💬 {promptsLeft} consultas disponibles hoy</Text>
          <Pressable
            onPress={() => router.push('/(student)/search' as never)}
            style={{ height: 48, borderRadius: 12, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}
          >
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <Text style={{ fontSize: 14, color: colors.textMuted, flex: 1 }}>Busca cualquier tema del programa SEP...</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {['Fotosíntesis', 'Ecuaciones', 'Revolución Mexicana'].map((q) => (
              <View key={q} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>{q}</Text>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Grade3Home({ name, user, grado, accent, openAgent, router }: { name: string; user: ReturnType<typeof useAuth>['user']; grado: typeof SEP_CURRICULUM.grados[0]; accent: string; openAgent: (k: AgentKey) => void; router: ReturnType<typeof useRouter> }) {
  const promptsLeft = Math.max(0, (user?.promptsLimit ?? 20) - (user?.promptsUsedToday ?? 0));
  const firstMateria = grado.materias[2];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 48 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: colors.textPrimary }}>{name}</Text>
            <Text style={{ fontSize: 11, color: colors.textMuted }}>{user?.schoolName ?? ''} · {grado.nombre}</Text>
          </View>
          <TouchableOpacity style={{ padding: 6 }}>
            <Ionicons name="notifications-outline" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity style={{ padding: 6 }} onPress={() => router.push('/(student)/perfil/configuracion')}>
            <Ionicons name="settings-outline" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCard, flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>💬 {promptsLeft} consultas hoy</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>🔥 {user?.streakDays ?? 0} días</Text>
          <Text style={{ fontSize: 12, color: colors.textMuted }}>·</Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 23 sesiones</Text>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 14, padding: 14, borderRadius: 10, backgroundColor: colors.bgCard, borderLeftWidth: 3, borderLeftColor: accent, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 11, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' }}>Contexto activo</Text>
          <Text style={{ fontSize: 14, color: colors.textPrimary, fontWeight: '600', marginTop: 4 }} numberOfLines={2}>
            {grado.nombre} · {firstMateria?.nombre}
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 2 }}>
            Última sesión: hace 3 horas · con Explica
          </Text>
          <TouchableOpacity onPress={() => router.push('/(student)/explorar')} style={{ marginTop: 8 }}>
            <Text style={{ fontSize: 13, color: accent, fontWeight: '600' }}>Cambiar materia</Text>
          </TouchableOpacity>
        </View>

        <Pressable
          onPress={() => router.push('/(student)/search' as never)}
          style={{ marginHorizontal: 16, marginTop: 14, height: 40, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 }}
        >
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <Text style={{ fontSize: 13, color: colors.textMuted, flex: 1 }}>Buscar en el programa SEP...</Text>
        </Pressable>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Text style={[typography.captionBold, { textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10, color: colors.textMuted }]}>Asistentes</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {AGENTS.map((a) => (
              <TouchableOpacity
                key={a.key}
                onPress={() => openAgent(a.key as AgentKey)}
                activeOpacity={0.8}
                style={{ width: '48.5%', height: 72, padding: 12, borderRadius: 10, backgroundColor: a.color + '10', borderWidth: 1, borderColor: a.color + '33', justifyContent: 'space-between' }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name={a.icon as keyof typeof Ionicons.glyphMap} size={18} color={a.color} />
                  <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>{a.name}</Text>
                </View>
                <Text style={{ fontSize: 11, color: colors.textMuted }}>Última: hoy</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ marginHorizontal: 16, marginTop: 20, padding: 12, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 12, color: colors.textSecondary }}>📊 23 consultas · 📚 3 materias · 🏆 Racha 12 días</Text>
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
