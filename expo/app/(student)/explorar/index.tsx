import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { getSubjectImage, gradeById, gradeIdByNumber, localizeCatalogText, type SepMateria } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

const SUBJECT_COLOR_PALETTE = [
  { bg: '#EDE9FE', border: '#7C3AED' },
  { bg: '#DCFCE7', border: '#10B981' },
  { bg: '#FEE2E2', border: '#EF4444' },
  { bg: '#DBEAFE', border: '#3B82F6' },
  { bg: '#FEF3C7', border: '#F59E0B' },
  { bg: '#FCE7F3', border: '#EC4899' },
  { bg: '#FFEDD5', border: '#F97316' },
  { bg: '#E0E7FF', border: '#6366F1' },
  { bg: '#D1FAE5', border: '#059669' },
  { bg: '#F0FDF4', border: '#16A34A' },
  { bg: '#FDF4FF', border: '#A855F7' },
  { bg: '#F0F9FF', border: '#0EA5E9' },
];

const COURSE_COLS = 3;

export default function Explorar() {
  const router = useRouter();
  const { user } = useAuth();
  const { lang, t } = useLang();

  const grade = user?.grade ?? 7;
  const grado = gradeById(gradeIdByNumber(grade));
  // Filter out teacher-guide subjects that students don't need
  const materials = grado.materias.filter(
    m => !['Un Libro sin Recetas para el Maestro', 'Libro Para el Maestro'].includes(m.nombre)
  );

  const catalogTitle = t('student.coursesTitle');
  const unitsLabel = t('student.unitsLabel');
  const resourcesLabel = t('student.resourcesLabel');

  const rows = useMemo(() => {
    const cells: (SepMateria | null)[] = [...materials];
    const rem = cells.length % COURSE_COLS;
    if (rem !== 0) {
      for (let k = 0; k < COURSE_COLS - rem; k += 1) cells.push(null);
    }
    const out: (SepMateria | null)[][] = [];
    for (let i = 0; i < cells.length; i += COURSE_COLS) {
      out.push(cells.slice(i, i + COURSE_COLS));
    }
    return out;
  }, [materials]);

  const courseCard = (item: SepMateria, idx: number) => {
    const palette = SUBJECT_COLOR_PALETTE[idx % SUBJECT_COLOR_PALETTE.length];
    const displayName = localizeCatalogText(item.nombre, lang);
    const image = getSubjectImage(item.nombre);
    const unitCount = item.unidades.length;
    const resourceCount = unitCount * 4;

    return (
      <TouchableOpacity
        onPress={() => router.push(`/(student)/explorar/${encodeURIComponent(item.nombre)}`)}
        style={{
          width: '100%',
          backgroundColor: '#FFFFFF',
          borderRadius: 16,
          overflow: 'hidden',
          borderWidth: 1.5,
          borderColor: palette.border + '44',
          shadowColor: '#000',
          shadowOpacity: 0.06,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 3,
        }}
      >
        <View style={{ height: 96, backgroundColor: palette.bg }}>
          <Image
            source={{ uri: image }}
            style={{ width: '100%', height: '100%' }}
            resizeMode="cover"
          />
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: palette.border }} />
        </View>
        <View style={{ padding: 12, gap: 6 }}>
          <Text style={[typography.bodyBold, { fontSize: 13, color: colors.textPrimary }]} numberOfLines={2}>{displayName}</Text>
          <Text style={[typography.caption, { color: colors.textMuted, fontSize: 11 }]}>SEP · {unitCount} {unitsLabel}</Text>
          <View style={{ alignSelf: 'flex-start', backgroundColor: palette.border + '22', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ fontSize: 10, color: palette.border, fontWeight: '700' }}>{resourceCount} {resourcesLabel}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const emptySlot = (key: string) => <View key={key} style={{ flex: 1, minWidth: 0 }} />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={catalogTitle} />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40, flexGrow: 1, width: '100%', alignSelf: 'stretch' }}
        showsVerticalScrollIndicator={false}
      >
        {rows.map((row, ri) => (
          <View
            key={`course-row-${ri}`}
            style={{ flexDirection: 'row', gap: 12, width: '100%', alignSelf: 'stretch', marginBottom: 12 }}
          >
            {row.map((item, ci) => {
              if (!item) return emptySlot(`course-spacer-${ri}-${ci}`);
              const idx = materials.indexOf(item);
              return (
                <View key={item.id} style={{ flex: 1, minWidth: 0 }}>
                  {courseCard(item, idx >= 0 ? idx : ri * COURSE_COLS + ci)}
                </View>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
