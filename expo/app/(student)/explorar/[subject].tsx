import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SEP_CURRICULUM, gradeById, gradeIdByNumber, localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { student, type TocItem } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function SubjectDetail() {
  const router = useRouter();
  const { user } = useAuth();
  const { lang, t } = useLang();
  const params = useLocalSearchParams<{ subject: string; from?: string; mode?: string }>();
  const subjectName = decodeURIComponent(params.subject ?? '');
  const isBookMode = params.mode === 'book';
  const openedFromHome = params.from === 'home';
  const recursoFromSuffix = openedFromHome ? '&from=home' : '';
  const localizedSubjectName = localizeCatalogText(subjectName, lang);
  const grade = user?.grade ?? 7;

  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [tocLoading, setTocLoading] = useState(true);

  useEffect(() => {
    const fetch = isBookMode ? student.tocByBook(subjectName) : student.toc(subjectName);
    fetch
      .then(setTocItems)
      .catch(() => setTocItems([]))
      .finally(() => setTocLoading(false));
  }, [subjectName, isBookMode]);

  const materia = useMemo(() => {
    const ownGrado = gradeById(gradeIdByNumber(grade));
    const ordered = [ownGrado, ...SEP_CURRICULUM.grados.filter(g => g.id !== ownGrado.id)];
    for (const grado of ordered) {
      const found = grado.materias.find(
        (m) => m.nombre === subjectName || m.asignaturas.includes(subjectName)
      );
      if (found) return { ...found, grado };
    }
    return null;
  }, [subjectName, grade]);

  // For book mode: derive subject from first toc item
  const bookSubject = isBookMode ? tocItems[0]?.subject : undefined;

  // Use real TOC from DB if available, otherwise fall back to catalog unit names
  const hasToc = tocItems.length > 0;
  // Filter empty strings — HS prep materias use Array(N).fill('') as placeholders
  const fallbackUnits = (materia?.unidades ?? []).filter(u => u.trim() !== '');

  // When TOC spans multiple book_titles (e.g., Física I + Física II), group them
  const multiBookToc = useMemo(() => {
    if (!hasToc) return null;
    const titles = [...new Set(tocItems.map(t => t.book_title).filter(Boolean))];
    if (titles.length <= 1) return null;
    return titles.map(title => ({
      bookTitle: title,
      items: tocItems.filter(t => t.book_title === title),
    }));
  }, [hasToc, tocItems]);

  // Pre-compute global index for each unit across all groups (for grouped books)
  const groupedUnits = useMemo(() => {
    if (!materia?.grupos) return null;
    let idx = 0;
    return materia.grupos.map((g) => ({
      nombre: localizeCatalogText(g.nombre, lang),
      items: g.unidades.map((u) => ({
        rawTitle: u,
        title: localizeCatalogText(u, lang),
        globalIdx: idx++,
      })),
    }));
  }, [materia, lang]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={localizedSubjectName}
        showBack
        onBack={() => {
          if (openedFromHome) {
            router.replace('/(student)/home');
            return;
          }
          router.replace('/(student)/explorar');
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <LinearGradient
          colors={[colors.accentBg, colors.bgCard]}
          style={{ margin: 16, borderRadius: 20, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}
        >
          <Text style={{ fontSize: 52 }}>{materia?.emoji ?? (isBookMode ? '📚' : '📘')}</Text>
          <Text style={[typography.screenTitle, { marginTop: 8, textAlign: 'center' }]}>{localizedSubjectName}</Text>
          {(bookSubject || materia?.asignaturas) ? (
            <Text style={[typography.caption, { marginTop: 4, textAlign: 'center' }]}>
              {bookSubject ?? materia!.asignaturas.map(a => localizeCatalogText(a, lang)).join(' · ')}
            </Text>
          ) : null}
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {materia?.grado.coleccion ? localizeCatalogText(materia.grado.coleccion, lang) : 'Bachillerato General'}
          </Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <Text style={typography.sectionHead}>
              {hasToc ? t('student.bookIndex') : t('student.unitsTitle')}
            </Text>
            <Text style={typography.caption}>
              {hasToc
                ? multiBookToc
                  ? `${multiBookToc.length} libros · ${tocItems.length} ${t('student.entriesLabel')}`
                  : `${tocItems.length} ${t('student.entriesLabel')}`
                : groupedUnits
                  ? `${fallbackUnits.length} ${t('student.topicsLabel')}`
                  : fallbackUnits.length > 0
                    ? `${fallbackUnits.length} ${t('student.unitsLabel')}`
                    : null}
            </Text>
          </View>

          {tocLoading ? (
            <View style={{ alignItems: 'center', paddingVertical: 24 }}>
              <ActivityIndicator color={colors.accent} />
              <Text style={[typography.caption, { marginTop: 8 }]}>{t('student.loadingIndex')}</Text>
            </View>
          ) : hasToc ? (
            multiBookToc ? (
              // Multiple books under same subject — show each book as a section
              <View style={{ gap: 4 }}>
                {multiBookToc.map((group) => {
                  let num = 0;
                  return (
                    <View key={group.bookTitle} style={{ marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 4, marginBottom: 6 }}>
                        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                        <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>
                          {group.bookTitle}
                        </Text>
                        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                      </View>
                      <View style={{ gap: 6 }}>
                        {group.items.map((item, i) => {
                          // Sub-level is a real column now; it used to be encoded as two leading
                          // spaces inside the title. `depth` may be absent on rows
                          // imported before that change, so fall back to the prefix.
                          const isSection = item.depth != null
                            ? item.depth > 1
                            : item.unit_name.startsWith('  ');
                          const title = item.unit_name.trim();
                          if (!isSection) num++;
                          const unitNum = isSection ? null : num;
                          if (isSection) {
                            return (
                              <TouchableOpacity
                                key={i}
                                onPress={() => router.push(`/(student)/explorar/recurso/${i + 1}?subject=${encodeURIComponent(subjectName)}&unit=${encodeURIComponent(title)}&page=${item.page_number ?? ''}${recursoFromSuffix}` as never)}
                                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 58, paddingRight: 14, paddingVertical: 8, backgroundColor: colors.bgCardElevated, borderRadius: 8, borderWidth: 1, borderColor: colors.border + '80' }}
                              >
                                <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent + '80', flexShrink: 0 }} />
                                <Text style={{ flex: 1, fontSize: 12, color: colors.textSecondary, lineHeight: 17 }} numberOfLines={2}>{title}</Text>
                                {item.page_number != null && <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>p. {item.page_number}</Text>}
                              </TouchableOpacity>
                            );
                          }
                          return (
                            <TouchableOpacity
                              key={i}
                              onPress={() => router.push(`/(student)/explorar/recurso/${unitNum}?subject=${encodeURIComponent(subjectName)}&unit=${encodeURIComponent(title)}&page=${item.page_number ?? ''}${recursoFromSuffix}` as never)}
                              style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: colors.border }}
                            >
                              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center', flexShrink: 0, borderWidth: 1, borderColor: colors.accent }}>
                                <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 12 }}>{unitNum}</Text>
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={2}>{title}</Text>
                              </View>
                              {item.page_number != null && (
                                <View style={{ alignItems: 'flex-end' }}>
                                  <Text style={[typography.caption, { fontSize: 11 }]}>p.</Text>
                                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 15, lineHeight: 18 }}>{item.page_number}</Text>
                                </View>
                              )}
                              <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
            // Real TOC from indexed book — sections (leading spaces) shown as indented sub-items
            (() => {
              let mainNum = 0;
              return (
                <View style={{ gap: 6 }}>
                  {tocItems.map((item, i) => {
                    // Sub-level is a real column now; it used to be encoded as
                    // two leading spaces inside the title. `depth` may be absent
                    // on rows imported before that change, so fall back.
                    const isSection = item.depth != null
                      ? item.depth > 1
                      : item.unit_name.startsWith('  ');
                    const title = item.unit_name.trim();
                    if (!isSection) mainNum++;
                    const unitNum = isSection ? null : mainNum;

                    if (isSection) {
                      return (
                        <TouchableOpacity
                          key={i}
                          onPress={() =>
                            router.push(
                              `/(student)/explorar/recurso/${i + 1}?subject=${encodeURIComponent(isBookMode ? (item.subject ?? subjectName) : subjectName)}&unit=${encodeURIComponent(title)}&page=${item.page_number ?? ''}${recursoFromSuffix}` as never
                            )
                          }
                          style={{
                            flexDirection: 'row', alignItems: 'center', gap: 10,
                            paddingLeft: 58, paddingRight: 14, paddingVertical: 8,
                            backgroundColor: colors.bgCardElevated,
                            borderRadius: 8, borderWidth: 1, borderColor: colors.border + '80',
                          }}
                        >
                          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent + '80', flexShrink: 0 }} />
                          <Text style={{ flex: 1, fontSize: 12, color: colors.textSecondary, lineHeight: 17 }} numberOfLines={2}>{title}</Text>
                          {item.page_number != null && (
                            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>p. {item.page_number}</Text>
                          )}
                        </TouchableOpacity>
                      );
                    }

                    return (
                      <TouchableOpacity
                        key={i}
                        onPress={() =>
                          router.push(
                            `/(student)/explorar/recurso/${unitNum}?subject=${encodeURIComponent(isBookMode ? (item.subject ?? subjectName) : subjectName)}&unit=${encodeURIComponent(title)}&page=${item.page_number ?? ''}${recursoFromSuffix}` as never
                          )
                        }
                        style={{
                          backgroundColor: colors.bgCard,
                          borderRadius: 12, padding: 14,
                          flexDirection: 'row', alignItems: 'center', gap: 12,
                          borderWidth: 1, borderColor: colors.border,
                        }}
                      >
                        <View style={{
                          width: 36, height: 36, borderRadius: 10,
                          backgroundColor: colors.accentBg,
                          alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                          borderWidth: 1, borderColor: colors.accent,
                        }}>
                          <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 12 }}>{unitNum}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={2}>{title}</Text>
                        </View>
                        {item.page_number != null && (
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={[typography.caption, { fontSize: 11 }]}>p.</Text>
                            <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 15, lineHeight: 18 }}>{item.page_number}</Text>
                          </View>
                        )}
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </TouchableOpacity>
                    );
                  })}
                </View>
              );
            })()
            )
          ) : groupedUnits ? (
            // Grouped units with subject section headers
            <View style={{ gap: 4 }}>
              {groupedUnits.map((group) => (
                <View key={group.nombre} style={{ marginBottom: 8 }}>
                  <View style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 10,
                    paddingHorizontal: 4,
                    marginBottom: 6,
                  }}>
                    <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                    <Text style={{
                      color: colors.accent,
                      fontSize: 11,
                      fontWeight: '800',
                      letterSpacing: 0.8,
                      textTransform: 'uppercase',
                    }}>
                      {group.nombre}
                    </Text>
                    <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
                  </View>
                  <View style={{ gap: 8 }}>
                    {group.items.map((item) => (
                      <TouchableOpacity
                        key={item.globalIdx}
                        onPress={() =>
                          router.push(
                            `/(student)/explorar/recurso/${item.globalIdx + 1}?subject=${encodeURIComponent(subjectName)}&unit=${encodeURIComponent(item.rawTitle)}${recursoFromSuffix}` as never
                          )
                        }
                        style={{
                          backgroundColor: colors.bgCard,
                          borderRadius: 12,
                          padding: 14,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          borderWidth: 1,
                          borderColor: colors.border,
                        }}
                      >
                        <View style={{
                          width: 36, height: 36, borderRadius: 10,
                          backgroundColor: colors.accent,
                          alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                        }}>
                          <Text style={{ color: colors.textInverse, fontWeight: '900', fontSize: 12 }}>
                            {item.globalIdx + 1}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={3}>
                            {item.title}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              ))}
            </View>
          ) : fallbackUnits.length > 0 ? (
            // Fallback: hardcoded curriculum units (flat list)
            <View style={{ gap: 8 }}>
              {fallbackUnits.map((unitTitle, i) => (
                <TouchableOpacity
                  key={i}
                  onPress={() =>
                    router.push(
                      `/(student)/explorar/recurso/${i + 1}?subject=${encodeURIComponent(subjectName)}&unit=${encodeURIComponent(unitTitle)}${recursoFromSuffix}` as never
                    )
                  }
                  style={{
                    backgroundColor: colors.bgCard,
                    borderRadius: 12,
                    padding: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View style={{
                    width: 36, height: 36, borderRadius: 10,
                    backgroundColor: colors.accent,
                    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>
                    <Text style={{ color: colors.textInverse, fontWeight: '900', fontSize: 13 }}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 14 }]} numberOfLines={2}>
                      {localizeCatalogText(unitTitle, lang)}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: 32, paddingHorizontal: 24, gap: 16 }}>
              <Ionicons name="book-outline" size={48} color={colors.textMuted} />
              <Text style={[typography.caption, { textAlign: 'center', lineHeight: 22 }]}>
                {t('student.noUnitsAvailable')}
              </Text>
              <TouchableOpacity
                onPress={() => router.push('/(student)/agentes' as never)}
                style={{ backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 10 }}
              >
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>
                  {t('student.askAiAgents')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
