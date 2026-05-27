import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, radius, typography } from '@/constants/theme';
import { teacher, type ClassRow, type TeacherAssignmentListItem } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';

export default function CalificarIndex() {
  const router = useRouter();
  const { t: lt } = useLang();

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [loadingClasses, setLoadingClasses] = useState(true);

  const [assignments, setAssignments] = useState<TeacherAssignmentListItem[]>([]);
  const [loadingAssignments, setLoadingAssignments] = useState(false);

  useFocusEffect(
    useCallback(() => {
      teacher.classes()
        .then(setClasses)
        .catch(() => {})
        .finally(() => setLoadingClasses(false));

      setLoadingAssignments(true);
      teacher.assignments()
        .then(setAssignments)
        .catch(() => {})
        .finally(() => setLoadingAssignments(false));
    }, []),
  );

  const selected = classes.find((c) => c.id === classId);

  const filtered = selected
    ? assignments.filter(
        (a) => a.grade === selected.grade && a.group_name === selected.group_name && a.subject === selected.subject,
      )
    : [];

  const gradedBadge = (a: TeacherAssignmentListItem) => {
    const total = a.submission_count;
    const pending = a.pending_count;
    const graded = total - pending;
    if (total === 0) return { label: 'Sin entregas', color: colors.textMuted, bg: colors.bgCardElevated };
    if (pending === 0) return { label: `${total} calificadas`, color: colors.success, bg: `${colors.success}15` };
    if (graded === 0) return { label: `${pending} pendientes`, color: colors.warning, bg: `${colors.warning}15` };
    return { label: `${graded}/${total} calificadas`, color: colors.info, bg: `${colors.info}15` };
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Calificar trabajo" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

        {/* ── Bulk grading feature card ── */}
        <TouchableOpacity
          onPress={() => router.push('/(teacher)/calificar/bulk' as never)}
          style={{
            backgroundColor: `${colors.accent}10`,
            borderRadius: radius.lg,
            padding: 16,
            marginBottom: 20,
            borderWidth: 1.5,
            borderColor: `${colors.accent}40`,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <View style={{
            width: 48, height: 48, borderRadius: 14,
            backgroundColor: colors.accent,
            alignItems: 'center', justifyContent: 'center',
          }}>
            <Ionicons name="sparkles" size={24} color={colors.bg} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.bodyBold, { fontSize: 15, color: colors.accent }]}>
              Calificación masiva con IA
            </Text>
            <Text style={[typography.caption, { marginTop: 3, lineHeight: 17 }]}>
              Sube PDFs, Word o texto de tus alumnos y califica todo en un clic. Descarga resultados en CSV.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.accent} />
        </TouchableOpacity>

        <Text style={[typography.caption, { marginBottom: 16, lineHeight: 18 }]}>
          O elige una clase para ver las tareas entregadas en Arcadia, calificar con IA y publicar notas.
        </Text>

        {loadingClasses ? (
          <ActivityIndicator color={colors.accent} style={{ marginBottom: 16 }} />
        ) : (
          <ClassHierarchyPicker
            classes={classes}
            classId={classId}
            onSelectClass={setClassId}
            lt={lt}
            yearLabel="Año"
            sectionLabel="Sección"
            subjectLabel="Materia"
          />
        )}

        {selected ? (
          <>
            <Text style={[typography.caption, { color: colors.accent, marginBottom: 14 }]}>
              {selected.subject} · Sección {selected.group_name}
            </Text>

            {loadingAssignments ? (
              <ActivityIndicator color={colors.accent} />
            ) : filtered.length === 0 ? (
              <View style={{
                padding: 20,
                borderRadius: radius.lg,
                borderWidth: 1,
                borderColor: colors.border,
                alignItems: 'center',
                gap: 8,
              }}>
                <Ionicons name="document-outline" size={32} color={colors.textMuted} />
                <Text style={[typography.caption, { textAlign: 'center' }]}>
                  No hay tareas publicadas para esta clase.
                </Text>
              </View>
            ) : (
              <>
                <Text style={[typography.captionBold, { marginBottom: 10, fontSize: 13 }]}>
                  Tareas ({filtered.length})
                </Text>
                {filtered.map((a) => {
                  const badge = gradedBadge(a);
                  return (
                    <TouchableOpacity
                      key={a.id}
                      onPress={() => router.push(`/(teacher)/calificar/${a.id}` as never)}
                      style={{
                        backgroundColor: colors.bgCard,
                        borderRadius: radius.md,
                        padding: 14,
                        marginBottom: 10,
                        borderWidth: 1,
                        borderColor: colors.border,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                      }}
                    >
                      <View style={{
                        width: 40,
                        height: 40,
                        borderRadius: 10,
                        backgroundColor: `${colors.accent}18`,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={typography.bodyBold} numberOfLines={1}>{a.title}</Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                          <View style={{
                            paddingHorizontal: 7,
                            paddingVertical: 2,
                            borderRadius: radius.full,
                            backgroundColor: badge.bg,
                          }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: badge.color }}>
                              {badge.label}
                            </Text>
                          </View>
                          <Text style={[typography.caption, { fontSize: 11 }]}>
                            Máx. {a.max_score} pts
                          </Text>
                        </View>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                    </TouchableOpacity>
                  );
                })}
              </>
            )}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
