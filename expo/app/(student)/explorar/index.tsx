import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SEP_CURRICULUM, getSubjectImage, gradeById, gradeIdByNumber, localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { student, type BookInfo } from '@/lib/api';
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
  const { t, lang } = useLang();

  const [books, setBooks] = useState<BookInfo[]>([]);
  const [loading, setLoading] = useState(true);

  const grade = user?.grade ?? 7;

  useEffect(() => {
    student.books()
      .then(setBooks)
      .catch(() => setBooks([]))
      .finally(() => setLoading(false));
  }, [user?.grade]);

  // Catalog subjects for this grade — used as fallback when no DB books exist.
  // Expanded to individual asignaturas (books) so count matches what DB would show.
  const catalogSubjects = useMemo(() => {
    const grado = gradeById(gradeIdByNumber(grade));
    return grado.materias.flatMap((m) =>
      m.asignaturas.map((asig) => ({
        nombre: asig,
        parentNombre: m.nombre,
        localName: localizeCatalogText(asig, lang),
        emoji: m.emoji,
        unitCount: 0,
      }))
    );
  }, [grade, lang]);

  const catalogTitle = t('student.coursesTitle');
  const unitsLabel = t('student.unitsLabel');

  const toRows = <T,>(arr: T[]): (T | null)[][] => {
    const cells: (T | null)[] = [...arr];
    const rem = cells.length % COURSE_COLS;
    if (rem !== 0) for (let k = 0; k < COURSE_COLS - rem; k++) cells.push(null);
    const out: (T | null)[][] = [];
    for (let i = 0; i < cells.length; i += COURSE_COLS) out.push(cells.slice(i, i + COURSE_COLS));
    return out;
  };

  const bookRows = useMemo(() => toRows(books), [books]);
  const catalogRows = useMemo(() => toRows(catalogSubjects), [catalogSubjects]);

  const bookCard = (book: BookInfo, idx: number) => {
    const palette = SUBJECT_COLOR_PALETTE[idx % SUBJECT_COLOR_PALETTE.length];
    const image = getSubjectImage(book.subject) || getSubjectImage(book.book_title);
    const pageInfo = book.max_page ? ` · ${book.max_page} pág.` : '';
    return (
      <TouchableOpacity
        onPress={() =>
          router.push(`/(student)/explorar/${encodeURIComponent(book.book_title)}?mode=book` as never)
        }
        style={{
          width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden',
          borderWidth: 1.5, borderColor: palette.border + '44',
          shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3,
        }}
      >
        <View style={{ height: 96, backgroundColor: palette.bg }}>
          <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: palette.border }} />
        </View>
        <View style={{ padding: 12, gap: 4 }}>
          <Text style={[typography.bodyBold, { fontSize: 12, color: colors.textPrimary }]} numberOfLines={2}>
            {book.book_title}
          </Text>
          <Text style={[typography.caption, { color: colors.textMuted, fontSize: 10 }]} numberOfLines={1}>
            {book.subject}{pageInfo}
          </Text>
          <View style={{ alignSelf: 'flex-start', backgroundColor: palette.border + '22', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ fontSize: 10, color: palette.border, fontWeight: '700' }}>
              {book.unit_count} {unitsLabel}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const subjectCard = (item: typeof catalogSubjects[0], idx: number) => {
    const palette = SUBJECT_COLOR_PALETTE[idx % SUBJECT_COLOR_PALETTE.length];
    const image = getSubjectImage(item.nombre, item.parentNombre);
    return (
      <TouchableOpacity
        onPress={() =>
          router.push(`/(student)/explorar/${encodeURIComponent(item.nombre)}?mode=book` as never)
        }
        style={{
          width: '100%', backgroundColor: '#FFFFFF', borderRadius: 16, overflow: 'hidden',
          borderWidth: 1.5, borderColor: palette.border + '44',
          shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3,
        }}
      >
        <View style={{ height: 96, backgroundColor: palette.bg, alignItems: 'center', justifyContent: 'center' }}>
          {image
            ? <Image source={{ uri: image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            : <Text style={{ fontSize: 40 }}>{item.emoji}</Text>
          }
          <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: 4, backgroundColor: palette.border }} />
        </View>
        <View style={{ padding: 12, gap: 4 }}>
          <Text style={[typography.bodyBold, { fontSize: 12, color: colors.textPrimary }]} numberOfLines={2}>
            {item.localName}
          </Text>
          <View style={{ alignSelf: 'flex-start', backgroundColor: palette.border + '22', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ fontSize: 10, color: palette.border, fontWeight: '700' }}>
              {item.unitCount > 0 ? `${item.unitCount} ${unitsLabel}` : 'Ver índice →'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderGrid = <T,>(rows: (T | null)[][], renderItem: (item: T, idx: number) => React.ReactNode) => (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      {rows.map((row, ri) => (
        <View key={`row-${ri}`} style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
          {row.map((item, ci) =>
            !item
              ? <View key={`spacer-${ri}-${ci}`} style={{ flex: 1 }} />
              : (
                <View key={`item-${ri}-${ci}`} style={{ flex: 1, minWidth: 0 }}>
                  {renderItem(item, ri * COURSE_COLS + ci)}
                </View>
              )
          )}
        </View>
      ))}
    </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={catalogTitle} />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : books.length > 0 ? (
        renderGrid(bookRows, bookCard)
      ) : (
        // Catalog fallback: show subjects from SEP curriculum when DB has no books yet
        renderGrid(catalogRows, subjectCard)
      )}
    </View>
  );
}
