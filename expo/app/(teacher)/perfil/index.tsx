import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator, ScrollView, Text, TouchableOpacity,
  View, useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LogOut } from 'lucide-react-native';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { teacher, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

// ── Constants ─────────────────────────────────────────────────────────────

const GRADE_COLOR: Record<number, string> = {
  6: '#F59E0B',
  7: '#10B981',
  8: '#6366F1',
};
const DAY_ABR = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const MONTHS_SHORT = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const TIME_COL_W = 50;
const PPH = 72; // pixels per hour

// ── Helpers ───────────────────────────────────────────────────────────────

function toMin(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + (m || 0);
}

function fmt12(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${h12}:${String(m).padStart(2, '0')}${ampm}`;
}

function fmtHour(h: number): string {
  if (h === 0 || h === 24) return '12am';
  if (h === 12) return '12pm';
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

function getWeekDates(offset = 0): Date[] {
  const today = new Date();
  const dow = today.getDay();
  const monday = new Date(today);
  monday.setDate(today.getDate() + (dow === 0 ? -6 : 1 - dow) + offset * 7);
  return Array.from({ length: 5 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
}

// ── Calendar component ────────────────────────────────────────────────────

function CalendarView({ classes, lt }: { classes: ClassRow[]; lt: (key: string) => string }) {
  const { width: screenW } = useWindowDimensions();
  const [weekOffset, setWeekOffset] = useState(0);
  // Calendar adapts to whatever width its parent gives it (not the full window),
  // so wrapping it in a max-width centered column works on wide web layouts.
  const [containerWidth, setContainerWidth] = useState(screenW);

  const scheduled = classes.filter(c => c.day_of_week != null && c.start_time != null);
  const weekDates = getWeekDates(weekOffset);
  const today = new Date();
  const isCurrentWeek = weekOffset === 0;

  // Week range label
  const ws = weekDates[0];
  const we = weekDates[4];
  const weekLabel = ws.getMonth() === we.getMonth()
    ? `${ws.getDate()}–${we.getDate()} ${MONTHS[ws.getMonth()]} ${ws.getFullYear()}`
    : `${ws.getDate()} ${MONTHS_SHORT[ws.getMonth()]} – ${we.getDate()} ${MONTHS_SHORT[we.getMonth()]} ${ws.getFullYear()}`;

  // Time range
  let minHour = 8, maxHour = 14;
  if (scheduled.length > 0) {
    const startMins = scheduled.map(c => toMin(c.start_time!));
    const endMins = scheduled.map(c => c.end_time ? toMin(c.end_time) : toMin(c.start_time!) + 60);
    minHour = Math.max(0, Math.floor(Math.min(...startMins) / 60));
    maxHour = Math.min(23, Math.ceil(Math.max(...endMins) / 60));
  }
  // Ensure at least a 4-hour window
  if (maxHour - minHour < 4) maxHour = minHour + 4;

  const hours = Array.from({ length: maxHour - minHour + 1 }, (_, i) => minHour + i);
  const gridH = (maxHour - minHour) * PPH + 16;
  const colW = Math.max(60, (containerWidth - TIME_COL_W) / 5);

  // Current time
  const nowMins = today.getHours() * 60 + today.getMinutes();
  const showNow = isCurrentWeek && nowMins >= minHour * 60 && nowMins <= maxHour * 60;
  const nowTop = ((nowMins - minHour * 60) / 60) * PPH;

  if (scheduled.length === 0) {
    return (
      <View
        onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
        style={{
          backgroundColor: colors.bgCard, borderRadius: 16, padding: 32,
          borderWidth: 1, borderColor: colors.border, alignItems: 'center', marginBottom: 20,
        }}>
        <Ionicons name="calendar-outline" size={36} color={colors.textMuted} style={{ marginBottom: 10 }} />
        <Text style={[typography.bodyBold, { textAlign: 'center', marginBottom: 4 }]}>Sin horario asignado</Text>
        <Text style={[typography.caption, { textAlign: 'center', lineHeight: 18 }]}>
          El administrador puede asignar días y horas{'\n'}a tus clases desde el panel de Clases.
        </Text>
      </View>
    );
  }

  return (
    <View
      onLayout={(e) => setContainerWidth(e.nativeEvent.layout.width)}
      style={{ marginBottom: 24 }}
    >
      {/* Navigation bar */}
      <View style={{
        flexDirection: 'row', alignItems: 'center',
        backgroundColor: colors.bgCard, borderRadius: 12,
        borderWidth: 1, borderColor: colors.border,
        paddingVertical: 10, paddingHorizontal: 12,
        marginBottom: 10, gap: 8,
      }}>
        <TouchableOpacity
          onPress={() => setWeekOffset(v => v - 1)}
          style={{
            width: 32, height: 32, borderRadius: 8,
            backgroundColor: colors.bgCardElevated,
            borderWidth: 1, borderColor: colors.border,
            alignItems: 'center', justifyContent: 'center',
          }}>
          <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
        </TouchableOpacity>

        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary }}>
            {weekLabel}
          </Text>
        </View>

        {!isCurrentWeek && (
          <TouchableOpacity
            onPress={() => setWeekOffset(0)}
            style={{
              paddingHorizontal: 10, paddingVertical: 5,
              borderRadius: 8, backgroundColor: colors.accentBg,
              borderWidth: 1, borderColor: colors.accent + '44',
            }}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>Hoy</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          onPress={() => setWeekOffset(v => v + 1)}
          style={{
            width: 32, height: 32, borderRadius: 8,
            backgroundColor: colors.bgCardElevated,
            borderWidth: 1, borderColor: colors.border,
            alignItems: 'center', justifyContent: 'center',
          }}>
          <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Calendar card */}
      <View style={{
        backgroundColor: colors.bgCard,
        borderRadius: 16,
        borderWidth: 1, borderColor: colors.border,
        overflow: 'hidden',
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
        elevation: 2,
      }}>
        {/* Day header row */}
        <View style={{
          flexDirection: 'row',
          borderBottomWidth: 1, borderBottomColor: colors.border,
          backgroundColor: colors.bgCardElevated,
        }}>
          <View style={{ width: TIME_COL_W }} />
          {weekDates.map((date, i) => {
            const isToday = date.toDateString() === today.toDateString();
            const hasCls = scheduled.some(c => c.day_of_week === i + 1);
            return (
              <View key={i} style={{
                width: colW, alignItems: 'center',
                paddingVertical: 10,
                borderLeftWidth: 1, borderLeftColor: colors.border + '40',
              }}>
                <Text style={{
                  fontSize: 10, fontWeight: '700',
                  letterSpacing: 1, textTransform: 'uppercase',
                  color: isToday ? colors.accent : colors.textMuted,
                  marginBottom: 5,
                }}>
                  {DAY_ABR[i]}
                </Text>
                <View style={{
                  width: 28, height: 28, borderRadius: 14,
                  backgroundColor: isToday ? colors.accent : 'transparent',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Text style={{
                    fontSize: 15, fontWeight: '800',
                    color: isToday ? '#fff' : hasCls ? colors.textPrimary : colors.textMuted,
                  }}>
                    {date.getDate()}
                  </Text>
                </View>
                {hasCls && !isToday && (
                  <View style={{
                    width: 4, height: 4, borderRadius: 2,
                    backgroundColor: colors.accent,
                    marginTop: 3,
                  }} />
                )}
              </View>
            );
          })}
        </View>

        {/* Time grid */}
        <ScrollView
          style={{ maxHeight: 340 }}
          showsVerticalScrollIndicator={false}
          nestedScrollEnabled
        >
          <View style={{ flexDirection: 'row', height: gridH }}>

            {/* Time labels */}
            <View style={{ width: TIME_COL_W, borderRightWidth: 1, borderRightColor: colors.border + '40' }}>
              {hours.map((h, i) => (
                i > 0 ? (
                  <View key={h} style={{
                    position: 'absolute',
                    top: i * PPH - 8,
                    right: 8, left: 4,
                    alignItems: 'flex-end',
                  }}>
                    <Text style={{
                      fontSize: 10, fontWeight: '600',
                      color: colors.textMuted,
                      letterSpacing: 0.3,
                    }}>
                      {fmtHour(h)}
                    </Text>
                  </View>
                ) : null
              ))}
            </View>

            {/* Day columns */}
            {[1, 2, 3, 4, 5].map((dayNum, dayIdx) => {
              const date = weekDates[dayIdx];
              const isToday = date.toDateString() === today.toDateString();
              const dayClasses = scheduled.filter(c => c.day_of_week === dayNum);

              return (
                <View key={dayNum} style={{
                  width: colW, position: 'relative',
                  borderLeftWidth: 1, borderLeftColor: colors.border + '35',
                }}>
                  {/* Today tint */}
                  {isToday && (
                    <View style={{
                      position: 'absolute', top: 0, bottom: 0, left: 0, right: 0,
                      backgroundColor: colors.accent + '06',
                    }} />
                  )}

                  {/* Hour lines */}
                  {hours.map((_, i) => (
                    i > 0 ? (
                      <View key={i} style={{
                        position: 'absolute',
                        top: i * PPH, left: 0, right: 0,
                        height: 1,
                        backgroundColor: colors.border + '50',
                      }} />
                    ) : null
                  ))}

                  {/* Half-hour lines */}
                  {hours.map((_, i) => (
                    <View key={`hh${i}`} style={{
                      position: 'absolute',
                      top: i * PPH + PPH / 2, left: 6, right: 0,
                      height: 1,
                      backgroundColor: colors.border + '28',
                    }} />
                  ))}

                  {/* Now line */}
                  {isToday && showNow && (
                    <>
                      <View style={{
                        position: 'absolute',
                        top: nowTop, left: -1, right: 0,
                        height: 1.5,
                        backgroundColor: '#EF4444',
                        zIndex: 20,
                      }} />
                      <View style={{
                        position: 'absolute',
                        top: nowTop - 3.5, left: -4,
                        width: 8, height: 8, borderRadius: 4,
                        backgroundColor: '#EF4444',
                        zIndex: 20,
                      }} />
                    </>
                  )}

                  {/* Event cards */}
                  {dayClasses.map(cls => {
                    const startMin = toMin(cls.start_time!);
                    const endMin = cls.end_time ? toMin(cls.end_time) : startMin + 60;
                    const top = ((startMin - minHour * 60) / 60) * PPH + 2;
                    const height = Math.max(24, ((endMin - startMin) / 60) * PPH - 4);
                    const color = GRADE_COLOR[cls.grade] ?? colors.accent;

                    return (
                      <View key={cls.id} style={{
                        position: 'absolute',
                        top, left: 3, right: 3, height,
                        backgroundColor: color + '18',
                        borderRadius: 7,
                        borderLeftWidth: 3,
                        borderLeftColor: color,
                        borderTopColor: color + '30',
                        borderTopWidth: 1,
                        borderRightColor: color + '20',
                        borderRightWidth: 1,
                        borderBottomColor: color + '20',
                        borderBottomWidth: 1,
                        paddingHorizontal: 5,
                        paddingTop: 4,
                        overflow: 'hidden',
                      }}>
                        <Text style={{
                          fontSize: 10, fontWeight: '800',
                          color, lineHeight: 14,
                          letterSpacing: 0.1,
                        }} numberOfLines={height > 50 ? 2 : 1}>
                          {cls.subject}
                        </Text>
                        {height > 40 && (
                          <Text style={{
                            fontSize: 9, fontWeight: '500',
                            color: colors.textMuted,
                            marginTop: 2, lineHeight: 12,
                          }}>
                            {gradeFullSecundariaLine(cls.grade, lt)} · Gr. {cls.group_name}
                          </Text>
                        )}
                        {height > 56 && cls.start_time && (
                          <Text style={{
                            fontSize: 9, fontWeight: '600',
                            color: color + 'BB',
                            marginTop: 1,
                          }}>
                            {fmt12(cls.start_time)}{cls.end_time ? `–${fmt12(cls.end_time)}` : ''}
                          </Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              );
            })}
          </View>
        </ScrollView>
      </View>

      {/* Legend */}
      <View style={{ flexDirection: 'row', gap: 14, marginTop: 10, justifyContent: 'flex-end', alignItems: 'center' }}>
        {showNow && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 12, height: 2, backgroundColor: '#EF4444', borderRadius: 1 }} />
            <Text style={[typography.caption, { fontSize: 10, color: colors.textMuted }]}>Ahora</Text>
          </View>
        )}
        {Object.entries(GRADE_COLOR).map(([g, color]) => (
          <View key={g} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: 140 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
            <Text style={[typography.caption, { fontSize: 10, flex: 1 }]} numberOfLines={2}>{gradeFullSecundariaLine(Number(g), lt)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────

export default function TeacherPerfil() {
  const { t: lt } = useLang();
  const { user, logout } = useAuth();
  const router = useRouter();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    (async () => {
      try { setClasses(await teacher.classes()); } catch {}
      setLoadingStats(false);
    })();
  }, []);

  const totalStudents = classes.reduce((s, c) => s + c.student_count, 0);
  const initials = `${user?.nombre ?? 'D'} ${user?.apellido ?? ''}`
    .trim().split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Perfil" />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>

        {/* Content column — centered with max width on wide screens (web). */}
        <View style={{ width: '100%', maxWidth: 880, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 16 }}>

        {/* Avatar + name */}
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <View style={{
            width: 90, height: 90, borderRadius: 45,
            backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center',
            borderWidth: 2, borderColor: colors.accent,
          }}>
            <Text style={{ color: colors.accent, fontSize: 30, fontWeight: '900' }}>{initials}</Text>
          </View>
          <Text style={[typography.agentName, { marginTop: 14 }]}>
            Prof. {user ? `${user.nombre} ${user.apellido}` : 'Docente'}
          </Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>{user?.schoolName ?? 'Escuela'}</Text>
        </View>

        {/* Stats */}
        {loadingStats ? (
          <View style={{ height: 68, alignItems: 'center', justifyContent: 'center', marginBottom: 20 }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, marginBottom: 24 }}>
            {[
              { l: 'Grupos', v: classes.length.toString() },
              { l: 'Alumnos', v: totalStudents.toString() },
            ].map(s => (
              <View key={s.l} style={{
                flex: 1, backgroundColor: colors.bgCard, padding: 12,
                borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border,
              }}>
                <Text style={[typography.bodyBold, { fontSize: 20, color: colors.textPrimary }]}>{s.v}</Text>
                <Text style={[typography.caption, { marginTop: 3, fontSize: 11 }]}>{s.l}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Calendar */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <Text style={[typography.captionBold, { fontSize: 13 }]}>Horario semanal</Text>
        </View>
        {loadingStats ? (
          <ActivityIndicator color={colors.accent} style={{ marginBottom: 20 }} />
        ) : (
          <CalendarView classes={classes} lt={lt} />
        )}

        {/* Quick actions */}
        <Text style={[typography.captionBold, { marginBottom: 10, fontSize: 13 }]}>Acceso rápido</Text>
        {[
          { icon: 'bulb-outline' as const, label: 'Conceptos clave', desc: 'Define los conceptos por materia y grado', color: colors.warning, route: '/(teacher)/conceptos' },
          { icon: 'document-text-outline' as const, label: 'Crear quiz / tarea', desc: 'Genera preguntas con IA sobre cualquier tema', color: colors.info, route: '/(teacher)/quiz' },
        ].map(a => (
          <TouchableOpacity key={a.label} onPress={() => router.push(a.route as never)} style={{
            backgroundColor: colors.bgCard, borderRadius: 12, padding: 14,
            flexDirection: 'row', alignItems: 'center', gap: 12,
            borderWidth: 1, borderColor: colors.border, marginBottom: 10,
          }}>
            <View style={{
              width: 40, height: 40, borderRadius: 10,
              backgroundColor: a.color + '22', alignItems: 'center', justifyContent: 'center',
              borderWidth: 1, borderColor: a.color + '44',
            }}>
              <Ionicons name={a.icon} size={20} color={a.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyBold}>{a.label}</Text>
              <Text style={[typography.caption, { marginTop: 2 }]}>{a.desc}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ))}

        {/* Logout — compact pill, centered (matches student profile) */}
        <View style={{ paddingHorizontal: 16, paddingVertical: 20, alignItems: 'center' }}>
          <TouchableOpacity
            onPress={async () => { await logout(); router.replace('/(auth)/welcome'); }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              paddingVertical: 10,
              paddingHorizontal: 20,
              borderRadius: 999,
              borderWidth: 1.5,
              backgroundColor: '#FEF2F2',
              borderColor: colors.danger,
            }}
          >
            <LogOut size={18} color={colors.danger} strokeWidth={2} />
            <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 13 }}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>

        </View>{/* end content column */}
      </ScrollView>
    </View>
  );
}
