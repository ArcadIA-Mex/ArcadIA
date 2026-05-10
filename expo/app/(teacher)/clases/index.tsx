import React, { useEffect, useState } from 'react';
import { ActivityIndicator, SectionList, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassRow } from '@/lib/api';

export default function ClaseList() {
  const router = useRouter();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());

  useEffect(() => {
    teacher.classes()
      .then((cls) => {
        setClasses(cls);
        setExpanded(new Set(cls.map((c) => c.grade)));
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const byGrade: Record<number, ClassRow[]> = {};
  for (const cls of classes) {
    if (!byGrade[cls.grade]) byGrade[cls.grade] = [];
    byGrade[cls.grade].push(cls);
  }
  const grades = Object.keys(byGrade).map(Number).sort();

  const toggleGrade = (grade: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(grade)) next.delete(grade); else next.add(grade);
      return next;
    });
  };

  const sections = grades.map((grade) => ({
    grade,
    data: expanded.has(grade) ? byGrade[grade] : [],
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title="Mis clases"
        rightIcon="add"
        rightAction={() => router.push('/(teacher)/clases/nueva')}
      />

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
      ) : classes.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Ionicons name="school-outline" size={48} color={colors.textMuted} />
          <Text style={[typography.caption, { marginTop: 12, textAlign: 'center' }]}>
            No tienes clases activas. Crea una con el botón +
          </Text>
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <TouchableOpacity
              onPress={() => toggleGrade(section.grade)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 12,
                paddingHorizontal: 4,
                marginBottom: 8,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{
                  width: 32, height: 32, borderRadius: 16,
                  backgroundColor: colors.accentBg,
                  alignItems: 'center', justifyContent: 'center',
                  borderWidth: 1, borderColor: colors.accent,
                }}>
                  <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 13 }}>{section.grade}°</Text>
                </View>
                <Text style={[typography.bodyBold, { fontSize: 16 }]}>Grado {section.grade}°</Text>
                <Text style={typography.caption}>
                  · {byGrade[section.grade].length} {byGrade[section.grade].length === 1 ? 'sección' : 'secciones'}
                </Text>
              </View>
              <Ionicons
                name={expanded.has(section.grade) ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          )}
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() =>
                router.push(
                  `/(teacher)/clases/${item.id}?grade=${item.grade}&group=${encodeURIComponent(item.group_name)}&subject=${encodeURIComponent(item.subject)}` as never,
                )
              }
              style={{
                backgroundColor: colors.bgCard,
                borderRadius: 12,
                padding: 14,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 10,
                marginLeft: 16,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <View style={{
                    backgroundColor: colors.accentBg,
                    paddingHorizontal: 8, paddingVertical: 3,
                    borderRadius: 999, borderWidth: 1, borderColor: colors.border,
                  }}>
                    <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '800' }}>
                      Grupo {item.group_name}
                    </Text>
                  </View>
                  <Text style={[typography.caption, { fontSize: 12 }]}>{item.subject}</Text>
                </View>
                <Text style={[typography.caption, { fontSize: 12 }]}>
                  {item.student_count} {item.student_count === 1 ? 'alumno' : 'alumnos'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
          renderSectionFooter={() => <View style={{ height: 8 }} />}
        />
      )}
    </View>
  );
}
