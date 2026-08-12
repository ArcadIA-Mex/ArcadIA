import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassRow, type MonitorRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca'] as const;

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

interface StudentActivity {
  key: string;
  nombre: string;
  apellido: string;
  prompts: MonitorRow[];
}

interface SectionGroup {
  group_name: string;
  sectionKey: string;
  students: StudentActivity[];
}

interface GradeGroup {
  grade: number;
  sections: SectionGroup[];
}

function buildGradeHierarchy(classes: ClassRow[], rows: MonitorRow[]): GradeGroup[] {
  const sectionMap: Record<string, SectionGroup> = {};

  for (const cls of classes) {
    const key = `${cls.grade}-${cls.group_name}`;
    if (!sectionMap[key]) {
      sectionMap[key] = { group_name: cls.group_name, sectionKey: key, students: [] };
    }
  }

  for (const row of rows) {
    const key = `${row.grade}-${row.group_name ?? ''}`;
    if (!sectionMap[key]) continue; // ignore data from unassigned classes
    const section = sectionMap[key];
    const studentKey = `${row.nombre}-${row.apellido}`;
    let s = section.students.find((x) => x.key === studentKey);
    if (!s) {
      s = { key: studentKey, nombre: row.nombre, apellido: row.apellido, prompts: [] };
      section.students.push(s);
    }
    s.prompts.push(row);
  }

  // Only show grades the teacher actually has classes for
  const assignedGrades = [...new Set(classes.map((c) => c.grade))].sort();
  return assignedGrades.map((grade) => ({
    grade,
    sections: Object.values(sectionMap)
      .filter((s) => s.sectionKey.startsWith(`${grade}-`))
      .sort((a, b) => a.group_name.localeCompare(b.group_name)),
  }));
}

