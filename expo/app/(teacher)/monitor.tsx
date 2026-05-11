import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Easing, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { teacher, type ClassRow, type MonitorRow } from '@/lib/api';
import { ArcadIcon } from '@/components/ArcadIcon';
import { AGENT_MASCOT, brand, type MascotName } from '@/constants/brand';

const ALL_GRADES = [6, 7, 8];

const AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca'] as const;
const AGENT_COLORS: Record<string, string> = {
  explica: brand.lumi,
  resumia: brand.notea,
  destaca: brand.estela,
  planifica: brand.cronos,
  busca: brand.veloci,
};

function timeAgo(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 60) return 'ahora';
  if (diff < 3600) return `${Math.floor(diff / 60)}m`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
  return `${Math.floor(diff / 86400)}d`;
}

function statusColor(ts: number): string {
  const diff = Math.floor(Date.now() / 1000) - ts;
  if (diff < 5 * 60) return colors.success;
  if (diff < 30 * 60) return colors.warning;
  return colors.textMuted;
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
    if (!sectionMap[key]) {
      sectionMap[key] = { group_name: row.group_name ?? '', sectionKey: key, students: [] };
    }
    const section = sectionMap[key];
    const studentKey = `${row.nombre}-${row.apellido}`;
    let s = section.students.find((x) => x.key === studentKey);
    if (!s) {
      s = { key: studentKey, nombre: row.nombre, apellido: row.apellido, prompts: [] };
      section.students.push(s);
    }
    s.prompts.push(row);
  }

  return ALL_GRADES.map((grade) => ({
    grade,
    sections: Object.values(sectionMap)
      .filter((s) => s.sectionKey.startsWith(`${grade}-`))
      .sort((a, b) => a.group_name.localeCompare(b.group_name)),
  }));
}

/** Pulsing red LIVE dot. */
function LiveDot() {
  const v = React.useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1.4, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(v, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <Animated.View style={{ transform: [{ scale: v }], width: 8, height: 8, borderRadius: 4, backgroundColor: brand.live }} />
  );
}

