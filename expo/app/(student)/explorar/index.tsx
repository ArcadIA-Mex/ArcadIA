import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { getSubjectImage } from '@/constants/catalog';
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
  const { t } = useLang();

  const [books, setBooks] = useState<BookInfo[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    student.books()
      .then(setBooks)
      .catch(() => setBooks([]))
      .finally(() => setLoading(false));
  }, [user?.grade]);

  const catalogTitle = t('student.coursesTitle');
  const unitsLabel = t('student.unitsLabel');
  const resourcesLabel = t('student.resourcesLabel');

  const rows = useMemo(() => {
    const cells: (BookInfo | null)[] = [...books];
    const rem = cells.length % COURSE_COLS;
    if (rem !== 0) for (let k = 0; k < COURSE_COLS - rem; k++) cells.push(null);
    const out: (BookInfo | null)[][] = [];
    for (let i = 0; i < cells.length; i += COURSE_COLS) out.push(cells.slice(i, i + COURSE_COLS));
    return out;
  }, [books]);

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

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={catalogTitle} />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : books.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Text style={[typography.caption, { textAlign: 'center' }]}>
            No hay libros disponibles para tu grado aún.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {rows.map((row, ri) => (
            <View key={`row-${ri}`} style={{ flexDirection: 'row', gap: 12, marginBottom: 12 }}>
              {row.map((item, ci) =>
                !item
                  ? <View key={`spacer-${ri}-${ci}`} style={{ flex: 1 }} />
                  : (
                    <View key={item.book_title} style={{ flex: 1, minWidth: 0 }}>
                      {bookCard(item, ri * COURSE_COLS + ci)}
                    </View>
                  )
              )}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
