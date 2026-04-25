import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SUBJECTS_BY_LEVEL } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import type { Level } from '@/providers/AuthProvider';

export default function Explorar() {
  const router = useRouter();
  const [level, setLevel] = useState<Level>('Secundaria');
  const subjects = SUBJECTS_BY_LEVEL[level];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Catálogo SEP" />
      <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {(['Primaria', 'Secundaria', 'Prepa'] as Level[]).map((l) => (
          <TouchableOpacity
            key={l}
            onPress={() => setLevel(l)}
            style={{ flex: 1, paddingVertical: 16, alignItems: 'center', position: 'relative' }}
          >
            <Text style={{ color: level === l ? colors.textPrimary : colors.textMuted, fontWeight: level === l ? '800' : '500', fontSize: 14 }}>
              {l}
            </Text>
            {level === l ? (
              <View style={{ position: 'absolute', bottom: 0, height: 2.5, width: 48, backgroundColor: colors.accent, borderRadius: 2 }} />
            ) : null}
          </TouchableOpacity>
        ))}
      </View>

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