/** 24-bar hour heatmap of recent activity. */
function HourHeatmap({ rows }: { rows: MonitorRow[] }) {
  const buckets = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const arr = new Array<number>(24).fill(0);
    for (const r of rows) {
      const diffHours = Math.floor((now - r.created_at) / 3600);
      if (diffHours >= 0 && diffHours < 24) arr[23 - diffHours] += 1;
    }
    return arr;
  }, [rows]);
  const max = Math.max(1, ...buckets);
  return (
    <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <ArcadIcon name="trend" size={22} />
        <Text style={[typography.captionBold, { color: colors.textMuted, letterSpacing: 1, textTransform: 'uppercase', fontSize: 11 }]}>
          Actividad por hora · Últimas 24h
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 44, gap: 2 }}>
        {buckets.map((v, i) => {
          const pct = v / max;
          return (
            <View key={i} style={{ flex: 1, height: Math.max(3, 44 * pct), backgroundColor: brand.mint, opacity: 0.3 + 0.7 * pct, borderRadius: 2 }} />
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={[typography.caption, { fontSize: 10 }]}>-24h</Text>
        <Text style={[typography.caption, { fontSize: 10 }]}>ahora</Text>
      </View>
    </View>
  );
}

export default function Monitor() {
  const [rows, setRows] = useState<MonitorRow[]>([]);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [agentFilter, setAgentFilter] = useState<string | null>(null);
  const [expandedGrades, setExpandedGrades] = useState<Set<number>>(new Set([7]));
  const [expandedStudents, setExpandedStudents] = useState<Set<string>>(new Set());

  const toggleGrade = (grade: number) => {
    setExpandedGrades((prev) => {
      const next = new Set(prev);
      if (next.has(grade)) next.delete(grade); else next.add(grade);
      return next;
    });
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

  const gradeGroups = buildGradeHierarchy(classes, rows);
  const activeNow = useMemo(() => {
    const now = Math.floor(Date.now() / 1000);
    const seen = new Set<string>();
    for (const r of rows) {
      if (now - r.created_at < 5 * 60) seen.add(`${r.nombre}-${r.apellido}`);
    }
    return seen.size;
  }, [rows]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={brand.mint} />}
        stickyHeaderIndices={[1]}
      >
        <View style={{ padding: 16, paddingBottom: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.screenTitle, { fontSize: 22 }]}>Monitor en vivo</Text>
              <Text style={[typography.caption, { fontSize: 12, marginTop: 4 }]}>
                {activeNow} {activeNow === 1 ? 'alumno activo' : 'alumnos activos'} ahora
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: brand.liveBg }}>
              <LiveDot />
              <Text style={{ color: brand.live, fontSize: 11, fontWeight: '800' }}>LIVE</Text>
            </View>
          </View>

          <View style={{ marginTop: 16 }}>
            <HourHeatmap rows={rows} />
          </View>
        </View>

        {/* Sticky filter chips */}
        <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
            <FilterChip label="Todos" active={!agentFilter} onPress={() => setAgentFilter(null)} />
            {AGENTS.map((a) => {
              const mascot = AGENT_MASCOT[a] ?? 'lumi';
              const color = AGENT_COLORS[a];
              return (
                <FilterChip
                  key={a}
                  label={a}
                  mascot={mascot}
                  color={color}
                  active={agentFilter === a}
                  onPress={() => setAgentFilter(agentFilter === a ? null : a)}
                />
              );
            })}
          </ScrollView>
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={brand.mint} />
        ) : rows.length === 0 && classes.length === 0 ? (
          <View style={{ alignItems: 'center', paddingTop: 60, paddingHorizontal: 24 }}>
            <ArcadIcon name="empty-mailbox" size={120} />
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary, marginTop: 16 }}>Aún no hay actividad</Text>
            <Text style={{ fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 6 }}>
              Tus alumnos verán los agentes cuando inicien sesión.
            </Text>
          </View>
        ) : (
          <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 14 }}>
            {gradeGroups.map((gradeGroup) => {
              const totalActive = gradeGroup.sections.reduce((sum, s) => sum + s.students.length, 0);
              const hasClasses = gradeGroup.sections.length > 0;
              const isExpanded = expandedGrades.has(gradeGroup.grade);

              return (
                <View key={gradeGroup.grade} style={{ backgroundColor: colors.bgCard, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                  <TouchableOpacity
                    onPress={() => toggleGrade(gradeGroup.grade)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 10,
                      padding: 14,
                      borderBottomWidth: isExpanded && hasClasses ? 1 : 0,
                      borderBottomColor: colors.border,
                      backgroundColor: isExpanded ? brand.mintBg : colors.bgCardElevated,
                    }}
                  >
                    <View style={{
                      width: 38, height: 38, borderRadius: 19,
                      backgroundColor: isExpanded ? brand.mint + '33' : colors.bgCard,
                      alignItems: 'center', justifyContent: 'center',
                      borderWidth: 1.5, borderColor: isExpanded ? brand.mint : colors.border,
                    }}>
                      <Text style={{ color: isExpanded ? brand.mint : colors.textMuted, fontWeight: '900', fontSize: 13 }}>{gradeGroup.grade}°</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyBold, { fontSize: 16 }]}>Grado {gradeGroup.grade}°</Text>
                      <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]}>
                        {!hasClasses
                          ? 'Sin clases asignadas'
                          : totalActive === 0
                            ? `${gradeGroup.sections.length} ${gradeGroup.sections.length === 1 ? 'sección' : 'secciones'} · Sin actividad`
                            : `${totalActive} ${totalActive === 1 ? 'alumno activo' : 'alumnos activos'}`}
                      </Text>
                    </View>
                    {hasClasses ? (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: isExpanded ? brand.mint + '22' : colors.border }}>
                        <Text style={{ color: isExpanded ? brand.mint : colors.textMuted, fontSize: 10, fontWeight: '800' }}>{totalActive}</Text>
                      </View>
                    ) : (
                      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.border }}>
                        <Text style={{ color: colors.textMuted, fontSize: 10, fontWeight: '700' }}>PRÓXIMAMENTE</Text>
                      </View>
                    )}
                    {hasClasses ? <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} /> : null}
                  </TouchableOpacity>

                  {isExpanded && hasClasses && gradeGroup.sections.map((section, si) => (
                    <View key={section.sectionKey} style={{ borderBottomWidth: si < gradeGroup.sections.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                      <View style={{
                        flexDirection: 'row', alignItems: 'center', gap: 8,
                        paddingHorizontal: 14, paddingVertical: 10,
                        backgroundColor: colors.bg + 'AA',
                      }}>
                        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: brand.mint }} />
                        <Text style={[typography.captionBold, { fontSize: 12, color: brand.mint }]}>
                          {section.group_name ? `Grupo ${section.group_name}` : 'Sección'}
                        </Text>
                        <Text style={[typography.caption, { fontSize: 11 }]}>
                          · {section.students.length} {section.students.length === 1 ? 'alumno' : 'alumnos'}
                        </Text>
                      </View>

                      {section.students.length === 0 ? (
                        <View style={{ padding: 14, alignItems: 'center' }}>
                          <Text style={[typography.caption, { fontSize: 12 }]}>
                            Sin actividad{agentFilter ? ` con "${agentFilter}"` : ' reciente'}
                          </Text>
                        </View>
                      ) : (
                        <View style={{ padding: 10, gap: 8 }}>
                          {section.students.map((student) => {
                            const isStudentExpanded = expandedStudents.has(student.key);
                            const lastPrompt = student.prompts[0];
                            const mascot: MascotName = lastPrompt ? (AGENT_MASCOT[lastPrompt.agent] ?? 'notea') : 'notea';
                            const agentColor = lastPrompt ? (AGENT_COLORS[lastPrompt.agent] ?? brand.mint) : brand.mint;
                            return (
                              <View key={student.key} style={{ backgroundColor: colors.bgCardElevated, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
                                <TouchableOpacity
                                  onPress={() => toggleStudent(student.key)}
                                  style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 12 }}
                                >
                                  <View style={{ position: 'relative' }}>
                                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: agentColor + '22', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: agentColor + '55', overflow: 'hidden' }}>
                                      <ArcadIcon name={mascot} size={36} />
                                    </View>
                                    {lastPrompt ? (
                                      <View style={{ position: 'absolute', top: -2, right: -2, width: 12, height: 12, borderRadius: 6, backgroundColor: statusColor(lastPrompt.created_at), borderWidth: 2, borderColor: colors.bgCardElevated }} />
                                    ) : null}
                                  </View>
                                  <View style={{ flex: 1 }}>
                                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                      <Text style={[typography.bodyBold, { fontSize: 14 }]}>{student.nombre} {student.apellido}</Text>
                                      <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: brand.mint + '22' }}>
                                        <Text style={{ fontSize: 10, color: brand.mint, fontWeight: '800' }}>{student.prompts.length * 10} XP</Text>
                                      </View>
                                    </View>
                                    {lastPrompt ? (
                                      <Text style={[typography.caption, { fontSize: 11, marginTop: 3, color: agentColor, fontWeight: '700' }]}>
                                        {lastPrompt.agent}{lastPrompt.subject ? ` · ${lastPrompt.subject}` : ''}
                                      </Text>
                                    ) : null}
                                    {lastPrompt ? (
                                      <View style={{ marginTop: 6, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: colors.bgCard }}>
                                        <Text style={[typography.caption, { fontSize: 11, color: colors.textMuted }]} numberOfLines={1}>
                                          “{lastPrompt.prompt}”
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>
                                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                                    {lastPrompt ? <Text style={[typography.caption, { fontSize: 10 }]}>hace {timeAgo(lastPrompt.created_at)}</Text> : null}
                                    <Ionicons name={isStudentExpanded ? 'chevron-up' : 'chevron-down'} size={13} color={colors.textMuted} />
                                  </View>
                                </TouchableOpacity>
                                {isStudentExpanded && (
                                  <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                                    {student.prompts.map((p, i) => (
                                      <View key={p.id ?? i} style={{ padding: 12, borderBottomWidth: i < student.prompts.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                                          <View style={{ flexDirection: 'row', gap: 5 }}>
                                            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: (AGENT_COLORS[p.agent] ?? brand.mint) + '22' }}>
                                              <Text style={{ fontSize: 10, fontWeight: '800', color: AGENT_COLORS[p.agent] ?? brand.mint }}>{p.agent}</Text>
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

function FilterChip({
  label,
  mascot,
  color,
  active,
  onPress,
}: {
  label: string;
  mascot?: MascotName;
  color?: string;
  active: boolean;
  onPress: () => void;
}) {
  const accent = color ?? brand.mint;
  return (
    <TouchableOpacity
      onPress={onPress}
      style={{
        paddingHorizontal: 12, paddingVertical: 6,
        borderRadius: 999,
        flexDirection: 'row', alignItems: 'center', gap: 6,
        backgroundColor: active ? accent : colors.bgCard,
        borderWidth: 1, borderColor: active ? accent : colors.border,
      }}
    >
      {mascot ? <ArcadIcon name={mascot} size={18} /> : null}
      <Text style={{ color: active ? '#062017' : colors.textMuted, fontSize: 12, fontWeight: '800', textTransform: 'capitalize' }}>{label}</Text>
    </TouchableOpacity>
  );
}
