import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, typography } from '@/constants/theme';
import { teacher, type TrendsData, type ClassRow } from '@/lib/api';

const DAYS_OPTIONS = [7, 14, 30] as const;

const AGENT_COLORS: Record<string, string> = {
  explica: '#F59E0B',
  resumia: '#4ECDC4',
  destaca: '#FFD700',
  planifica: '#10B981',
  busca: '#60A5FA',
};

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica',
  resumia: 'ResumIA',
  destaca: 'Destaca',
  planifica: 'Planifica',
  busca: 'Busca',
};

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

interface Insight {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  text: string;
}

function generateInsights(data: TrendsData, days: number): Insight[] {
  const insights: Insight[] = [];

  const totalHourly = data.hourlyUsage.reduce((s, h) => s + h.count, 0);

  if (totalHourly > 0) {
    // After-school: 15h–20h
    const afterSchool = data.hourlyUsage
      .filter(h => { const hr = parseInt(h.hour); return hr >= 15 && hr <= 20; })
      .reduce((s, h) => s + h.count, 0);
    const afterSchoolPct = Math.round((afterSchool / totalHourly) * 100);

    // Night: 21h–23h + 0h–5h
    const night = data.hourlyUsage
      .filter(h => { const hr = parseInt(h.hour); return hr >= 21 || hr <= 5; })
      .reduce((s, h) => s + h.count, 0);
    const nightPct = Math.round((night / totalHourly) * 100);

    // Class hours: 7h–14h
    const classTime = data.hourlyUsage
      .filter(h => { const hr = parseInt(h.hour); return hr >= 7 && hr <= 14; })
      .reduce((s, h) => s + h.count, 0);
    const classTimePct = Math.round((classTime / totalHourly) * 100);

    if (afterSchoolPct >= 35) {
      insights.push({
        icon: 'home-outline',
        color: '#4ECDC4',
        text: `${afterSchoolPct}% de las consultas ocurren de 3–8 pm, fuera del horario de clase. Tus alumnos repasan en casa por iniciativa propia.`,
      });
    }
    if (nightPct >= 20) {
      insights.push({
        icon: 'moon-outline',
        color: '#60A5FA',
        text: `${nightPct}% de la actividad es de noche (9 pm en adelante). Considera si tus alumnos tienen tiempo suficiente para estudiar durante el día.`,
      });
    }
    if (classTimePct >= 50) {
      insights.push({
        icon: 'school-outline',
        color: '#10B981',
        text: `${classTimePct}% del uso ocurre en horario escolar (7–14h). Los alumnos integran la IA como apoyo dentro de clase.`,
      });
    }
  }

  // Weekend activity
  const totalDaily = data.dailyUsage.reduce((s, d) => s + d.count, 0);
  if (totalDaily > 0) {
    const weekendCount = data.dailyUsage
      .filter(d => { const day = new Date(d.day).getDay(); return day === 0 || day === 6; })
      .reduce((s, d) => s + d.count, 0);
    const weekendPct = Math.round((weekendCount / totalDaily) * 100);
    if (weekendPct >= 15) {
      insights.push({
        icon: 'calendar-outline',
        color: '#F59E0B',
        text: `${weekendPct}% de las consultas son en fin de semana. Tus alumnos usan ArcadIA para prepararse antes de la semana escolar.`,
      });
    }
  }

  // Top searched units/topics
  if (data.keywords.length >= 3) {
    const topTopics = data.keywords.slice(0, 3).map(k => `"${k.word}"`).join(', ');
    insights.push({
      icon: 'search-outline',
      color: '#A78BFA',
      text: `Las unidades más buscadas en los últimos ${days} días: ${topTopics}. Considera reforzar estas unidades en la próxima clase.`,
    });
  }

  // Agent pattern insight
  const topAgent = [...data.agentStats].sort((a, b) => b.count - a.count)[0]?.agent;
  const agentInsightMap: Record<string, Insight> = {
    busca: { icon: 'flash-outline', color: '#60A5FA', text: 'Busca es el agente más usado — tus alumnos buscan respuestas rápidas. Considera actividades que promuevan comprensión más profunda.' },
    resumia: { icon: 'document-text-outline', color: '#4ECDC4', text: 'ResumIA lidera el uso — tus alumnos crean resúmenes para estudiar. Buen indicador de autorregulación del aprendizaje.' },
    explica: { icon: 'bulb-outline', color: '#F59E0B', text: 'Explica es el favorito — tus alumnos piden explicaciones detalladas. Puede señalar temas que necesitan más refuerzo en clase.' },
    destaca: { icon: 'star-outline', color: '#FFD700', text: 'Destaca es el más solicitado — tus alumnos identifican puntos clave de forma activa. Señal de preparación para evaluaciones.' },
    planifica: { icon: 'calendar-outline', color: '#10B981', text: 'Planifica lidera el uso — tus alumnos organizan su tiempo de estudio de forma autónoma. Excelente hábito de estudio.' },
  };
  if (topAgent && agentInsightMap[topAgent]) {
    insights.push(agentInsightMap[topAgent]);
  }

  return insights;
}

