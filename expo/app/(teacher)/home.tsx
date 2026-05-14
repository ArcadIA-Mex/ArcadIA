import { ChevronDown, ChevronRight, Users, MessageSquare, BookOpen } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
//import { LangToggle } from '@/components/LangToggle';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassRow, type ClassStats, type StudentStat } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

/** Matches teacher perfil weekly calendar legend */
const GRADE_COLOR: Record<number, string> = {
  6: '#F59E0B',
  7: '#10B981',
  8: '#6366F1',
};

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

const AGENT_LABEL: Record<string, string> = {
  explica: 'Explica', resumia: 'Resumi·IA', destaca: 'Destaca',
  planifica: 'Planifica', busca: 'Busca',
};

export default function TeacherHome() {
  const router = useRouter();
  const { user } = useAuth();
  const { t: lt } = useLang();
  const last = user?.apellido ?? user?.nombre ?? 'Docente';

  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [stats, setStats] = useState<ClassStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const [openClassId, setOpenClassId] = useState<string | null>(null);
  const [students, setStudents] = useState<StudentStat[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);

  const [expandedStudentId, setExpandedStudentId] = useState<string | null>(null);
  const [studentPrompts, setStudentPrompts] = useState<Record<string, any[]>>({});
  const [promptsLoading, setPromptsLoading] = useState<string | null>(null);

  useEffect(() => {
    teacher.classes().then((cls) => {
      setClasses(cls);
      if (cls.length > 0) {
        const g = cls[0].grade;
        const groups = cls.filter((c) => c.grade === g).map((c) => c.group_name);
        setSelectedGrade(g);
        if (groups.length === 1) {
          setSelectedGroup(groups[0]);
          fetchStats(g, groups[0]);
        }
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, []);

  const grades = [...new Set(classes.map((c) => c.grade))].sort();
  const groupsForGrade = classes.filter((c) => c.grade === selectedGrade).map((c) => c.group_name);
  const misClasesClasses =
    selectedGrade != null ? classes.filter((c) => c.grade === selectedGrade) : classes;

  const fetchStats = async (grade: number, group: string) => {
    setStatsLoading(true);
    setStats(null);
    try { setStats(await teacher.classStats(grade, group)); } catch {}
    setStatsLoading(false);
  };

  const handleGradeSelect = (grade: number) => {
    setSelectedGrade(grade);
    setSelectedGroup(null);
    setStats(null);
    setOpenClassId(null);
    setStudents([]);
    setExpandedStudentId(null);
    const groups = classes.filter((c) => c.grade === grade).map((c) => c.group_name);
    if (groups.length === 1) { setSelectedGroup(groups[0]); fetchStats(grade, groups[0]); }
  };

  const handleGroupSelect = (group: string) => {
    setSelectedGroup(group);
    if (selectedGrade) fetchStats(selectedGrade, group);
  };

  const handleClassTap = async (cls: ClassRow) => {
    if (openClassId === cls.id) { setOpenClassId(null); setStudents([]); return; }
    setOpenClassId(cls.id);
    setExpandedStudentId(null);
    setStudentsLoading(true);
    try { setStudents(await teacher.students(cls.grade, cls.group_name)); } catch {}
    setStudentsLoading(false);
  };

  const handleStudentTap = async (studentId: string) => {
    if (expandedStudentId === studentId) { setExpandedStudentId(null); return; }
    setExpandedStudentId(studentId);
    if (studentPrompts[studentId]) return;
    setPromptsLoading(studentId);
    try {
      const res = await teacher.studentPrompts(studentId);
      setStudentPrompts((prev) => ({ ...prev, [studentId]: res.prompts }));
    } catch {}
    setPromptsLoading(null);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>

        {/* Header */}
        <View style={{
          paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16,
          backgroundColor: colors.bg,
          borderBottomWidth: 1, borderBottomColor: colors.border,
        }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { marginBottom: 2 }]}>Bienvenido/a,</Text>
              <Text style={[typography.screenTitle, { fontSize: 20 }]}>Prof. {last}</Text>
              <Text style={[typography.caption, { marginTop: 2 }]}>{user?.schoolName ?? 'Institución educativa'}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity
                onPress={() => router.push('/(teacher)/perfil')}
                style={{
                  width: 38, height: 38, borderRadius: 19,
                  backgroundColor: colors.accentBg,
                  alignItems: 'center', justifyContent: 'center',
                  borderWidth: 1.5, borderColor: colors.accent,
                }}>
                <Text style={{ fontSize: 16, color: colors.accent, fontWeight: '800' }}>
                  {(user?.nombre?.[0] ?? '') + (user?.apellido?.[0] ?? '')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 60 }} />
        ) : classes.length === 0 ? (
          <View style={{ margin: 20, padding: 24, backgroundColor: colors.bgCardElevated, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}>
            <BookOpen size={28} color={colors.textMuted} strokeWidth={1.5} />
            <Text style={[typography.bodyBold, { marginTop: 12, marginBottom: 4 }]}>Sin clases asignadas</Text>
            <Text style={[typography.caption, { textAlign: 'center' }]}>El administrador debe asignarte clases para ver actividad.</Text>
          </View>
        ) : (
          <>
            {/* ── Activity filter ── */}
            <View style={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4 }}>
              <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 11 }]}>
                Actividad de hoy
              </Text>

              {/* Grade selector */}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {grades.map((g) => {
                  const active = selectedGrade === g;
                  return (
                    <TouchableOpacity key={g} onPress={() => handleGradeSelect(g)} style={{
                      paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8,
                      backgroundColor: active ? colors.accent : colors.bgCardElevated,
                      borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                      minWidth: 100,
                    }}>
                      <Text style={{ color: active ? '#fff' : colors.textSecondary, fontWeight: '700', fontSize: 10, textAlign: 'center' }} numberOfLines={3}>
                        {gradeFullSecundariaLine(g, lt)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Group selector — only if multiple groups */}
              {selectedGrade && groupsForGrade.length > 1 && (
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                  {groupsForGrade.map((g) => {
                    const active = selectedGroup === g;
                    return (
                      <TouchableOpacity key={g} onPress={() => handleGroupSelect(g)} style={{
                        paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8,
                        backgroundColor: active ? colors.accentBg : colors.bgCardElevated,
                        borderWidth: 1, borderColor: active ? colors.accent : colors.border,
                      }}>
                        <Text style={{ color: active ? colors.accent : colors.textSecondary, fontWeight: '600', fontSize: 13 }}>
                          Sección {g}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* Stats */}
              {statsLoading ? (
                <ActivityIndicator color={colors.accent} style={{ marginVertical: 16, alignSelf: 'flex-start' }} />
              ) : stats && selectedGroup ? (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                  <View style={{
                    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12,
                    backgroundColor: colors.bgCardElevated, borderRadius: 12, padding: 14,
                    borderWidth: 1, borderColor: colors.border,
                  }}>
                    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                      <Users size={16} color={colors.accent} strokeWidth={2} />
                    </View>
                    <View>
                      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, lineHeight: 26 }}>
                        {stats.activeToday}<Text style={{ fontSize: 13, fontWeight: '500', color: colors.textMuted }}>/{stats.totalStudents}</Text>
                      </Text>
                      <Text style={[typography.caption, { fontSize: 11 }]}>Activos hoy</Text>
                    </View>
                  </View>
                  <View style={{
                    flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12,
                    backgroundColor: colors.bgCardElevated, borderRadius: 12, padding: 14,
                    borderWidth: 1, borderColor: colors.border,
                  }}>
                    <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                      <MessageSquare size={16} color={colors.accent} strokeWidth={2} />
                    </View>
                    <View>
                      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.textPrimary, lineHeight: 26 }}>{stats.promptsToday}</Text>
                      <Text style={[typography.caption, { fontSize: 11 }]}>Prompts hoy</Text>
                    </View>
                  </View>
                </View>
              ) : null}
            </View>

            {/* ── My classes (same grade as Actividad de hoy filter) ── */}
            <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
              <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 11 }]}>
                Mis clases
              </Text>

              {misClasesClasses.length === 0 ? (
                <Text style={[typography.caption, { paddingVertical: 8 }]}>
                  No hay clases para este grado.
                </Text>
              ) : null}

              <View style={{ gap: 10 }}>
                {misClasesClasses.map((cls) => {
                  const isOpen = openClassId === cls.id;
                  const gColor = GRADE_COLOR[cls.grade] ?? colors.accent;
                  return (
                    <View key={cls.id} style={{
                      backgroundColor: colors.bgCard,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: isOpen ? colors.accent : colors.border,
                      overflow: 'hidden',
                      shadowColor: '#000',
                      shadowOffset: { width: 0, height: 1 },
                      shadowOpacity: 0.04,
                      shadowRadius: 4,
                      elevation: 1,
                    }}>
                      {/* Class row — section letter tile + subject (no cramped duplicate grade in badge) */}
                      <TouchableOpacity onPress={() => handleClassTap(cls)}
                        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 14, gap: 14 }}>
                        <View style={{
                          width: 50, height: 50, borderRadius: 14,
                          backgroundColor: isOpen ? colors.accentBg : gColor + '22',
                          alignItems: 'center', justifyContent: 'center',
                          borderWidth: 1.5,
                          borderColor: isOpen ? colors.accent : gColor + '66',
                        }}>
                          <Text style={{ fontSize: 22, fontWeight: '900', color: isOpen ? colors.accent : gColor, letterSpacing: -0.5 }}>
                            {cls.group_name}
                          </Text>
                          {(cls.prompts_week ?? 0) > 0 && (
                            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
                              <View style={{
                                paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6,
                                backgroundColor: colors.accentBg,
                              }}>
                                <Text style={{ fontSize: 10, fontWeight: '700', color: colors.accent }}>
                                  {cls.prompts_week} consultas esta semana · {cls.active_week}/{cls.student_count} activos
                                </Text>
                              </View>
                            </View>
                          )}
                        </View>

                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={[typography.bodyBold, { fontSize: 15, lineHeight: 20 }]} numberOfLines={2}>
                            {cls.subject}
                          </Text>
                          <Text style={[typography.caption, { marginTop: 4, fontSize: 13, lineHeight: 18 }]}>
                            {gradeFullSecundariaLine(cls.grade, lt)} · {cls.student_count}{' '}
                            {cls.student_count === 1 ? 'alumno' : 'alumnos'}
                          </Text>
                        </View>

                        <ChevronDown size={18} strokeWidth={2} color={colors.textMuted}
                          style={{ transform: [{ rotate: isOpen ? '180deg' : '0deg' }] }} />
                      </TouchableOpacity>

                      {/* Students */}
                      {isOpen && (
                        <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                          {studentsLoading ? (
                            <ActivityIndicator color={colors.accent} style={{ margin: 16 }} />
                          ) : students.length === 0 ? (
                            <Text style={[typography.caption, { padding: 16 }]}>Sin alumnos registrados.</Text>
                          ) : (
                            students.map((st, i) => {
                              const initials = `${st.nombre[0] ?? ''}${st.apellido[0] ?? ''}`.toUpperCase();
                              const isExp = expandedStudentId === st.id;
                              const prompts = studentPrompts[st.id] ?? [];
                              return (
                                <View key={st.id} style={{
                                  borderTopWidth: i > 0 ? 1 : 0,
                                  borderTopColor: colors.border,
                                  backgroundColor: isExp ? colors.bgCardElevated : colors.bgCard,
                                }}>
                                  <TouchableOpacity onPress={() => handleStudentTap(st.id)}
                                    style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 11, gap: 12 }}>
                                    {/* Avatar */}
                                    <View style={{
                                      width: 34, height: 34, borderRadius: 17,
                                      backgroundColor: colors.bgCardElevated,
                                      borderWidth: 1, borderColor: colors.border,
                                      alignItems: 'center', justifyContent: 'center',
                                    }}>
                                      <Text style={{ color: colors.textSecondary, fontWeight: '700', fontSize: 11 }}>{initials}</Text>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                      <Text style={[typography.bodyBold, { fontSize: 13 }]}>{st.nombre} {st.apellido}</Text>
                                      <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]}>
                                        {st.prompts_today} {st.prompts_today === 1 ? 'prompt' : 'prompts'} hoy
                                        {st.last_activity ? ` · ${timeAgo(st.last_activity)}` : ''}
                                      </Text>
                                    </View>
                                    {promptsLoading === st.id
                                      ? <ActivityIndicator size="small" color={colors.accent} />
                                      : <ChevronRight size={14} color={colors.textMuted} strokeWidth={2}
                                          style={{ transform: [{ rotate: isExp ? '90deg' : '0deg' }] }} />}
                                  </TouchableOpacity>

                                  {/* Prompts */}
                                  {isExp && (
                                    <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                                      {prompts.length === 0 ? (
                                        <Text style={[typography.caption, { padding: 14 }]}>Sin actividad registrada.</Text>
                                      ) : (
                                        prompts.map((p, pi) => (
                                          <View key={p.id ?? pi} style={{
                                            paddingHorizontal: 14, paddingVertical: 10,
                                            borderTopWidth: pi > 0 ? 1 : 0,
                                            borderTopColor: colors.border,
                                          }}>
                                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                                              <View style={{
                                                paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6,
                                                backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border,
                                              }}>
                                                <Text style={{ fontSize: 10, fontWeight: '600', color: colors.textSecondary }}>
                                                  {AGENT_LABEL[p.agent] ?? p.agent}
                                                </Text>
                                              </View>
                                              {p.subject ? (
                                                <Text style={[typography.caption, { fontSize: 10, flex: 1 }]} numberOfLines={1}>{p.subject}</Text>
                                              ) : null}
                                              <Text style={[typography.caption, { fontSize: 10 }]}>{timeAgo(p.created_at)}</Text>
                                            </View>
                                            <Text style={[typography.caption, { fontSize: 12, lineHeight: 17, color: colors.textSecondary }]} numberOfLines={3}>
                                              {p.prompt}
                                            </Text>
                                          </View>
                                        ))
                                      )}
                                    </View>
                                  )}
                                </View>
                              );
                            })
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
