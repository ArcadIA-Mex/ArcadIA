import React, { useState } from 'react';
import { FlatList, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { SecondaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';

const CLASSES = [
  { id: 'g1', subject: 'Historia de México', group: '2° B', students: 28, engagement: 85, avg: 8.3, last: 'hace 2 horas' },
  { id: 'g2', subject: 'Historia de México', group: '2° A', students: 30, engagement: 78, avg: 8.0, last: 'hace 5 horas' },
  { id: 'g3', subject: 'Civismo', group: '3° C', students: 26, engagement: 72, avg: 7.8, last: 'ayer' },
];

export default function ClaseList() {
  const router = useRouter();
  const [search, setSearch] = useState<string>('');
  const filtered = CLASSES.filter((c) => (c.subject + c.group).toLowerCase().includes(search.toLowerCase()));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Mis clases" rightIcon="add" rightAction={() => router.push('/(teacher)/clases/nueva')} />
      <View style={{ padding: 16 }}>
        <View style={{ position: 'relative' }}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Buscar clase..."
            placeholderTextColor={colors.textMuted}
            style={[input, { paddingLeft: 42 }]}
          />
          <Ionicons name="search" size={18} color={colors.textMuted} style={{ position: 'absolute', left: 14, top: 17 }} />
        </View>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => router.push(`/(teacher)/clases/${item.id}` as never)}
            style={{ backgroundColor: colors.bgCard, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={typography.bodyBold}>{item.subject}</Text>
              <View style={{ backgroundColor: colors.accentBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>{item.group}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 14, marginBottom: 10 }}>
              <Text style={typography.caption}>{item.students} alumnos</Text>
              <Text style={typography.caption}>· {item.engagement}% engagement</Text>
              <Text style={typography.caption}>· {item.avg}</Text>
            </View>
            <Text style={typography.caption}>Última actividad: {item.last}</Text>
            <View style={{ height: 10 }} />
            <SecondaryButton label="Ver detalle" icon="arrow-forward" onPress={() => router.push(`/(teacher)/clases/${item.id}` as never)} />
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
