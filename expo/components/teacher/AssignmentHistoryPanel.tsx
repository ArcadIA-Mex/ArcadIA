import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ChevronDown } from 'lucide-react-native';
import { ClassHierarchyPicker } from '@/components/ClassHierarchyPicker';
import { colors, typography } from '@/constants/theme';
import { confirmAction, showAlert } from '@/lib/alert';
import { teacher, type ClassRow, type TeacherAssignmentListItem } from '@/lib/api';
import { assignmentNumberLabel, gradeFullSecundariaLine } from '@/constants/spanishText';

type Props = {
  lt: (key: string) => string;
  active: boolean;
};

export function AssignmentHistoryPanel({ lt, active }: Props) {
  const router = useRouter();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [classId, setClassId] = useState<string | null>(null);
  const [items, setItems] = useState<TeacherAssignmentListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const selectedClass = classes.find((c) => c.id === classId);

  useEffect(() => {
    teacher.classes().then(setClasses).catch(() => setClasses([]));
  }, []);

  const load = useCallback(async (isRefresh = false) => {
    if (!active) return;
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      setItems(await teacher.assignments());
    } catch {
      setItems([]);
    }
    setLoading(false);
    setRefreshing(false);
  }, [active]);

  useFocusEffect(useCallback(() => {
    if (active) load();
  }, [active, load]));

  const filtered = useMemo(() => {
    if (!selectedClass) return [];
    return items
      .filter(
        (a) =>
          a.grade === selectedClass.grade
          && a.group_name === selectedClass.group_name
          && a.subject === selectedClass.subject,
      )
      .sort((a, b) => (a.assignment_number ?? 0) - (b.assignment_number ?? 0) || b.created_at - a.created_at);
  }, [items, selectedClass]);

  const showNumbers = filtered.length > 1;

  const handleDelete = async (item: TeacherAssignmentListItem) => {
    const label = showNumbers && item.assignment_number
      ? assignmentNumberLabel(item.assignment_number, item.assignment_type)
      : item.title;
    const ok = await confirmAction(
      'Eliminar tarea',
      `¿Eliminar "${label}"? Se borrarán todas las entregas. Esta acción no se puede deshacer.`,
    );
    if (!ok) return;

    setDeletingId(item.id);
    try {
      await teacher.deletePublishedAssignment(item.id);
      if (expandedId === item.id) setExpandedId(null);
      await load(true);
    } catch (e: unknown) {
      showAlert('Error', e instanceof Error ? e.message : 'No se pudo eliminar la tarea.');
    }
    setDeletingId(null);
  };

  if (!active) return null;

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
    >
      <Text style={[typography.caption, { marginBottom: 16 }]}>
        Tareas publicadas por clase. Toca una para calificar; si hay varias, puedes eliminar las que ya no necesites.
      </Text>

      <ClassHierarchyPicker classes={classes} classId={classId} onSelectClass={setClassId} lt={lt} />

      {loading ? (
        <ActivityIndicator color={colors.accent} style={{ marginTop: 24 }} />
      ) : !selectedClass ? (
        <Text style={[typography.caption, { marginTop: 8 }]}>Selecciona año, sección y materia.</Text>
      ) : filtered.length === 0 ? (
        <Text style={[typography.caption, { marginTop: 16 }]}>No hay tareas publicadas para esta clase.</Text>
      ) : (
        filtered.map((item) => {
          const expanded = expandedId === item.id;
          const typeLabel = item.assignment_type === 'qa' ? 'Preguntas y respuestas' : 'Comprensión lectora';
          return (
            <View
              key={item.id}
              style={{
                marginBottom: 12,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.bgCard,
                overflow: 'hidden',
              }}
            >
              <TouchableOpacity
                onPress={() => setExpandedId(expanded ? null : item.id)}
                style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={typography.bodyBold}>
                    {item.assignment_number
                      ? assignmentNumberLabel(item.assignment_number, item.assignment_type)
                      : item.title}
                  </Text>
                  <Text style={[typography.caption, { marginTop: 4 }]}>
                    {gradeFullSecundariaLine(item.grade, lt)} · Grupo {item.group_name}
                  </Text>
                  <Text style={[typography.caption, { marginTop: 6, color: colors.accent }]}>
                    {item.submission_count} entrega{item.submission_count !== 1 ? 's' : ''}
                    {item.pending_count > 0 ? ` · ${item.pending_count} por calificar` : ''}
                  </Text>
                </View>
                <ChevronDown
                  size={18}
                  color={colors.textMuted}
                  style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
                />
              </TouchableOpacity>

              {expanded ? (
                <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
                  <Text style={typography.caption}>{typeLabel} · Máx. {item.max_score ?? 100} pts</Text>
                  <TouchableOpacity
                    onPress={() => router.push(`/(teacher)/tareas/${item.id}` as never)}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      backgroundColor: colors.accent,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ fontWeight: '800', color: '#000' }}>Ver entregas y calificar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleDelete(item)}
                    disabled={deletingId === item.id}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: '#ef4444',
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'center',
                      gap: 8,
                      opacity: deletingId === item.id ? 0.6 : 1,
                    }}
                  >
                    <Ionicons name="trash-outline" size={18} color="#ef4444" />
                    <Text style={{ fontWeight: '700', color: '#ef4444' }}>
                      {deletingId === item.id ? 'Eliminando…' : 'Eliminar tarea'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}
