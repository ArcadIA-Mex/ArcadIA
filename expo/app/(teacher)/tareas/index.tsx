import React, { useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, ProgressBar } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const FILTERS = ['Todas', 'Pendientes', 'Entregadas', 'Vencidas'];

const TAREAS = [
  { id: 't1', title: 'Ensayo: Revolución Mexicana', subject: 'Historia', group: '2° B', due: 'Mañana', delivered: 18, total: 28, status: 'Pendientes' },
  { id: 't2', title: 'Tabla comparativa · Biología U2', subject: 'Biología', group: '2° A', due: '3 días', delivered: 10, total: 30, status: 'Pendientes' },
  { id: 't3', title: 'Ejercicios álgebra Cap. 5', subject: 'Matemáticas', group: '2° B', due: 'Entregada', delivered: 28, total: 28, status: 'Entregadas' },
];

export default function TareasList() {
  const router = useRouter();
  const [filter, setFilter] = useState<string>('Todas');
  const filtered = filter === 'Todas' ? TAREAS : TAREAS.filter((t) => t.status === filter);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Tareas" rightIcon="add" rightAction={() => router.push('/(teacher)/tareas/nueva')} />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}>
        <FlatList
          horizontal
          data={FILTERS}
          keyExtractor={(i) => i}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8 }}
          renderItem={({ item }) => <Chip label={item} active={filter === item} onPress={() => setFilter(item)} />}
        />
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => router.push(`/(teacher)/tareas/${item.id}` as never)}
            style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}
          >
            <Text style={typography.bodyBold}>{item.title}</Text>
            <Text style={[typography.caption, { marginTop: 4 }]}>{item.subject} · {item.group} · Vence {item.due}</Text>
            <View style={{ marginTop: 10 }}>
              <ProgressBar pct={(item.delivered / item.total) * 100} />
            </View>
            <Text style={[typography.caption, { marginTop: 6, color: colors.accent, fontWeight: '700' }]}>
              {item.delivered}/{item.total} entregadas
            </Text>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
