import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { SEP_CURRICULUM, SUBJECTS_BY_LEVEL, localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { student, type TocItem } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function SubjectDetail() {
  const router = useRouter();
  const { user } = useAuth();
  const { lang, t } = useLang();
  const params = useLocalSearchParams<{ subject: string; from?: string }>();
  const subjectName = decodeURIComponent(params.subject ?? '');
  const openedFromHome = params.from === 'home';
  const recursoFromSuffix = openedFromHome ? '&from=home' : '';
  const localizedSubjectName = localizeCatalogText(subjectName, lang);
  const grade = user?.grade ?? 7;

  const [tocItems, setTocItems] = useState<TocItem[]>([]);
  const [tocLoading, setTocLoading] = useState(true);

  useEffect(() => {
    student.toc(subjectName)
      .then(setTocItems)
      .catch(() => setTocItems([]))
      .finally(() => setTocLoading(false));
  }, [subjectName]);

  const subject = useMemo(() => {
    for (const levelKey of Object.keys(SUBJECTS_BY_LEVEL) as (keyof typeof SUBJECTS_BY_LEVEL)[]) {
      const found = SUBJECTS_BY_LEVEL[levelKey].find((s) => s.name === subjectName);
      if (found) return found;
    }
    return null;
  }, [subjectName]);

  const materia = useMemo(() => {
    // Map student grade number to grados array index (6→0, 7→1, 8→2)
    const gradeIndex: Record<number, number> = { 6: 0, 7: 1, 8: 2 };
    const idx = gradeIndex[grade] ?? 1;
    // Try the student's own grade first, then fall back to others
    const ordered = [
      SEP_CURRICULUM.grados[idx],
      ...SEP_CURRICULUM.grados.filter((_, i) => i !== idx),
    ];
    for (const grado of ordered) {
      const found = grado.materias.find((m) => m.nombre === subjectName);
      if (found) return { ...found, grado };
    }
    return null;
  }, [subjectName, grade]);

  // Use real TOC from DB if available, otherwise fall back to catalog unit names
  const hasToc = tocItems.length > 0;
  const fallbackUnits = materia?.unidades ?? [];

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
          <Text style={{ fontSize: 52 }}>{subject?.emoji ?? materia?.emoji ?? '📘'}</Text>
          <Text style={[typography.screenTitle, { marginTop: 8, textAlign: 'center' }]}>{localizedSubjectName}</Text>
          {materia ? (
            <Text style={[typography.caption, { marginTop: 4, textAlign: 'center' }]}>
              {materia.asignaturas.map((asignatura) => localizeCatalogText(asignatura, lang)).join(' · ')}
            </Text>
          ) : null}
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {materia?.grado.coleccion ? localizeCatalogText(materia.grado.coleccion, lang) : 'SEP/UNAM'}
          </Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
            <Text style={typography.sectionHead}>
              {hasToc ? t('student.bookIndex') : t('student.unitsTitle')}
            </Text>
            <Text style={typography.caption}>
              {hasToc
                ? `${tocItems.length} ${t('student.entriesLabel')}`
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
            // Real TOC from indexed book
            <View style={{ gap: 8 }}>
              {tocItems.map((item, i) => (
                <TouchableOpacity
                  key={i}
                  onPress={() =>
                    router.push(
                      `/(student)/explorar/recurso/${i + 1}?subject=${encodeURIComponent(subjectName)}&unit=${encodeURIComponent(item.unit_name)}&page=${item.page_number ?? ''}${recursoFromSuffix}` as never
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
                    backgroundColor: colors.accentBg,
                    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                    borderWidth: 1, borderColor: colors.accent,
                  }}>
                    <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 12 }}>{i + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={2}>
                      {localizeCatalogText(item.unit_name, lang)}
                    </Text>
                  </View>
                  {item.page_number != null && (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[typography.caption, { fontSize: 11 }]}>p.</Text>
                      <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 15, lineHeight: 18 }}>
                        {item.page_number}
                      </Text>
                    </View>
                  )}
                  <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                </TouchableOpacity>
              ))}
            </View>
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
            <Text style={[typography.caption, { textAlign: 'center', paddingVertical: 20 }]}>
              {t('student.noUnitsAvailable')}
            </Text>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
