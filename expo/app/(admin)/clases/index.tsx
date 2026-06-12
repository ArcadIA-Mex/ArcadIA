import { Trash2, Plus, Clock, ChevronDown, ChevronUp, Calendar } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Modal, Platform, ScrollView, Text,
  TextInput, TouchableOpacity, View,
} from 'react-native';
import { confirmAction } from '@/lib/alert';
import { TopBar } from '@/components/TopBar';
import { ErrorCard } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { admin, type AdminClass, type AdminUser } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const GRADES = [6, 7, 8, 10, 11, 12];
const SUBJECTS_SEC = [
  'Saberes y Pensamiento Científico',
  'Lenguajes',
  'Múltiples Lenguajes',
  'Ética, Naturaleza y Sociedades',
  'De lo Humano y lo Comunitario',
  'Nuestro Libro de Proyectos',
  'Projects and Readings',
  'Matemáticas',
  'Historia',
  'Geografía',
];
const SUBJECTS_PREP = [
  'Matemáticas', 'Física', 'Química', 'Biología', 'Ecología',
  'Taller de Lectura y Redacción', 'Literatura', 'Inglés',
  'Historia de México', 'Historia Universal', 'Ciencias Sociales',
  'Filosofía y Ética', 'Economía', 'Derecho', 'Informática',
  'Metodología de la Investigación', 'Ciencias de la Salud',
  'Cálculo', 'Estadística y Probabilidad', 'Desarrollo Comunitario',
];

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie'];
const DAY_NAMES = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie'];

const GRADE_COLORS: Record<number, { bg: string; border: string; text: string; accent: string }> = {
  6:  { bg: '#DBEAFE', border: '#3B82F6', text: '#1D4ED8', accent: '#F59E0B' },
  7:  { bg: '#DCFCE7', border: '#10B981', text: '#065F46', accent: '#10B981' },
  8:  { bg: '#EDE9FE', border: '#7C3AED', text: '#5B21B6', accent: '#6366F1' },
  10: { bg: '#EEF2FF', border: '#4F46E5', text: '#3730A3', accent: '#4F46E5' },
  11: { bg: '#E0F2FE', border: '#0369A1', text: '#075985', accent: '#0369A1' },
  12: { bg: '#CCFBF1', border: '#0F766E', text: '#0F5F58', accent: '#0F766E' },
};

// ── Drum-roll wheel picker ──────────────────────────────────────────────────

const ITEM_H = 46;
const VISIBLE = 5;

