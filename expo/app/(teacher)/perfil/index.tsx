import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  ActivityIndicator, ScrollView, Text, TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LogOut } from 'lucide-react-native';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { teacher, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { WeeklyScheduleCalendar, type ScheduleClassRow } from '@/components/WeeklyScheduleCalendar';
import { ClassNotesModal } from '@/components/ClassNotesModal';


// ── Main screen ───────────────────────────────────────────────────────────

export default function TeacherPerfil() {
  const { t: lt } = useLang();
  const { user, logout } = useAuth();
  const router = useRouter();
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);
  const [notesCls, setNotesCls] = useState<ScheduleClassRow | null>(null);
  const [notesDate, setNotesDate] = useState<Date>(new Date());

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
          <WeeklyScheduleCalendar
          classes={classes}
          lt={lt}
          onClassPress={(cls, date) => { setNotesCls(cls); setNotesDate(date); }}
        />
        )}

        {/* Quick actions */}
        <Text style={[typography.captionBold, { marginBottom: 10, fontSize: 13 }]}>Acceso rápido</Text>
        {[
          { icon: 'help-circle-outline' as const, label: 'Crear Quiz', desc: 'Genera y publica un examen de opción múltiple para tu clase', color: colors.info, route: '/(teacher)/quiz' },
          { icon: 'create-outline' as const, label: 'Crear Tarea', desc: 'Describe qué quieres y la IA genera preguntas e instrucciones', color: colors.warning, route: '/(teacher)/tareas/nueva' },
          { icon: 'ribbon-outline' as const, label: 'Calificar Trabajo', desc: 'Evalúa entregas con IA, publica notas y exporta el reporte en CSV', color: colors.success, route: '/(teacher)/calificar' },
          { icon: 'print-outline' as const, label: 'Generar examen PDF', desc: 'Crea y descarga exámenes, tareas o quizzes imprimibles sin publicarlos en Arcadia', color: '#7C3AED', route: '/(teacher)/exportar' },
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

      {notesCls && (
        <ClassNotesModal
          visible={!!notesCls}
          onClose={() => setNotesCls(null)}
          cls={notesCls}
          initialDate={notesDate}
        />
      )}
    </View>
  );
}
