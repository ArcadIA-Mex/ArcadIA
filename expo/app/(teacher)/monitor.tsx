import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { Chip, SectionHeader } from '@/components/ui';
import { AGENTS } from '@/constants/catalog';

interface LiveItem {
  id: string;
  student: string;
  agent: string;
  agentColor: string;
  subject: string;
  unit: string;
  prompt: string;
  minutesAgo: number;
  status: 'completed' | 'abandoned' | 'limit';
  flagged?: boolean;
}

const MOCK_FEED: LiveItem[] = [
  { id: '1', student: 'Juan M.', agent: 'Explica', agentColor: '#F59E0B', subject: 'Biología', unit: 'La célula', prompt: 'Explica la célula en palabras simples', minutesAgo: 2, status: 'completed' },
  { id: '2', student: 'Ana L.', agent: 'Búsqueda Rápida', agentColor: '#00D1B2', subject: 'Historia', unit: 'Revolución Mexicana', prompt: '¿Qué fue la Revolución Mexicana?', minutesAgo: 5, status: 'completed' },
  { id: '3', student: 'Carlos R.', agent: 'ResumIA', agentColor: '#4ECDC4', subject: 'Ciencias', unit: 'Ecosistemas', prompt: 'Resume los ecosistemas de México', minutesAgo: 8, status: 'completed' },
  { id: '4', student: 'María G.', agent: 'Evalúa', agentColor: '#EF4444', subject: 'Matemáticas', unit: 'Ecuaciones lineales', prompt: 'Hazme 5 preguntas de práctica', minutesAgo: 12, status: 'completed' },
  { id: '5', student: 'Pedro V.', agent: 'Destaca', agentColor: '#FFD700', subject: 'Historia', unit: 'Independencia', prompt: '¿Qué es lo más importante para el examen?', minutesAgo: 18, status: 'abandoned' },
  { id: '6', student: 'Sofía D.', agent: 'Explica', agentColor: '#F59E0B', subject: 'Química', unit: 'Tabla periódica', prompt: 'Explica los elementos en términos simples', minutesAgo: 24, status: 'completed', flagged: true },
  { id: '7', student: 'Luis P.', agent: 'Planifica', agentColor: '#10B981', subject: 'Lenguajes', unit: 'Argumentación', prompt: 'Plan para mi examen del viernes', minutesAgo: 35, status: 'limit' },
];

type TabKey = 'live' | 'searches' | 'evalua';