const ALL_GRADES = [6, 7, 8];
const MONTH_NAMES = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

function fmtDate(d: Date) {
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
}

function CalendarModal({ visible, onClose, value, onSelect, maxDate }: {
  visible: boolean; onClose: () => void;
  value: Date; onSelect: (d: Date) => void; maxDate: Date;
}) {
  const [viewYear, setViewYear] = useState(value.getFullYear());
  const [viewMonth, setViewMonth] = useState(value.getMonth());

  useEffect(() => {
    if (visible) { setViewYear(value.getFullYear()); setViewMonth(value.getMonth()); }
  }, [visible]);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={{ flex: 1, backgroundColor: '#00000099', justifyContent: 'center', alignItems: 'center' }} onPress={onClose} activeOpacity={1}>
        <TouchableOpacity activeOpacity={1}>
          <View style={{ backgroundColor: colors.bgCard, borderRadius: 16, padding: 16, width: 300, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <TouchableOpacity onPress={prevMonth} style={{ padding: 8 }}>
                <Ionicons name="chevron-back" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <TouchableOpacity onPress={nextMonth} style={{ padding: 8 }}>
                <Ionicons name="chevron-forward" size={18} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', marginBottom: 6 }}>
              {['D','L','M','X','J','V','S'].map(d => (
                <Text key={d} style={{ flex: 1, textAlign: 'center', color: colors.textMuted, fontSize: 11, fontWeight: '600' }}>{d}</Text>
              ))}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {cells.map((day, i) => {
                if (!day) return <View key={`e-${i}`} style={{ width: '14.28%', aspectRatio: 1 }} />;
                const date = new Date(viewYear, viewMonth, day, 12);
                const isSelected = value.getFullYear() === viewYear && value.getMonth() === viewMonth && value.getDate() === day;
                const isDisabled = date > maxDate;
                return (
                  <TouchableOpacity key={day} disabled={isDisabled}
                    style={{ width: '14.28%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => { onSelect(date); onClose(); }}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: isSelected ? colors.accent : 'transparent' }}>
                      <Text style={{ color: isSelected ? '#000' : isDisabled ? colors.textMuted + '44' : colors.textPrimary, fontSize: 13, fontWeight: isSelected ? '700' : '400' }}>
                        {day}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

export default function Tendencias() {
  const router = useRouter();
  const [days, setDays] = useState<7 | 14 | 30>(7);
  const [customRange, setCustomRange] = useState(false);
  const [rangeStart, setRangeStart] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 29); d.setHours(0,0,0,0); return d; });
  const [rangeEnd, setRangeEnd] = useState(() => { const d = new Date(); d.setHours(23,59,59,0); return d; });
  const [pickerTarget, setPickerTarget] = useState<'start' | 'end' | null>(null);
  const [selectedGrade, setSelectedGrade] = useState<number | undefined>(undefined);
  const [data, setData] = useState<TrendsData | null>(null);
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedGrades, setExpandedGrades] = useState<Set<number>>(new Set([7]));

  const availableGrades = Array.from(new Set(classes.map((c) => c.grade))).sort();

  const toggleGrade = (g: number) => {
    setExpandedGrades((prev) => {
      const next = new Set(prev);
      if (next.has(g)) next.delete(g); else next.add(g);
      return next;
    });
  };

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const trendsParams = customRange
        ? { grade: selectedGrade, from: Math.floor(rangeStart.getTime() / 1000), to: Math.floor(rangeEnd.getTime() / 1000) }
        : { days, grade: selectedGrade };
      const [d, cls] = await Promise.all([
        teacher.trends(trendsParams),
        classes.length === 0 ? teacher.classes() : Promise.resolve(classes),
      ]);
      setData(d);
      if (classes.length === 0) setClasses(cls);
    } catch {}
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    load();
  }, [days, selectedGrade, customRange, rangeStart, rangeEnd]);

  const totalPrompts = data?.agentStats.reduce((s, r) => s + r.count, 0) ?? 0;
  const topSubject = data?.subjectStats[0]?.subject ?? '—';
  const topAgent = [...(data?.agentStats ?? [])].sort((a, b) => b.count - a.count)[0]?.agent ?? '—';

  const parseLocalDate = (day: string) => new Date(`${day}T12:00:00`);

  const mostActiveDay = (() => {
    if (!data?.dailyUsage.length) return '—';
    const sorted = [...data.dailyUsage].sort((a, b) => b.count - a.count);
    const top = sorted[0];
    if (!top) return '—';
    const date = parseLocalDate(top.day);
    return isNaN(date.getTime()) ? top.day : DAY_NAMES[date.getDay()];
  })();

  const dailyBarData = (() => {
    const buckets = DAY_NAMES.map((label, i) => ({ day: i, label, count: 0 }));
    (data?.dailyUsage ?? []).forEach(d => {
      const date = parseLocalDate(d.day);
      if (!isNaN(date.getTime())) buckets[date.getDay()].count += d.count;
    });
    return buckets;
  })();
  const maxDayCount = Math.max(...dailyBarData.map((d) => d.count), 1);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={colors.accent}
          />
        }
      >
        <Text style={[typography.screenTitle, { marginBottom: 4 }]}>Tendencias</Text>
        <Text style={[typography.caption, { marginBottom: 16 }]}>
          {customRange
            ? `${totalPrompts} prompts · ${fmtDate(rangeStart)} – ${fmtDate(rangeEnd)}`
            : `${totalPrompts} prompts en los últimos ${days} días`}
        </Text>

        {/* Time range filter */}
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          {DAYS_OPTIONS.map((d) => (
            <TouchableOpacity
              key={d}
              onPress={() => { setCustomRange(false); setDays(d); }}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: !customRange && days === d ? colors.accent : colors.bgCard,
                borderWidth: 1,
                borderColor: !customRange && days === d ? colors.accent : colors.border,
              }}
            >
              <Text style={{ color: !customRange && days === d ? '#000' : colors.textMuted, fontWeight: '700', fontSize: 13 }}>
                {d}d
              </Text>
            </TouchableOpacity>
          ))}
          <TouchableOpacity
            onPress={() => setCustomRange(true)}
            style={{
              paddingHorizontal: 16, paddingVertical: 8, borderRadius: 999,
              backgroundColor: customRange ? colors.accent : colors.bgCard,
              borderWidth: 1, borderColor: customRange ? colors.accent : colors.border,
            }}
          >
            <Text style={{ color: customRange ? '#000' : colors.textMuted, fontWeight: '700', fontSize: 13 }}>
              Rango
            </Text>
          </TouchableOpacity>
        </View>

        {/* Custom date range pickers */}
        {customRange && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <TouchableOpacity onPress={() => setPickerTarget('start')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Ionicons name="calendar-outline" size={14} color={colors.accent} />
              <View>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>Desde</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>{fmtDate(rangeStart)}</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setPickerTarget('end')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 }}>
              <Ionicons name="calendar-outline" size={14} color={colors.accent} />
              <View>
                <Text style={{ color: colors.textMuted, fontSize: 10 }}>Hasta</Text>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600' }}>{fmtDate(rangeEnd)}</Text>
              </View>
            </TouchableOpacity>
          </View>
        )}

        <CalendarModal
          visible={pickerTarget === 'start'}
          onClose={() => setPickerTarget(null)}
          value={rangeStart}
          maxDate={rangeEnd}
          onSelect={(d) => { setRangeStart(d); setPickerTarget(null); }}
        />
        <CalendarModal
          visible={pickerTarget === 'end'}
          onClose={() => setPickerTarget(null)}
          value={rangeEnd}
          maxDate={new Date()}
          onSelect={(d) => { const end = new Date(d); end.setHours(23,59,59,0); setRangeEnd(end); setPickerTarget(null); }}
        />

        {/* Grade filter */}
        {availableGrades.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
            <TouchableOpacity
              onPress={() => setSelectedGrade(undefined)}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 7,
                borderRadius: 999,
                backgroundColor:
                  selectedGrade === undefined ? colors.accent + '22' : colors.bgCard,
                borderWidth: 1,
                borderColor: selectedGrade === undefined ? colors.accent : colors.border,
              }}
            >
              <Text
                style={{
                  color: selectedGrade === undefined ? colors.accent : colors.textMuted,
                  fontWeight: '700',
                  fontSize: 13,
                }}
              >
                Todos los grados
              </Text>
            </TouchableOpacity>
            {availableGrades.map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setSelectedGrade(g)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 999,
                  backgroundColor: selectedGrade === g ? colors.accent + '22' : colors.bgCard,
                  borderWidth: 1,
                  borderColor: selectedGrade === g ? colors.accent : colors.border,
                }}
              >
                <Text
                  style={{
                    color: selectedGrade === g ? colors.accent : colors.textMuted,
                    fontWeight: '700',
                    fontSize: 13,
                  }}
                >
                  {g}°
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        {loading ? (
          <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
        ) : data ? (
          <>
            {/* Summary stat cards */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
              {[
                { label: 'Prompts', value: totalPrompts.toString(), color: colors.accent },
                {
                  label: 'Grado top',
                  value: data?.byGrade?.[0] ? `${data.byGrade[0].grade}°` : (topSubject.length > 9 ? topSubject.slice(0, 8) + '…' : topSubject),
                  color: colors.info,
                },
                { label: 'Día activo', value: mostActiveDay, color: colors.warning },
                {
                  label: 'Agente top',
                  value: AGENT_LABELS[topAgent] ?? topAgent,
                  color: AGENT_COLORS[topAgent] ?? colors.accent,
                },
              ].map((s) => (
                <View
                  key={s.label}
                  style={{
                    flex: 1,
                    backgroundColor: colors.bgCard,
                    padding: 10,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: colors.border,
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      color: s.color,
                      fontSize: 13,
                      fontWeight: '800',
                      textAlign: 'center',
                    }}
                    numberOfLines={1}
                  >
                    {s.value}
                  </Text>
                  <Text
                    style={[
                      typography.caption,
                      { marginTop: 3, textAlign: 'center', fontSize: 10 },
                    ]}
                  >
                    {s.label}
                  </Text>
                </View>
              ))}
            </View>

            {/* Auto insights */}
            {(() => {
              const insights = generateInsights(data, days);
              if (insights.length === 0) return null;
              return (
                <View
                  style={{
                    backgroundColor: colors.bgCard,
                    borderRadius: 12,
                    padding: 14,
                    borderWidth: 1,
                    borderColor: colors.border,
                    marginBottom: 16,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3 }}>
                    <Ionicons name="sparkles" size={14} color={colors.accent} />
                    <Text style={typography.bodyBold}>Insights automáticos</Text>
                  </View>
                  <Text style={[typography.caption, { marginBottom: 12 }]}>
                    Lo que hace tu grupo fuera del aula — basado en los datos reales
                  </Text>
                  <View style={{ gap: 10 }}>
                    {insights.map((ins, i) => (
                      <View
                        key={i}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'flex-start',
                          gap: 10,
                          backgroundColor: ins.color + '12',
                          borderRadius: 10,
                          padding: 10,
                          borderLeftWidth: 3,
                          borderLeftColor: ins.color,
                        }}
                      >
                        <Ionicons name={ins.icon} size={16} color={ins.color} style={{ marginTop: 1 }} />
                        <Text style={{ flex: 1, fontSize: 13, color: colors.textPrimary, lineHeight: 18 }}>
                          {ins.text}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              );
            })()}

            {/* Topic cloud — sized by frequency */}
            {data.keywords.length > 0 && (
              <View
                style={{
                  backgroundColor: colors.bgCard,
                  borderRadius: 12,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                  marginBottom: 16,
                }}
              >
                <Text style={[typography.bodyBold, { marginBottom: 3 }]}>
                  Temas más buscados
                </Text>
                <Text style={[typography.caption, { marginBottom: 12 }]}>
                  Unidades y conceptos más frecuentes en las consultas de tus alumnos
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {data.keywords.slice(0, 20).map((k, i) => {
                    const maxCount = data.keywords[0]?.count ?? 1;
                    const ratio = k.count / maxCount;
                    const fontSize = Math.round(10 + ratio * 6);
                    const isTop = i < 3;
                    return (
                      <View
                        key={k.word}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 5,
                          borderRadius: 999,
                          backgroundColor: isTop ? colors.accent + '22' : colors.bgCardElevated,
                          borderWidth: 1,
                          borderColor: isTop ? colors.accent : colors.border,
                        }}
                      >
                        <Text
                          style={{
                            color: isTop ? colors.accent : colors.textPrimary,
                            fontSize,
                            fontWeight: isTop ? '800' : '600',
                            opacity: 0.5 + ratio * 0.5,
                          }}
                        >
                          {k.word}{' '}
                          <Text
                            style={{
                              color: colors.textMuted,
                              fontWeight: '400',
                              fontSize: 10,
                            }}
                          >
                            {k.count}
                          </Text>
                        </Text>
                      </View>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Prompts by grade */}
            {(data.byGrade?.length ?? 0) > 0 && (
              <View
                style={{
                  backgroundColor: colors.bgCard,
                  borderRadius: 12,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                  marginBottom: 16,
                }}
              >
                <Text style={[typography.bodyBold, { marginBottom: 3 }]}>Actividad por grado</Text>
                <Text style={[typography.caption, { marginBottom: 12 }]}>
                  Cuántos prompts hizo cada grado en los últimos {days} días
                </Text>
                {(() => {
                  const gradeTotal = (data.byGrade ?? []).reduce((s, g) => s + g.count, 0);
                  const maxGradeCount = Math.max(...(data.byGrade ?? []).map((g) => g.count), 1);
                  return (data.byGrade ?? []).map((g) => {
                    const pct = (g.count / maxGradeCount) * 100;
                    const sharePct = gradeTotal > 0 ? Math.round((g.count / gradeTotal) * 100) : 0;
                    return (
                      <View key={g.grade} style={{ marginBottom: 12 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View style={{
                              width: 28, height: 28, borderRadius: 14,
                              backgroundColor: colors.accentBg,
                              alignItems: 'center', justifyContent: 'center',
                              borderWidth: 1, borderColor: colors.accent,
                            }}>
                              <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 11 }}>{g.grade}°</Text>
                            </View>
                            <Text style={[typography.bodyWhite, { fontSize: 13 }]}>Grado {g.grade}°</Text>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 14 }}>{g.count}</Text>
                            <Text style={[typography.caption, { fontSize: 10 }]}>{sharePct}% del total</Text>
                          </View>
                        </View>
                        <View style={{ height: 8, backgroundColor: colors.bgCardElevated, borderRadius: 4 }}>
                          <View style={{ height: 8, width: `${pct}%`, backgroundColor: colors.accent, borderRadius: 4 }} />
                        </View>
                      </View>
                    );
                  });
                })()}
              </View>
            )}

            {/* Temas por grado — accordion */}
            <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: 16 }}>
              <View style={{ padding: 14, paddingBottom: 10 }}>
                <Text style={[typography.bodyBold, { marginBottom: 2 }]}>Temas más preguntados</Text>
                <Text style={typography.caption}>Por grado — toca para ver libros</Text>
              </View>
              {ALL_GRADES.map((g, gi) => {
                const gradeSubjects = (data.subjectStatsByGrade ?? [])
                  .filter((s) => s.grade === g)
                  .sort((a, b) => b.count - a.count);
                const gradeTotal = gradeSubjects.reduce((sum, s) => sum + s.count, 0);
                const isExpanded = expandedGrades.has(g);
                const isLast = gi === ALL_GRADES.length - 1;
                return (
                  <View key={g} style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                    {/* Grade row — tappable */}
                    <TouchableOpacity
                      onPress={() => toggleGrade(g)}
                      style={{
                        flexDirection: 'row', alignItems: 'center', gap: 10,
                        paddingHorizontal: 14, paddingVertical: 12,
                        backgroundColor: isExpanded ? colors.accentBg : 'transparent',
                      }}
                    >
                      <View style={{
                        width: 30, height: 30, borderRadius: 15,
                        backgroundColor: isExpanded ? colors.accent + '33' : colors.bgCardElevated,
                        alignItems: 'center', justifyContent: 'center',
                        borderWidth: 1, borderColor: isExpanded ? colors.accent : colors.border,
                      }}>
                        <Text style={{ color: isExpanded ? colors.accent : colors.textMuted, fontWeight: '900', fontSize: 11 }}>{g}°</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[typography.bodyWhite, { fontSize: 14 }]}>Grado {g}°</Text>
                        <Text style={[typography.caption, { fontSize: 11, marginTop: 1 }]}>
                          {gradeTotal === 0 ? 'Sin actividad en este período' : `${gradeTotal} consultas · ${gradeSubjects.length} ${gradeSubjects.length === 1 ? 'libro' : 'libros'}`}
                        </Text>
                      </View>
                      {gradeTotal > 0 && (
                        <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 14, marginRight: 4 }}>{gradeTotal}</Text>
                      )}
                      <Ionicons name={isExpanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
                    </TouchableOpacity>

                    {/* Expanded: subject list */}
                    {isExpanded && (
                      <View style={{ paddingHorizontal: 14, paddingBottom: 12, paddingTop: 4 }}>
                        {gradeSubjects.length === 0 ? (
                          <Text style={[typography.caption, { textAlign: 'center', paddingVertical: 8 }]}>Sin datos para este período</Text>
                        ) : (
                          gradeSubjects.slice(0, 8).map((r, i) => {
                            const maxCount = gradeSubjects[0]?.count ?? 1;
                            const pct = (r.count / maxCount) * 100;
                            return (
                              <View key={r.subject} style={{ marginBottom: 10 }}>
                                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                                    <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '800', minWidth: 18 }}>#{i + 1}</Text>
                                    <Text style={[typography.caption, { flex: 1 }]} numberOfLines={1}>{r.subject || 'Sin materia'}</Text>
                                  </View>
                                  <Text style={[typography.captionBold, { color: colors.accent, marginLeft: 8 }]}>{r.count}</Text>
                                </View>
                                <View style={{ height: 5, backgroundColor: colors.bgCardElevated, borderRadius: 3 }}>
                                  <View style={{ height: 5, width: `${pct}%`, backgroundColor: colors.info, borderRadius: 3 }} />
                                </View>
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

            {/* Day of week activity */}
            <View
              style={{
                backgroundColor: colors.bgCard,
                borderRadius: 12,
                padding: 14,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 16,
              }}
            >
              <Text style={[typography.bodyBold, { marginBottom: 3 }]}>
                Días más activos
              </Text>
              <Text style={[typography.caption, { marginBottom: 14 }]}>
                ¿Cuándo usan más la app tus alumnos?
              </Text>
              <View
                style={{
                  flexDirection: 'row',
                  gap: dailyBarData.length > 14 ? 2 : 4,
                  alignItems: 'flex-end',
                  height: 80,
                }}
              >
                {(() => {
                  const BAR_COLORS = ['#00D1B2','#60A5FA','#F59E0B','#A78BFA','#F472B6','#34D399','#FB923C','#38BDF8','#FACC15','#4ADE80'];
                  return dailyBarData.map((d, idx) => {
                    const BAR_AREA = 56;
                    const minBarH = 10;
                    const barH = d.count > 0
                      ? Math.max(Math.round((d.count / maxDayCount) * BAR_AREA), minBarH)
                      : 0;
                    const isTop = d.count === maxDayCount && d.count > 0;
                    const barColor = BAR_COLORS[idx % BAR_COLORS.length];
                    return (
                      <View
                        key={d.day}
                        style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}
                      >
                        {d.count > 0 && (
                          <Text style={{ color: barColor, fontSize: 8, fontWeight: '700', marginBottom: 2 }}>
                            {d.count}
                          </Text>
                        )}
                        <View
                          style={{
                            width: '100%',
                            height: barH,
                            backgroundColor: barColor,
                            borderRadius: 3,
                            opacity: d.count === 0 ? 0.12 : isTop ? 1 : 0.8,
                          }}
                        />
                        <Text style={{ color: d.count > 0 ? barColor : colors.textMuted, fontSize: 9, fontWeight: isTop ? '700' : '500', marginTop: 4 }}>
                          {d.label}
                        </Text>
                      </View>
                    );
                  });
                })()}
              </View>
            </View>

            {/* Hourly usage */}
            {data.hourlyUsage.length > 0 && (
              <View
                style={{
                  backgroundColor: colors.bgCard,
                  borderRadius: 12,
                  padding: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                  marginBottom: 16,
                }}
              >
                <Text style={[typography.bodyBold, { marginBottom: 3 }]}>
                  Horario pico de uso
                </Text>
                <Text style={[typography.caption, { marginBottom: 14 }]}>
                  Actividad hora por hora (promedio)
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    height: 60,
                    gap: 2,
                  }}
                >
                  {Array.from({ length: 24 }, (_, h) => {
                    const found = data.hourlyUsage.find(
                      (x) => parseInt(x.hour) === h,
                    );
                    const maxH = Math.max(
                      ...data.hourlyUsage.map((x) => x.count),
                      1,
                    );
                    const pct = found ? (found.count / maxH) * 100 : 0;
                    const isPeak =
                      found && found.count === maxH && maxH > 0;
                    return (
                      <View
                        key={h}
                        style={{ flex: 1, justifyContent: 'flex-end' }}
                      >
                        <View
                          style={{
                            height: `${Math.max(pct, 2)}%`,
                            backgroundColor: isPeak
                              ? colors.warning
                              : pct > 0
                                ? colors.accent
                                : colors.bgCardElevated,
                            borderRadius: 2,
                          }}
                        />
                      </View>
                    );
                  })}
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    marginTop: 5,
                  }}
                >
                  <Text style={[typography.caption, { fontSize: 10 }]}>00h</Text>
                  <Text style={[typography.caption, { fontSize: 10 }]}>12h</Text>
                  <Text style={[typography.caption, { fontSize: 10 }]}>23h</Text>
                </View>
              </View>
            )}

            {/* Agent distribution */}
            <View
              style={{
                backgroundColor: colors.bgCard,
                borderRadius: 12,
                padding: 14,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 20,
              }}
            >
              <Text style={[typography.bodyBold, { marginBottom: 3 }]}>
                Uso por agente
              </Text>
              <Text style={[typography.caption, { marginBottom: 12 }]}>
                Qué herramienta eligen más tus alumnos
              </Text>
              {[...data.agentStats]
                .sort((a, b) => b.count - a.count)
                .map((r) => {
                  const pct =
                    totalPrompts > 0 ? (r.count / totalPrompts) * 100 : 0;
                  return (
                    <View key={r.agent} style={{ marginBottom: 10 }}>
                      <View
                        style={{
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          marginBottom: 4,
                        }}
                      >
                        <Text
                          style={[
                            typography.caption,
                            {
                              fontWeight: '700',
                              color:
                                AGENT_COLORS[r.agent] ?? colors.accent,
                            },
                          ]}
                        >
                          {AGENT_LABELS[r.agent] ?? r.agent}
                        </Text>
                        <Text style={typography.caption}>
                          {r.count} ({pct.toFixed(0)}%)
                        </Text>
                      </View>
                      <View
                        style={{
                          height: 6,
                          backgroundColor: colors.bgCardElevated,
                          borderRadius: 3,
                        }}
                      >
                        <View
                          style={{
                            height: 6,
                            width: `${pct}%`,
                            backgroundColor:
                              AGENT_COLORS[r.agent] ?? colors.accent,
                            borderRadius: 3,
                          }}
                        />
                      </View>
                    </View>
                  );
                })}
            </View>

          </>
        ) : (
          <Text style={typography.caption}>Sin datos disponibles</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