export default function Monitor() {
  const { t: lt } = useLang();
  const [rows, setRows] = useState<MonitorRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [agentFilter, setAgentFilter] = useState<string | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [expandedGrades, setExpandedGrades] = useState<Set<number>>(new Set());
  const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());

  const toggleGrade = (grade: number) => {
    setExpandedGrades((prev) => {
      const next = new Set(prev);
      if (next.has(grade)) next.delete(grade); else next.add(grade);
      return next;
    });
  };

  const handleGradeSelect = (grade: number) => {
    if (selectedGrade === grade) {
      setSelectedGrade(null);
      setSelectedGroup(null);
    } else {
      setSelectedGrade(grade);
      setSelectedGroup(null);
      setExpandedGrades(new Set([grade]));
    }
  };

  const handleGroupSelect = (group: string) => {
    setSelectedGroup(selectedGroup === group ? null : group);
  };

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const [monitorRows, cls] = await Promise.all([
        teacher.monitor({ agent: agentFilter ?? undefined, limit: 100 }),
        teacher.classes(),
      ]);
      setRows(monitorRows);
      setClasses(cls);
      if (!selectedGrade && cls.length > 0) {
        const first = cls[0].grade;
        setSelectedGrade(first);
        setExpandedGrades(new Set([first]));
      }
    } catch {}
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => { load(); }, [agentFilter]);

  const toggleStudent = (key: string) => {
    setExpandedStudents((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const allGrades = [...new Set(classes.map((c) => c.grade))].sort((a, b) => a - b);
  const groupsForGrade = selectedGrade
    ? [...new Set(classes.filter((c) => c.grade === selectedGrade).map((c) => c.group_name))].sort()
    : [];
  const visibleGradeGroups = buildGradeHierarchy(classes, rows).filter(
    (gg) => selectedGrade == null || gg.grade === selectedGrade,
  ).map((gg) => ({
    ...gg,
    sections: selectedGroup ? gg.sections.filter((s) => s.group_name === selectedGroup) : gg.sections,
  }));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        <View style={{ padding: 16, paddingBottom: 8 }}>
          <Text style={[typography.screenTitle, { marginBottom: 14 }]}>Monitor en vivo</Text>

          {/* Grade selector */}
          {allGrades.length > 0 && (
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              {allGrades.map((g) => {
                const active = selectedGrade === g;
                return (
                  <TouchableOpacity
                    key={g}
                    onPress={() => handleGradeSelect(g)}
                    style={{
                      paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8,
                      backgroundColor: active ? colors.accent : colors.bgCardElevated,
                      borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                      minWidth: 100,
                    }}
                  >
                    <Text style={{ color: active ? '#fff' : colors.textSecondary, fontWeight: '700', fontSize: 10, textAlign: 'center' }} numberOfLines={3}>
                      {gradeFullSecundariaLine(g, lt)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Group selector — only if selected grade has multiple groups */}
          {selectedGrade != null && groupsForGrade.length > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              {groupsForGrade.map((grp) => {
                const active = selectedGroup === grp;
                return (
                  <TouchableOpacity
                    key={grp}
                    onPress={() => handleGroupSelect(grp)}
                    style={{
                      paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8,
                      backgroundColor: active ? colors.accentBg : colors.bgCardElevated,
                      borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                    }}
                  >
                    <Text style={{ color: active ? colors.accent : colors.textSecondary, fontWeight: '600', fontSize: 13 }}>
                      {grp}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Agent filter */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <TouchableOpacity
              onPress={() => setAgentFilter(null)}
              style={{
                paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                backgroundColor: !agentFilter ? colors.accent : colors.bgCard,
                borderWidth: 1, borderColor: !agentFilter ? colors.accent : colors.border,
              }}
            >
              <Text style={{ color: !agentFilter ? '#000' : colors.textMuted, fontSize: 12, fontWeight: '700' }}>Todos</Text>
            </TouchableOpacity>
            {AGENTS.map((a) => (
              <TouchableOpacity
                key={a}
                onPress={() => setAgentFilter(agentFilter === a ? null : a)}
                style={{
                  paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999,
                  backgroundColor: agentFilter === a ? colors.accentBg : colors.bgCard,
                  borderWidth: 1, borderColor: agentFilter === a ? colors.accent : colors.border,
                }}
              >
                <Text style={{ color: agentFilter === a ? colors.accent : colors.textMuted, fontSize: 12, fontWeight: '700' }}>{a}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} />
        ) : (
          <View style={{ paddingHorizontal: 16, gap: 16 }}>
            {visibleGradeGroups.map((gradeGroup) => {
              const totalActive = gradeGroup.sections.reduce((sum, s) => sum + s.students.length, 0);
              const hasClasses = gradeGroup.sections.length > 0;
              const isExpanded = expandedGrades.has(gradeGroup.grade);

              return (
                <View key={gradeGroup.grade} style={{ backgroundColor: colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  {/* Grade header — tappable */}
                  <TouchableOpacity
                    onPress={() => toggleGrade(gradeGroup.grade)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 10,
                      padding: 14,
                      borderBottomWidth: isExpanded && hasClasses ? 1 : 0,
                      borderBottomColor: colors.border,
                      backgroundColor: isExpanded ? colors.accentBg : colors.bgCardElevated,
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyBold, { fontSize: 15 }]} numberOfLines={2}>
                        {gradeFullSecundariaLine(gradeGroup.grade, lt)}
                      </Text>
                      <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]}>
                        {!hasClasses
                          ? 'Sin clases asignadas'
                          : totalActive === 0
                            ? `${gradeGroup.sections.length} ${gradeGroup.sections.length === 1 ? 'sección' : 'secciones'} · Sin actividad`
                            : `${totalActive} ${totalActive === 1 ? 'alumno activo' : 'alumnos activos'}`}
                      </Text>
                    </View>
                    {!hasClasses ? (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.border }}>
                        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>PRÓXIMAMENTE</Text>
                      </View>
                    ) : (
                      <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                    )}
                  </TouchableOpacity>

                  {/* Sections — only visible when grade is expanded */}
                  {isExpanded && hasClasses && gradeGroup.sections.map((section, si) => (
                    <View key={section.sectionKey} style={{ borderBottomWidth: si < gradeGroup.sections.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                      {/* Section sub-header */}
                      <View style={{
                        flexDirection: 'row', alignItems: 'center', gap: 8,
                        paddingHorizontal: 14, paddingVertical: 8,
                        backgroundColor: colors.bg + 'AA',
                      }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
                        <Text style={[typography.captionBold, { fontSize: 12, color: colors.accent }]}>
                          {section.group_name ? `Grupo ${section.group_name}` : 'Sección'}
                        </Text>
                        <Text style={[typography.caption, { fontSize: 11 }]}>
                          · {section.students.length} {section.students.length === 1 ? 'alumno activo' : 'alumnos activos'}
                        </Text>
                      </View>

                      {/* Students */}
                      {section.students.length === 0 ? (
                        <View style={{ padding: 14, paddingTop: 8, alignItems: 'center' }}>
                          <Text style={[typography.caption, { fontSize: 12 }]}>
                            Sin actividad{agentFilter ? ` con "${agentFilter}"` : ' reciente'}
                          </Text>
                        </View>
                      ) : (
                        <View style={{ padding: 10, gap: 6 }}>
                          {section.students.map((student) => {
                            const isExpanded = expandedStudents.has(student.key);
                            const lastPrompt = student.prompts[0];
                            const initials = `${student.nombre[0] ?? ''}${student.apellido[0] ?? ''}`.toUpperCase();
                            return (
                              <View key={student.key} style={{ backgroundColor: colors.bgCardElevated, borderRadius: 10, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                                <TouchableOpacity
                                  onPress={() => toggleStudent(student.key)}
                                  style={{ flexDirection: 'row', alignItems: 'center', padding: 10, gap: 10 }}
                                >
                                  <View style={{
                                    width: 32, height: 32, borderRadius: 16,
                                    backgroundColor: colors.accentBg,
                                    alignItems: 'center', justifyContent: 'center',
                                    borderWidth: 1, borderColor: colors.accent,
                                  }}>
                                    <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 10 }}>{initials}</Text>
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                      <Text style={[typography.bodyBold, { fontSize: 13 }]}>{student.nombre} {student.apellido}</Text>
                                      <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
                                        <Text style={{ fontSize: 10, color: colors.textSecondary, fontWeight: '600' }}>{student.prompts.length}</Text>
                                      </View>
                                    </View>
                                    {lastPrompt ? (
                                      <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]} numberOfLines={1}>
                                        {lastPrompt.prompt}
                                      </Text>
                                    ) : null}
                                  </View>
                                  <View style={{ alignItems: 'flex-end', gap: 3 }}>
                                    {lastPrompt ? <Text style={[typography.caption, { fontSize: 10 }]}>{timeAgo(lastPrompt.created_at)}</Text> : null}
                                    <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={13} color={colors.textMuted} />
                                  </View>
                                </TouchableOpacity>
                                {isExpanded && (
                                  <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                                    {student.prompts.map((p, i) => (
                                      <View key={p.id ?? i} style={{ padding: 10, borderBottomWidth: i < student.prompts.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                          <View style={{ flexDirection: 'row', gap: 5 }}>
                                            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
                                              <Text style={{ fontSize: 10, fontWeight: '600', color: colors.textSecondary }}>{p.agent}</Text>
                                            </View>
                                            {p.subject ? (
                                              <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.border }}>
                                                <Text style={{ fontSize: 10, color: colors.textMuted }} numberOfLines={1}>{p.subject}</Text>
                                              </View>
                                            ) : null}
                                          </View>
                                          <Text style={[typography.caption, { fontSize: 10 }]}>{timeAgo(p.created_at)}</Text>
                                        </View>
                                        <Text style={[typography.caption, { fontSize: 12, lineHeight: 17 }]} numberOfLines={3}>{p.prompt}</Text>
                                      </View>
                                    ))}
                                  </View>
                                )}
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