export default function MonitorScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('live');
  const [search, setSearch] = useState<string>('');
  const [agentFilter, setAgentFilter] = useState<string>('todos');

  const filtered = useMemo(() => {
    return MOCK_FEED.filter((it) => {
      if (agentFilter !== 'todos' && it.agent.toLowerCase() !== agentFilter.toLowerCase()) return false;
      if (search.trim() && !it.prompt.toLowerCase().includes(search.toLowerCase()) && !it.student.toLowerCase().includes(search.toLowerCase())) return false;
      if (tab === 'searches' && it.agent !== 'Búsqueda Rápida') return false;
      return true;
    });
  }, [search, agentFilter, tab]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
        <Text style={typography.screenTitle}>Monitor</Text>
        <Text style={typography.caption}>Lo que tus alumnos preguntan en tiempo real</Text>
      </View>

      <View style={{ flexDirection: 'row', paddingHorizontal: 16, marginTop: 14, gap: 8 }}>
        <TabBtn label="En vivo" active={tab === 'live'} onPress={() => setTab('live')} count={MOCK_FEED.length} />
        <TabBtn label="Búsquedas" active={tab === 'searches'} onPress={() => setTab('searches')} count={MOCK_FEED.filter((m) => m.agent === 'Búsqueda Rápida').length} />
        <TabBtn label="Evalúa" active={tab === 'evalua'} onPress={() => setTab('evalua')} count={3} />
      </View>

      {tab !== 'evalua' ? (
        <>
          <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 10, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12 }}>
              <Ionicons name="search" size={16} color={colors.textMuted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Buscar prompt o alumno..."
                placeholderTextColor={colors.textMuted}
                style={{ flex: 1, color: colors.textPrimary, fontSize: 14 }}
                testID="monitor-search"
              />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
            <Chip label="Todos" active={agentFilter === 'todos'} onPress={() => setAgentFilter('todos')} />
            {AGENTS.map((a) => (
              <Chip key={a.key} label={a.name} active={agentFilter.toLowerCase() === a.name.toLowerCase()} onPress={() => setAgentFilter(a.name)} />
            ))}
            <Chip label="Búsqueda Rápida" active={agentFilter === 'Búsqueda Rápida'} onPress={() => setAgentFilter('Búsqueda Rápida')} />
          </ScrollView>

          <View style={{ paddingHorizontal: 16, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success }} />
            <Text style={[typography.captionBold, { color: colors.success }]}>EN VIVO</Text>
            <Text style={typography.caption}>· {filtered.length} eventos · 23 alumnos activos</Text>
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(it) => it.id}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
            renderItem={({ item }) => (
              <FeedRow
                item={item}
                onView={() => router.push(`/(teacher)/clases/sesion/${item.id}` as never)}
              />
            )}
            ListEmptyComponent={
              <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                <Ionicons name="search-outline" size={32} color={colors.textMuted} />
                <Text style={[typography.body, { marginTop: 8 }]}>Sin resultados</Text>
              </View>
            }
          />
        </>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <SectionHeader title="Resultados de Evalúa por unidad" />
          {[
            { unit: 'Ecuaciones lineales', subject: 'Matemáticas · 2°B', avg: 72, students: 28, low: 6, high: 14 },
            { unit: 'La célula', subject: 'Biología · 1°A', avg: 84, students: 30, low: 2, high: 22 },
            { unit: 'Revolución Mexicana', subject: 'Historia · 1°B', avg: 65, students: 26, low: 9, high: 8 },
          ].map((q) => (
            <View key={q.unit} style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={typography.bodyBold}>{q.unit}</Text>
                  <Text style={typography.caption}>{q.subject}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: q.avg >= 75 ? colors.success : q.avg >= 60 ? colors.warning : colors.danger }}>{q.avg}%</Text>
                  <Text style={typography.caption}>promedio</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', marginTop: 12, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.border }}>
                <View style={{ flex: q.high, backgroundColor: colors.success }} />
                <View style={{ flex: q.students - q.high - q.low, backgroundColor: colors.warning }} />
                <View style={{ flex: q.low, backgroundColor: colors.danger }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                <Text style={[typography.caption, { color: colors.success }]}>✓ {q.high} entendió</Text>
                <Text style={[typography.caption, { color: colors.warning }]}>~ {q.students - q.high - q.low} regular</Text>
                <Text style={[typography.caption, { color: colors.danger }]}>✗ {q.low} necesita ayuda</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function TabBtn({ label, active, onPress, count }: { label: string; active: boolean; onPress: () => void; count?: number }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, backgroundColor: active ? colors.accent : colors.bgCardElevated, borderWidth: 1, borderColor: active ? colors.accent : colors.border, flexDirection: 'row', alignItems: 'center', gap: 6 }}
    >
      <Text style={{ fontSize: 13, fontWeight: '700', color: active ? colors.textInverse : colors.textPrimary }}>{label}</Text>
      {typeof count === 'number' ? (
        <View style={{ paddingHorizontal: 6, height: 18, borderRadius: 9, backgroundColor: active ? colors.textInverse + '33' : colors.border, justifyContent: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: active ? colors.textInverse : colors.textSecondary }}>{count}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
}

function FeedRow({ item, onView }: { item: LiveItem; onView: () => void }) {
  const statusColor = item.status === 'completed' ? colors.success : item.status === 'abandoned' ? colors.warning : colors.danger;
  return (
    <Pressable onPress={onView} style={{ padding: 14, borderRadius: 12, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 3, borderLeftColor: statusColor }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={typography.bodyBold}>{item.student}</Text>
        <Text style={typography.caption}>hace {item.minutesAgo} min</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
        <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: item.agentColor + '22', borderWidth: 1, borderColor: item.agentColor + '55' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: item.agentColor }}>{item.agent}</Text>
        </View>
        <Text style={typography.caption}>{item.subject} · {item.unit}</Text>
        {item.flagged ? <Ionicons name="flag" size={12} color={colors.danger} /> : null}
      </View>
      <Text style={[typography.body, { marginTop: 8 }]} numberOfLines={2}>"{item.prompt}"</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        <TouchableOpacity onPress={onView} style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.accentBg, borderWidth: 1, borderColor: colors.accent + '55' }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>Ver respuesta</Text>
        </TouchableOpacity>
        <TouchableOpacity style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>Marcar</Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  );
}
