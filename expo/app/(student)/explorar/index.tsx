import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SUBJECTS_BY_LEVEL } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

type Level = 'Primaria' | 'Secundaria' | 'Prepa';

const GRADE_TO_LEVEL: Record<number, Level> = {
  6: 'Primaria',
  7: 'Secundaria',
  8: 'Prepa',
};

// Subject-specific gradient colors
const SUBJECT_GRADIENT_COLORS: Record<string, { bg: string; border: string }> = {
  default: { bg: '#F3F4F6', border: '#D1D5DB' },
};

const SUBJECT_COLOR_PALETTE = [
  { bg: '#EDE9FE', border: '#7C3AED' },  // purple - Matemáticas
  { bg: '#DCFCE7', border: '#10B981' },  // green - Ciencias
  { bg: '#FEE2E2', border: '#EF4444' },  // red - Español
  { bg: '#DBEAFE', border: '#3B82F6' },  // blue - Geografía
  { bg: '#FEF3C7', border: '#F59E0B' },  // amber - Historia
  { bg: '#FCE7F3', border: '#EC4899' },  // pink - Formación Cívica
  { bg: '#FFEDD5', border: '#F97316' },  // orange - Artística
  { bg: '#E0E7FF', border: '#6366F1' },  // indigo - Inglés
  { bg: '#D1FAE5', border: '#059669' },  // emerald - Ed. Física
  { bg: '#F0FDF4', border: '#16A34A' },  // light green
  { bg: '#FDF4FF', border: '#A855F7' },  // fuchsia
  { bg: '#F0F9FF', border: '#0EA5E9' },  // sky
];

export default function Explorar() {
  const router = useRouter();
  const { user } = useAuth();
  const level: Level = GRADE_TO_LEVEL[user?.grade ?? 7] ?? 'Secundaria';
  const subjects = SUBJECTS_BY_LEVEL[level];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Catálogo SEP" subtitle="Libros de texto gratuitos" />
      <FlatList
        data={subjects}
        numColumns={2}
        keyExtractor={(i) => i.name}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        columnWrapperStyle={{ gap: 12 }}
        ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
        renderItem={({ item, index }) => {
          const palette = SUBJECT_COLOR_PALETTE[index % SUBJECT_COLOR_PALETTE.length];
          return (
            <TouchableOpacity
              onPress={() => router.push(`/(student)/explorar/${encodeURIComponent(item.name)}`)}
              style={{
                flex: 1,
                backgroundColor: palette.bg,
                borderRadius: 16,
                overflow: 'hidden',
                borderWidth: 1.5,
                borderColor: palette.border + '66',
                shadowColor: '#000',
                shadowOpacity: 0.04,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                elevation: 2,
              }}
            >
              {/* Colored top bar */}
              <View style={{ height: 6, backgroundColor: palette.border }} />
              <View style={{ padding: 14, gap: 8 }}>
                {/* Subject icon */}
                <View style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: palette.border + '22',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: palette.border + '44',
                }}>
                  <Text style={{ fontSize: 26 }}>{item.emoji}</Text>
                </View>
                <Text style={[typography.bodyBold, { fontSize: 14, color: colors.textPrimary }]} numberOfLines={2}>{item.name}</Text>
                <Text style={[typography.caption, { color: colors.textMuted }]}>SEP · {item.units} unidades</Text>
                <View style={{ alignSelf: 'flex-start', backgroundColor: palette.border + '22', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
                  <Text style={{ fontSize: 10, color: palette.border, fontWeight: '700' }}>{item.resources} recursos</Text>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </View>
  );
}
