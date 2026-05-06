import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SUBJECTS_BY_LEVEL } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import type { Level } from '@/providers/AuthProvider';

const GRADE_TO_LEVEL: Record<number, Level> = {
  6: 'Primaria',
  7: 'Secundaria',
  8: 'Prepa',
};

export default function Explorar() {
  const router = useRouter();
  const { user } = useAuth();
  const level: Level = GRADE_TO_LEVEL[user?.grade ?? 7] ?? 'Secundaria';
  const subjects = SUBJECTS_BY_LEVEL[level];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Catálogo SEP" />
      <FlatList
        data={subjects}
        numColumns={2}
        keyExtractor={(i) => i.name}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        columnWrapperStyle={{ gap: 12 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => router.push(`/(student)/explorar/${encodeURIComponent(item.name)}`)}
            style={{
              flex: 1,
              backgroundColor: colors.bgCard,
              borderRadius: 14,
              overflow: 'hidden',
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Image source={{ uri: item.image }} style={{ width: '100%', height: 110 }} contentFit="cover" transition={200} />
            <View style={{ padding: 12 }}>
              <Text style={{ fontSize: 22, marginBottom: 4 }}>{item.emoji}</Text>
              <Text style={[typography.bodyBold, { fontSize: 14 }]} numberOfLines={1}>{item.name}</Text>
              <Text style={[typography.caption, { marginTop: 4 }]}>{item.units} unidades · {item.resources} recursos</Text>
            </View>
          </TouchableOpacity>
        )}
      />
    </View>
  );
}