function WheelPicker({
  items, value, onChange, width = 70,
}: { items: string[]; value: string; onChange: (v: string) => void; width?: number }) {
  const ref = useRef<ScrollView>(null);
  const [localIdx, setLocalIdx] = useState(() => Math.max(0, items.indexOf(value)));

  useEffect(() => {
    const idx = Math.max(0, items.indexOf(value));
    setLocalIdx(idx);
    setTimeout(() => ref.current?.scrollTo({ y: idx * ITEM_H, animated: false }), 60);
  }, []);

  const idxFromY = (y: number) =>
    Math.max(0, Math.min(items.length - 1, Math.round(y / ITEM_H)));

  // Update highlight in real-time while scrolling
  const handleScroll = (e: any) => {
    const i = idxFromY(e.nativeEvent.contentOffset.y);
    if (i !== localIdx) setLocalIdx(i);
  };

  const commit = (e: any) => {
    const i = idxFromY(e.nativeEvent.contentOffset.y);
    setLocalIdx(i);
    onChange(items[i]);
  };

  return (
    <View style={{ width, height: ITEM_H * VISIBLE }}>
      <ScrollView
        ref={ref}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_H}
        decelerationRate={Platform.OS === 'ios' ? 'fast' : 0.85}
        contentContainerStyle={{ paddingVertical: ITEM_H * 2 }}
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onMomentumScrollEnd={commit}
        onScrollEndDrag={commit}
      >
        {items.map((item, i) => {
          const dist = Math.abs(i - localIdx);
          return (
            <TouchableOpacity
              key={item + i}
              onPress={() => {
                setLocalIdx(i);
                onChange(items[i]);
                ref.current?.scrollTo({ y: i * ITEM_H, animated: true });
              }}
              style={{ height: ITEM_H, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text style={{
                fontSize: dist === 0 ? 17 : 14,
                fontWeight: dist === 0 ? '700' : '400',
                color: dist === 0 ? colors.textPrimary : colors.textMuted,
                opacity: dist === 0 ? 1 : dist === 1 ? 0.65 : dist === 2 ? 0.4 : 0.2,
              }}>
                {item}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

// ── Time picker modal ───────────────────────────────────────────────────────

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const AMPM = ['AM', 'PM'];

function parse12(time: string) {
  const [hStr, mStr] = (time || '08:00').split(':');
  const h24 = parseInt(hStr) || 8;
  const m = parseInt(mStr) || 0;
  return {
    hour: String(h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24),
    minute: String(m).padStart(2, '0'),
    ampm: h24 >= 12 ? 'PM' : 'AM',
  };
}

function to24(hour: string, ampm: string): string {
  const h = parseInt(hour);
  const h24 = ampm === 'PM' ? (h === 12 ? 12 : h + 12) : (h === 12 ? 0 : h);
  return String(h24).padStart(2, '0');
}

function TimePickerModal({ value, onConfirm, onClose }: {
  value: string; onConfirm: (t: string) => void; onClose: () => void;
}) {
  const init = parse12(value);
  const [hour, setHour] = useState(init.hour);
  const [minute, setMinute] = useState(init.minute);
  const [ampm, setAmpm] = useState(init.ampm);

  const display = `${hour}:${minute} ${ampm}`;

  const setNow = () => {
    const now = new Date();
    const h24 = now.getHours();
    setHour(String(h24 === 0 ? 12 : h24 > 12 ? h24 - 12 : h24));
    setMinute(String(now.getMinutes()).padStart(2, '0'));
    setAmpm(h24 >= 12 ? 'PM' : 'AM');
  };

  const handleSet = () => {
    onConfirm(`${to24(hour, ampm)}:${minute}`);
    onClose();
  };

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', alignItems: 'center' }}
        activeOpacity={1} onPress={onClose}
      >
        <TouchableOpacity activeOpacity={1} onPress={() => {}}>
          <View style={{
            backgroundColor: '#fff', borderRadius: 20,
            width: 310, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12,
            shadowColor: '#000', shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.18, shadowRadius: 24, elevation: 12,
          }}>
            {/* Header row */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
              <Text style={{ flex: 1, fontSize: 13, color: colors.textMuted, fontWeight: '500' }}>
                hora:minuto {ampm}
              </Text>
              <Clock size={18} color={colors.textMuted} strokeWidth={1.8} />
            </View>

            {/* Big time + NOW */}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <Text style={{ fontSize: 22, fontWeight: '700', color: colors.textPrimary, letterSpacing: 0.3 }}>
                {display}
              </Text>
              <TouchableOpacity onPress={setNow}
                style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, backgroundColor: '#FEE2E2' }}>
                <Text style={{ color: '#EF4444', fontWeight: '800', fontSize: 12 }}>AHORA</Text>
              </TouchableOpacity>
            </View>

            {/* Column labels */}
            <View style={{ flexDirection: 'row', paddingHorizontal: 4, marginBottom: 4 }}>
              <Text style={[typography.captionBold, { width: 70, textAlign: 'center', fontSize: 10, color: colors.textMuted }]}>Hora</Text>
              <View style={{ width: 22 }} />
              <Text style={[typography.captionBold, { width: 70, textAlign: 'center', fontSize: 10, color: colors.textMuted }]}>Minuto</Text>
              <View style={{ width: 8 }} />
              <Text style={[typography.captionBold, { width: 60, textAlign: 'center', fontSize: 10, color: colors.textMuted }]}>AM/PM</Text>
            </View>

            {/* Picker wheels */}
            <View style={{ position: 'relative' }}>
              {/* Selection band */}
              <View style={{
                position: 'absolute',
                top: ITEM_H * 2, left: 0, right: 0, height: ITEM_H,
                backgroundColor: colors.accentBg, borderRadius: 10,
              }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 0 }}>
                <WheelPicker items={HOURS_12} value={hour} onChange={setHour} width={70} />
                <View style={{ width: 22, alignItems: 'center' }}>
                  <Text style={{ fontSize: 24, fontWeight: '700', color: colors.textMuted }}>:</Text>
                </View>
                <WheelPicker items={MINUTES} value={minute} onChange={setMinute} width={70} />
                <View style={{ width: 8 }} />
                <WheelPicker items={AMPM} value={ampm} onChange={setAmpm} width={60} />
              </View>
            </View>

            {/* Separator */}
            <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 12 }} />

            {/* Buttons */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity onPress={onClose}
                style={{
                  flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                  borderWidth: 1, borderColor: colors.border,
                }}>
                <Text style={{ color: colors.textMuted, fontWeight: '600', fontSize: 14 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handleSet}
                style={{
                  flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
                  backgroundColor: colors.accent,
                }}>
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>Set</Text>
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

// ── Schedule editor ─────────────────────────────────────────────────────────

function ScheduleEditor({ cls, onSaved, onCancel }: {
  cls: AdminClass; onSaved: () => void; onCancel: () => void;
}) {
  const [day, setDay] = useState<number | null>(cls.day_of_week ?? null);
  const [start, setStart] = useState(cls.start_time ?? '');
  const [end, setEnd] = useState(cls.end_time ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const fmt12 = (t: string) => {
    if (!t) return '';
    const { hour, minute, ampm } = parse12(t);
    return `${hour}:${minute} ${ampm}`;
  };

  const handleSave = async () => {
    if (!day) { setErr('Selecciona un día.'); return; }
    if (!start) { setErr('Selecciona la hora de inicio.'); return; }
    if (end && end <= start) { setErr('La hora de fin debe ser mayor que la de inicio.'); return; }
    setSaving(true);
    setErr('');
    try {
      await admin.setSchedule(cls.id, { day_of_week: day, start_time: start, end_time: end });
      onSaved();
    } catch (e: any) {
      setErr(e.message ?? 'No se pudo guardar el horario.');
    }
    setSaving(false);
  };

  return (
    <View style={{
      marginTop: 10, padding: 12,
      backgroundColor: colors.bg, borderRadius: 10,
      borderWidth: 1, borderColor: colors.accent + '44',
    }}>
      {showStartPicker && (
        <TimePickerModal value={start || '08:00'} onConfirm={setStart} onClose={() => setShowStartPicker(false)} />
      )}
      {showEndPicker && (
        <TimePickerModal value={end || start || '09:00'} onConfirm={setEnd} onClose={() => setShowEndPicker(false)} />
      )}

      <Text style={[typography.captionBold, { marginBottom: 8, color: colors.accent }]}>Asignar horario</Text>
      {err ? <Text style={{ color: '#EF4444', fontSize: 11, marginBottom: 6 }}>{err}</Text> : null}

      {/* Day picker */}
      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
        {DAYS.map((d, i) => {
          const active = day === i + 1;
          return (
            <TouchableOpacity key={d} onPress={() => setDay(i + 1)}
              style={{
                flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center',
                backgroundColor: active ? colors.accent : colors.bgCardElevated,
                borderWidth: 1.5, borderColor: active ? colors.accent : colors.border,
              }}>
              <Text style={{ color: active ? '#fff' : colors.textMuted, fontWeight: '700', fontSize: 11 }}>{d}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Time buttons */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.captionBold, { marginBottom: 4, fontSize: 11 }]}>Inicio</Text>
          <TouchableOpacity onPress={() => setShowStartPicker(true)}
            style={[input, {
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              borderColor: start ? colors.accent : colors.border,
            }]}>
            <Text style={{ fontSize: 14, color: start ? colors.textPrimary : colors.textMuted, fontWeight: start ? '700' : '400' }}>
              {start ? fmt12(start) : 'Seleccionar'}
            </Text>
            <Clock size={14} color={start ? colors.accent : colors.textMuted} />
          </TouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[typography.captionBold, { marginBottom: 4, fontSize: 11 }]}>Fin</Text>
          <TouchableOpacity onPress={() => setShowEndPicker(true)}
            style={[input, {
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              borderColor: end ? colors.accent : colors.border,
            }]}>
            <Text style={{ fontSize: 14, color: end ? colors.textPrimary : colors.textMuted, fontWeight: end ? '700' : '400' }}>
              {end ? fmt12(end) : 'Seleccionar'}
            </Text>
            <Clock size={14} color={end ? colors.accent : colors.textMuted} />
          </TouchableOpacity>
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity onPress={onCancel}
          style={{
            flex: 1, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
            borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bgCardElevated,
          }}>
          <Text style={{ color: colors.textMuted, fontWeight: '600', fontSize: 13 }}>Cancelar</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={handleSave} disabled={saving}
          style={{
            flex: 2, height: 38, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
            backgroundColor: saving ? colors.border : colors.accent,
          }}>
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>
            {saving ? 'Guardando...' : 'Guardar horario'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ── Teacher groups ──────────────────────────────────────────────────────────

interface TeacherGroup {
  teacher_id: string;
  teacher_nombre: string;
  teacher_apellido: string;
  classes: AdminClass[];
}

export default function AdminClases() {
  const { t: lt } = useLang();
  const [classes, setClasses] = useState<AdminClass[]>([]);
  const [teachers, setTeachers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [expandedTeacher, setExpandedTeacher] = useState<string | null>(null);
  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [selectedGrade, setSelectedGrade] = useState<number | null>(null);
  const [groupName, setGroupName] = useState('');
  const [selectedSubject, setSelectedSubject] = useState('');
  const [showSubjects, setShowSubjects] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [cls, users] = await Promise.all([admin.classes(), admin.users('docente')]);
      setClasses(cls);
      setTeachers(users.filter((u) => u.is_active));
    } catch { setError('No se pudo cargar los datos.'); }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const teacherGroups: TeacherGroup[] = React.useMemo(() => {
    const map = new Map<string, TeacherGroup>();
    for (const cls of classes) {
      if (!map.has(cls.teacher_id)) {
        map.set(cls.teacher_id, {
          teacher_id: cls.teacher_id,
          teacher_nombre: cls.teacher_nombre,
          teacher_apellido: cls.teacher_apellido,
          classes: [],
        });
      }
      map.get(cls.teacher_id)!.classes.push(cls);
    }
    return Array.from(map.values()).sort((a, b) => a.teacher_apellido.localeCompare(b.teacher_apellido));
  }, [classes]);

  const handleAssign = async () => {
    if (!selectedTeacherId || !selectedGrade || !groupName.trim() || !selectedSubject) {
      setError('Completa todos los campos.'); return;
    }
    setSaving(true); setError('');
    try {
      await admin.assignClass({
        teacher_id: selectedTeacherId,
        grade: selectedGrade,
        group_name: groupName.trim().toUpperCase(),
        subject: selectedSubject,
      });
      setGroupName(''); setSelectedSubject(''); setShowForm(false);
      await load();
    } catch (e: any) { setError(e.message ?? 'Error al asignar clase.'); }
    setSaving(false);
  };

  const handleRemove = async (cls: AdminClass) => {
    const ok = await confirmAction(
      'Eliminar clase',
      `¿Quitar ${cls.subject} (${gradeFullSecundariaLine(cls.grade, lt)} · Sección ${cls.group_name})?`,
    );
    if (!ok) return;
    try {
      await admin.removeClass(cls.id);
      await load();
    } catch {
      setError('No se pudo eliminar la clase.');
    }
  };

  const initials = (n: string, a: string) => `${n[0] ?? ''}${a[0] ?? ''}`.toUpperCase();

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Clases" subtitle="Gestiona horarios por docente" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        {/* Add button */}
        <TouchableOpacity onPress={() => setShowForm((v) => !v)}
          style={{
            backgroundColor: showForm ? colors.bgCardElevated : colors.accent,
            borderRadius: 12, height: 46,
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
            borderWidth: showForm ? 1 : 0, borderColor: colors.border, marginBottom: 16,
          }}>
          <Plus size={18} color={showForm ? colors.textMuted : '#fff'} strokeWidth={2.5} />
          <Text style={{ color: showForm ? colors.textMuted : '#fff', fontWeight: '800', fontSize: 14 }}>
            {showForm ? 'Cancelar' : 'Nueva asignación'}
          </Text>
        </TouchableOpacity>

        {/* Assignment form */}
        {showForm && (
          <View style={{
            backgroundColor: colors.bgCard, borderRadius: 16, padding: 16,
            borderWidth: 1, borderColor: colors.border, marginBottom: 20,
          }}>
            <Text style={[typography.bodyBold, { marginBottom: 14, fontSize: 15 }]}>Nueva asignación</Text>
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Docente</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}
              contentContainerStyle={{ gap: 8 }}>
              {teachers.map((t) => {
                const active = selectedTeacherId === t.id;
                return (
                  <TouchableOpacity key={t.id} onPress={() => setSelectedTeacherId(t.id)}
                    style={{
                      paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
                      backgroundColor: active ? colors.accent : colors.bgCardElevated,
                      borderWidth: 1.5, borderColor: active ? colors.accent : colors.border,
                    }}>
                    <Text style={{ color: active ? '#fff' : colors.textPrimary, fontWeight: '700', fontSize: 13 }}>
                      Prof. {t.apellido}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Grado</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
              {GRADES.map((g) => {
                const active = selectedGrade === g;
                const c = GRADE_COLORS[g];
                return (
                  <TouchableOpacity key={g} onPress={() => setSelectedGrade(g)}
                    style={{
                      flex: 1, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center',
                      backgroundColor: active ? c.bg : colors.bgCardElevated,
                      borderWidth: 1.5, borderColor: active ? c.border : colors.border,
                    }}>
                    <Text style={{ color: active ? c.text : colors.textMuted, fontWeight: '800', fontSize: 10, textAlign: 'center' }} numberOfLines={3}>
                      {gradeFullSecundariaLine(g, lt)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Sección / Grupo</Text>
            <TextInput value={groupName} onChangeText={(v) => setGroupName(v.toUpperCase())}
              placeholder="Ej: A, B, C" placeholderTextColor={colors.textMuted}
              autoCapitalize="characters" maxLength={4} style={[input, { marginBottom: 14 }]} />
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Materia</Text>
            <TouchableOpacity onPress={() => setShowSubjects((s) => !s)}
              style={[input, { justifyContent: 'center', marginBottom: showSubjects ? 8 : 14 }]}>
              <Text style={{ color: selectedSubject ? colors.textPrimary : colors.textMuted, fontSize: 14 }}>
                {selectedSubject || 'Seleccionar materia...'}
              </Text>
            </TouchableOpacity>
            {showSubjects && (
              <View style={{
                backgroundColor: colors.bgCardElevated, borderRadius: 10,
                borderWidth: 1, borderColor: colors.border, marginBottom: 14, overflow: 'hidden',
              }}>
                {(selectedGrade && selectedGrade >= 10 ? SUBJECTS_PREP : SUBJECTS_SEC).map((s, i) => {
                  const list = selectedGrade && selectedGrade >= 10 ? SUBJECTS_PREP : SUBJECTS_SEC;
                  return (
                  <TouchableOpacity key={s} onPress={() => { setSelectedSubject(s); setShowSubjects(false); }}
                    style={{
                      padding: 12, borderBottomWidth: i < list.length - 1 ? 1 : 0,
                      borderBottomColor: colors.border,
                      backgroundColor: selectedSubject === s ? colors.accentBg : 'transparent',
                    }}>
                    <Text style={{ color: selectedSubject === s ? colors.accent : colors.textPrimary, fontSize: 13, fontWeight: selectedSubject === s ? '700' : '400' }}>{s}</Text>
                  </TouchableOpacity>
                )})}
              </View>
            )}
            <TouchableOpacity onPress={handleAssign} disabled={saving}
              style={{
                backgroundColor: saving ? colors.border : colors.accent,
                borderRadius: 12, height: 46,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}>
              <Plus size={18} color="#fff" strokeWidth={2.5} />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>
                {saving ? 'Guardando...' : 'Asignar clase'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Teacher list */}
        <Text style={[typography.bodyBold, { marginBottom: 12, fontSize: 15 }]}>
          Docentes ({teacherGroups.length})
        </Text>

        {loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : teacherGroups.length === 0 ? (
          <View style={{ padding: 24, backgroundColor: colors.bgCard, borderRadius: 14, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}>
            <Calendar size={32} color={colors.textMuted} strokeWidth={1.5} />
            <Text style={[typography.caption, { marginTop: 10, textAlign: 'center' }]}>
              Sin asignaciones aún.{'\n'}Usa "Nueva asignación" para comenzar.
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {teacherGroups.map((group) => {
              const isExpanded = expandedTeacher === group.teacher_id;
              const scheduledCount = group.classes.filter((c) => c.day_of_week).length;
              const ini = initials(group.teacher_nombre, group.teacher_apellido);
              return (
                <View key={group.teacher_id} style={{
                  backgroundColor: colors.bgCard, borderRadius: 14,
                  borderWidth: 1, borderColor: isExpanded ? colors.accent + '55' : colors.border,
                  overflow: 'hidden',
                }}>
                  <TouchableOpacity
                    onPress={() => { setExpandedTeacher(isExpanded ? null : group.teacher_id); setEditingClassId(null); }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}
                  >
                    <View style={{
                      width: 44, height: 44, borderRadius: 22,
                      backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center',
                      borderWidth: 1.5, borderColor: colors.accent,
                    }}>
                      <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 15 }}>{ini}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[typography.bodyBold, { fontSize: 14 }]}>
                        Prof. {group.teacher_apellido}, {group.teacher_nombre}
                      </Text>
                      <Text style={[typography.caption, { marginTop: 2 }]}>
                        {group.classes.length} {group.classes.length === 1 ? 'clase' : 'clases'}
                        {scheduledCount > 0 ? ` · ${scheduledCount} con horario` : ' · sin horario'}
                      </Text>
                    </View>
                    {isExpanded
                      ? <ChevronUp size={18} color={colors.accent} />
                      : <ChevronDown size={18} color={colors.textMuted} />}
                  </TouchableOpacity>

                  {isExpanded && (
                    <View style={{
                      borderTopWidth: 1, borderTopColor: colors.border,
                      paddingHorizontal: 14, paddingBottom: 14, paddingTop: 10, gap: 8,
                    }}>
                      {group.classes.map((cls) => {
                        const gc = GRADE_COLORS[cls.grade] ?? GRADE_COLORS[7];
                        const isEditingThis = editingClassId === cls.id;
                        return (
                          <View key={cls.id} style={{
                            backgroundColor: colors.bgCardElevated, borderRadius: 10,
                            borderWidth: 1, borderColor: isEditingThis ? colors.accent + '55' : colors.border,
                            padding: 10,
                          }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                              <View style={{
                                minWidth: 88, maxWidth: 120, minHeight: 44, paddingHorizontal: 4, paddingVertical: 4, borderRadius: 8,
                                backgroundColor: gc.bg, borderWidth: 1.5, borderColor: gc.border,
                                alignItems: 'center', justifyContent: 'center',
                              }}>
                                <Text style={{ color: gc.text, fontWeight: '800', fontSize: 8, textAlign: 'center' }} numberOfLines={3}>
                                  {gradeFullSecundariaLine(cls.grade, lt)}
                                </Text>
                                <Text style={{ color: gc.text, fontWeight: '800', fontSize: 10, marginTop: 2 }}>{cls.group_name}</Text>
                              </View>
                              <View style={{ flex: 1 }}>
                                <Text style={[typography.bodyBold, { fontSize: 12 }]} numberOfLines={1}>{cls.subject}</Text>
                                {cls.day_of_week ? (
                                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                                    <Clock size={10} color={gc.accent} />
                                    <Text style={{ color: gc.accent, fontSize: 10, fontWeight: '700' }}>
                                      {DAY_NAMES[cls.day_of_week]} {cls.start_time}{cls.end_time ? `–${cls.end_time}` : ''}
                                    </Text>
                                  </View>
                                ) : (
                                  <Text style={[typography.caption, { fontSize: 10, marginTop: 2 }]}>Sin horario</Text>
                                )}
                              </View>
                              <TouchableOpacity
                                onPress={() => setEditingClassId(isEditingThis ? null : cls.id)}
                                style={{
                                  paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
                                  backgroundColor: isEditingThis ? colors.accentBg : colors.bgCard,
                                  borderWidth: 1, borderColor: isEditingThis ? colors.accent : colors.border,
                                }}>
                                <Text style={{ color: isEditingThis ? colors.accent : colors.textMuted, fontSize: 11, fontWeight: '700' }}>
                                  {isEditingThis ? 'Cerrar' : 'Horario'}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity onPress={() => handleRemove(cls)}
                                style={{ padding: 6, borderRadius: 8, backgroundColor: '#FEE2E2' }}>
                                <Trash2 size={14} color="#EF4444" strokeWidth={2} />
                              </TouchableOpacity>
                            </View>
                            {isEditingThis && (
                              <ScheduleEditor
                                cls={cls}
                                onSaved={() => { setEditingClassId(null); load(); }}
                                onCancel={() => setEditingClassId(null)}
                              />
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
