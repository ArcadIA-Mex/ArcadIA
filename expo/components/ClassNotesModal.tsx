import React, { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, input, radius, typography } from '@/constants/theme';
import { teacher, type ClassNote, type ClassNoteFile, type PedagogyData } from '@/lib/api';
import type { ScheduleClassRow } from '@/components/WeeklyScheduleCalendar';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { useLang } from '@/providers/LanguageProvider';
import { useAuth } from '@/providers/AuthProvider';

// ── helpers ────────────────────────────────────────────────────────────────

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function addWeeks(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n * 7);
  return r;
}

function formatDateLabel(d: Date): string {
  return d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

function fileIcon(mime: string | null): string {
  if (!mime) return 'document-outline';
  if (mime.startsWith('image/')) return 'image-outline';
  if (mime.includes('pdf')) return 'document-text-outline';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return 'easel-outline';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return 'grid-outline';
  return 'document-outline';
}

function fileColor(mime: string | null): string {
  if (!mime) return colors.textMuted;
  if (mime.startsWith('image/')) return '#10B981';
  if (mime.includes('pdf')) return '#EF4444';
  if (mime.includes('presentation') || mime.includes('powerpoint')) return '#F59E0B';
  if (mime.includes('spreadsheet') || mime.includes('excel')) return '#22C55E';
  return colors.info;
}

function formatBytes(n: number | null): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// ── web file-picker helper ─────────────────────────────────────────────────

function pickFileWeb(): Promise<{ filename: string; mimeType: string; base64: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '*/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) { resolve(null); return; }
      if (file.size > 10 * 1024 * 1024) {
        alert('El archivo es demasiado grande. Máximo 10 MB.');
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        resolve({ filename: file.name, mimeType: file.type || 'application/octet-stream', base64: dataUrl });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

function openFileWeb(file_data: string, filename: string, mime_type: string | null) {
  const link = document.createElement('a');
  link.href = file_data;
  link.download = filename;
  if (mime_type?.startsWith('image/') || mime_type === 'application/pdf') {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ── HS features ────────────────────────────────────────────────────────────

const HS_ACCENT = '#7C3AED';

interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  auto?: boolean;
}

function makeId(): string {
  return Math.random().toString(36).slice(2, 9);
}

function todoStorageKey(classId: string, date: Date): string {
  return `hs_todos_${classId}_${isoDate(date)}`;
}

function generateTodosFromPedagogy(pd: PedagogyData): TodoItem[] {
  const items: TodoItem[] = [];
  for (const c of pd.friction_clusters.filter(f => f.severity === 'high').slice(0, 3)) {
    items.push({ id: makeId(), text: `Reforzar "${c.concept}" — ${c.student_count} alumno${c.student_count !== 1 ? 's' : ''} con confusión`, done: false, auto: true });
  }
  for (const c of pd.friction_clusters.filter(f => f.severity === 'medium').slice(0, 2)) {
    if (items.length >= 4) break;
    items.push({ id: makeId(), text: `Revisar "${c.concept}" en la siguiente clase`, done: false, auto: true });
  }
  for (const gap of pd.coverage_gaps.slice(0, 2)) {
    if (items.length >= 5) break;
    items.push({ id: makeId(), text: `Integrar ${gap.subject} — sin actividad esta semana`, done: false, auto: true });
  }
  if (pd.monday_opener && items.length < 5) {
    const short = pd.monday_opener.length > 72 ? pd.monday_opener.slice(0, 70) + '…' : pd.monday_opener;
    items.push({ id: makeId(), text: `Apertura sugerida: ${short}`, done: false, auto: true });
  }
  return items;
}

function buildParentMessage(
  cls: ScheduleClassRow,
  pd: PedagogyData | null,
  gradeLabel: string,
  teacherName: string,
): string {
  const lines: string[] = [];
  lines.push(`Estimados padres de familia de ${gradeLabel} — Grupo ${cls.group_name}:`);
  lines.push('');

  const highClusters = pd?.friction_clusters.filter(c => c.severity === 'high') ?? [];
  const allClusters = pd?.friction_clusters ?? [];
  const silentCount = pd?.at_risk.filter(s => s.reason === 'silent').length ?? 0;

  if (highClusters.length > 0) {
    const concepts = highClusters.map(c => `"${c.concept}"`).join(' y ');
    lines.push(`Esta semana en ${cls.subject}, observé que varios alumnos tuvieron dificultades con ${concepts}.`);
    if (highClusters[0].suggestion) {
      lines.push(`Para apoyar en casa: ${highClusters[0].suggestion}`);
    }
    lines.push('');
    lines.push('Les pido que en casa pregunten a su hijo qué aprendió hoy y lo alienten a repasar con ArcadIA.');
  } else if (allClusters.length > 0) {
    const topics = allClusters.slice(0, 3).map(c => c.concept).join(', ');
    lines.push(`Esta semana en ${cls.subject} trabajamos: ${topics}.`);
    lines.push('El grupo tuvo buen desempeño en general. ¡Sigamos motivando a los alumnos!');
  } else {
    lines.push(`Esta semana en ${cls.subject} el grupo tuvo una buena semana de trabajo.`);
    lines.push('¡Gracias por el apoyo desde casa!');
  }

  if (silentCount > 0) {
    lines.push('');
    lines.push(`Nota: ${silentCount} alumno${silentCount > 1 ? 's' : ''} no ha${silentCount > 1 ? 'n' : ''} tenido actividad reciente. Por favor verifique que su hijo esté al día con sus estudios.`);
  }

  lines.push('');
  lines.push('Saludos,');
  lines.push(`Prof. ${teacherName}`);
  return lines.join('\n');
}

function buildAutoNotes(pd: PedagogyData, subject: string): string {
  const lines: string[] = [];

  if (pd.monday_opener) {
    lines.push('📌 Apertura sugerida');
    lines.push(pd.monday_opener);
    lines.push('');
  }

  const actionable = pd.friction_clusters.filter(c => c.severity === 'high' || c.severity === 'medium');
  if (actionable.length > 0) {
    lines.push('📚 Conceptos a reforzar');
    for (const c of actionable.slice(0, 3)) {
      const hint = c.suggestion ?? c.misconception ?? '';
      lines.push(`• ${c.concept}${hint ? ' — ' + hint : ''}`);
    }
    lines.push('');
  }

  const highClusters = pd.friction_clusters.filter(c => c.severity === 'high');
  if (highClusters.length > 0 && highClusters[0].prescription) {
    lines.push('📋 Plan de intervención (8-10 min)');
    // Strip **bold** markers for plain text notes
    lines.push(highClusters[0].prescription.replace(/\*\*/g, ''));
    lines.push('');
  }

  if (pd.at_risk.length > 0) {
    lines.push('👤 Seguimiento individual');
    for (const s of pd.at_risk.slice(0, 3)) {
      const why = s.reason === 'rephrase'
        ? `repreguntó ${s.rephrase_count ?? ''}x sobre ${s.concept ?? s.subject ?? 'el tema'}`
        : 'sin actividad reciente';
      lines.push(`• ${s.nombre} ${s.apellido}: ${why}`);
    }
  }

  return lines.join('\n').trim();
}

function copyToClipboard(text: string): boolean {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  return false;
}

// ── SaveIndicator ──────────────────────────────────────────────────────────

type SaveState = 'idle' | 'saving' | 'saved';

function SaveIndicator({ state }: { state: SaveState }) {
  if (state === 'idle') return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      {state === 'saving'
        ? <ActivityIndicator size="small" color={colors.textMuted} />
        : <Ionicons name="checkmark-circle" size={13} color={colors.success} />}
      <Text style={{ fontSize: 11, color: state === 'saving' ? colors.textMuted : colors.success, fontWeight: '600' }}>
        {state === 'saving' ? 'Guardando…' : 'Guardado'}
      </Text>
    </View>
  );
}

// ── FileChip ───────────────────────────────────────────────────────────────

function FileChip({
  file, onOpen, onDelete,
}: {
  file: ClassNoteFile;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const icon = fileIcon(file.mime_type);
  const color = fileColor(file.mime_type);
  return (
    <View style={{
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: `${color}12`,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: `${color}30`,
      padding: 10,
      gap: 10,
      marginBottom: 8,
    }}>
      <View style={{
        width: 36, height: 36, borderRadius: radius.sm,
        backgroundColor: `${color}20`,
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Ionicons name={icon as any} size={18} color={color} />
      </View>
      <TouchableOpacity style={{ flex: 1 }} onPress={onOpen}>
        <Text style={[typography.bodyBold, { fontSize: 13 }]} numberOfLines={1}>{file.filename}</Text>
        <Text style={[typography.caption, { fontSize: 10, marginTop: 1 }]}>
          {formatBytes(file.file_size)}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={onDelete} hitSlop={8} style={{ padding: 4 }}>
        <Ionicons name="close-circle-outline" size={18} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

// ── TodoRow ────────────────────────────────────────────────────────────────

function TodoRow({ item, onToggle, onDelete }: {
  item: TodoItem;
  onToggle: () => void;
  onDelete: () => void;
}) {
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'flex-start', gap: 10,
      paddingVertical: 7,
      borderBottomWidth: 1, borderBottomColor: colors.border + '50',
    }}>
      <TouchableOpacity onPress={onToggle} hitSlop={6} style={{ marginTop: 1 }}>
        <View style={{
          width: 20, height: 20, borderRadius: 5,
          borderWidth: 1.5,
          borderColor: item.done ? HS_ACCENT : colors.border,
          backgroundColor: item.done ? HS_ACCENT + '20' : 'transparent',
          alignItems: 'center', justifyContent: 'center',
        }}>
          {item.done && <Ionicons name="checkmark" size={12} color={HS_ACCENT} />}
        </View>
      </TouchableOpacity>
      <Text style={{
        flex: 1, fontSize: 13, lineHeight: 18,
        color: item.done ? colors.textMuted : colors.textPrimary,
        textDecorationLine: item.done ? 'line-through' : 'none',
      }}>
        {item.text}
        {item.auto && !item.done && (
          <Text style={{ fontSize: 10, color: HS_ACCENT + '90', fontWeight: '700' }}> ✦IA</Text>
        )}
      </Text>
      <TouchableOpacity onPress={onDelete} hitSlop={6} style={{ paddingTop: 1 }}>
        <Ionicons name="close" size={14} color={colors.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

// ── Main modal ─────────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
  onClose: () => void;
  cls: ScheduleClassRow;
  initialDate: Date;
}

const GRADE_COLORS: Record<number, string> = {
  6: '#F59E0B', 7: '#10B981', 8: '#6366F1',
  10: '#EC4899', 11: '#8B5CF6', 12: '#0EA5E9',
};

export function ClassNotesModal({ visible, onClose, cls, initialDate }: Props) {
  const { t: lt } = useLang();
  const { user } = useAuth();
  const isHS = cls.grade >= 10;
  const teacherName = user ? `${user.nombre} ${user.apellido}` : 'el docente';

  const [date, setDate] = useState(initialDate);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<ClassNoteFile[]>([]);
  const [loadingNote, setLoadingNote] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [uploading, setUploading] = useState(false);
  const [openingFile, setOpeningFile] = useState<string | null>(null);

  // HS to-do state
  const [todos, setTodos] = useState<TodoItem[]>([]);
  const [newTodoText, setNewTodoText] = useState('');
  const [pedagogyLoading, setPedagogyLoading] = useState(false);

  // HS parent message state
  const [pedagogy, setPedagogy] = useState<PedagogyData | null>(null);
  const [parentMsg, setParentMsg] = useState('');
  const [showParentMsg, setShowParentMsg] = useState(false);
  const [msgCopied, setMsgCopied] = useState(false);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestContent = useRef(content);
  latestContent.current = content;

  const loadAll = useCallback(async () => {
    setLoadingNote(true);
    try {
      const notes = await teacher.classNotes(cls.id, isoDate(date));
      const note = notes[0] ?? null;
      const existingContent = note?.content ?? '';
      setNoteId(note?.id ?? null);
      setContent(existingContent);
      setFiles(note?.files ?? []);
      setSaveState('idle');

      if (isHS) {
        setPedagogyLoading(true);
        try {
          const key = todoStorageKey(cls.id, date);
          const stored = await AsyncStorage.getItem(key);
          const pd = await teacher.pedagogy({ grade: cls.grade, group: cls.group_name });
          setPedagogy(pd);
          if (stored) {
            setTodos(JSON.parse(stored) as TodoItem[]);
          } else {
            const generated = generateTodosFromPedagogy(pd);
            if (generated.length > 0) {
              setTodos(generated);
              await AsyncStorage.setItem(key, JSON.stringify(generated));
            }
          }
          // Auto-populate notes if empty and pedagogy has content
          if (!existingContent.trim() && (pd.friction_clusters.length > 0 || pd.monday_opener)) {
            const autoNotes = buildAutoNotes(pd, cls.subject);
            setContent(autoNotes);
            latestContent.current = autoNotes;
            const res = await teacher.saveClassNote(cls.id, isoDate(date), autoNotes);
            setNoteId(res.id);
          }
        } catch {}
        setPedagogyLoading(false);
      }
    } catch {
      setContent('');
      setFiles([]);
    }
    setLoadingNote(false);
  }, [cls.id, cls.grade, cls.group_name, cls.subject, date, isHS]);

  const saveTodos = useCallback(async (updated: TodoItem[]) => {
    const key = todoStorageKey(cls.id, date);
    try { await AsyncStorage.setItem(key, JSON.stringify(updated)); } catch {}
  }, [cls.id, date]);

  useEffect(() => {
    if (visible) {
      setDate(initialDate);
    }
  }, [visible, initialDate]);

  useEffect(() => {
    if (visible) {
      setPedagogy(null);
      setTodos([]);
      setParentMsg('');
      setShowParentMsg(false);
      setMsgCopied(false);
      loadAll();
    }
  }, [visible, loadAll]);

  // Auto-save note text with 1.5s debounce
  const handleContentChange = (text: string) => {
    setContent(text);
    setSaveState('saving');
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      try {
        const res = await teacher.saveClassNote(cls.id, isoDate(date), latestContent.current);
        setNoteId(res.id);
        setSaveState('saved');
        setTimeout(() => setSaveState('idle'), 2000);
      } catch {
        setSaveState('idle');
      }
    }, 1500);
  };

  const handleBlur = async () => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    if (saveState !== 'saving') return;
    setSaveState('saving');
    try {
      const res = await teacher.saveClassNote(cls.id, isoDate(date), latestContent.current);
      setNoteId(res.id);
      setSaveState('saved');
      setTimeout(() => setSaveState('idle'), 2000);
    } catch {
      setSaveState('idle');
    }
  };

  const changeWeek = (delta: number) => {
    if (saveTimer.current) { clearTimeout(saveTimer.current); saveTimer.current = null; }
    setDate((d) => addWeeks(d, delta));
  };

  const uploadFile = async () => {
    if (Platform.OS !== 'web') {
      Alert.alert('Solo web', 'La subida de archivos está disponible en la versión web por ahora.');
      return;
    }
    setUploading(true);
    try {
      const picked = await pickFileWeb();
      if (!picked) { setUploading(false); return; }
      if (!noteId) {
        const res = await teacher.saveClassNote(cls.id, isoDate(date), latestContent.current);
        setNoteId(res.id);
      }
      const newFile = await teacher.uploadClassFile(
        cls.id, isoDate(date), picked.filename, picked.mimeType, picked.base64,
      );
      setFiles((prev) => [...prev, newFile]);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo subir el archivo.');
    }
    setUploading(false);
  };

  const openFile = async (file: ClassNoteFile) => {
    if (Platform.OS !== 'web') {
      Alert.alert('Solo web', 'Abre el archivo desde la versión web.');
      return;
    }
    setOpeningFile(file.id);
    try {
      const { file_data, filename, mime_type } = await teacher.getClassFile(file.id);
      openFileWeb(file_data, filename, mime_type);
    } catch {
      Alert.alert('Error', 'No se pudo abrir el archivo.');
    }
    setOpeningFile(null);
  };

  const deleteFile = (fileId: string) => {
    if (Platform.OS === 'web') {
      if (!window.confirm('¿Eliminar este archivo?')) return;
      void doDelete(fileId);
    } else {
      Alert.alert('Eliminar archivo', '¿Seguro que quieres eliminarlo?', [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Eliminar', style: 'destructive', onPress: () => void doDelete(fileId) },
      ]);
    }
  };

  const doDelete = async (fileId: string) => {
    try {
      await teacher.deleteClassFile(fileId);
      setFiles((prev) => prev.filter((f) => f.id !== fileId));
    } catch {
      Alert.alert('Error', 'No se pudo eliminar el archivo.');
    }
  };

  // HS to-do handlers
  const toggleTodo = (id: string) => {
    const updated = todos.map(t => t.id === id ? { ...t, done: !t.done } : t);
    setTodos(updated);
    saveTodos(updated);
  };

  const deleteTodo = (id: string) => {
    const updated = todos.filter(t => t.id !== id);
    setTodos(updated);
    saveTodos(updated);
  };

  const addTodo = () => {
    const text = newTodoText.trim();
    if (!text) return;
    const updated = [...todos, { id: makeId(), text, done: false }];
    setTodos(updated);
    setNewTodoText('');
    saveTodos(updated);
  };

  // HS parent message
  const handleGenerateMessage = () => {
    const gradeLabel = gradeFullSecundariaLine(cls.grade, lt);
    const msg = buildParentMessage(cls, pedagogy, gradeLabel, teacherName);
    setParentMsg(msg);
    setShowParentMsg(true);
  };

  const handleCopyMessage = () => {
    if (copyToClipboard(parentMsg)) {
      setMsgCopied(true);
      setTimeout(() => setMsgCopied(false), 2500);
    } else {
      Alert.alert('Copia el mensaje', 'Selecciona el texto manualmente para copiarlo.');
    }
  };

  const color = GRADE_COLORS[cls.grade] ?? colors.accent;
  const gradeLabel = gradeFullSecundariaLine(cls.grade, lt);
  const timeLabel = cls.start_time
    ? `${cls.start_time}${cls.end_time ? `–${cls.end_time}` : ''}`
    : '';

  const doneCount = todos.filter(t => t.done).length;

  return (
    <Modal visible={visible} animationType="slide" transparent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />

        <View style={{
          backgroundColor: colors.bg,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          maxHeight: '92%',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.12,
          shadowRadius: 16,
          elevation: 16,
        }}>
          {/* Drag handle */}
          <View style={{ alignItems: 'center', paddingTop: 12, paddingBottom: 4 }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border }} />
          </View>

          {/* Header */}
          <View style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 20,
            paddingVertical: 14,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            gap: 12,
          }}>
            <View style={{
              width: 40, height: 40, borderRadius: 10,
              backgroundColor: `${color}18`,
              borderWidth: 1.5, borderColor: `${color}40`,
              alignItems: 'center', justifyContent: 'center',
            }}>
              <Ionicons name="book-outline" size={18} color={color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[typography.bodyBold, { fontSize: 15 }]} numberOfLines={1}>{cls.subject}</Text>
              <Text style={[typography.caption, { marginTop: 1 }]}>
                {gradeLabel} · Gr. {cls.group_name}{timeLabel ? ` · ${timeLabel}` : ''}
                {isHS && <Text style={{ color: HS_ACCENT, fontWeight: '700' }}> · Preparatoria</Text>}
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Date navigation */}
            <View style={{
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: colors.bgCardElevated,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.border,
              padding: 4,
              marginBottom: 20,
              gap: 4,
            }}>
              <TouchableOpacity onPress={() => changeWeek(-1)} style={{ padding: 8, borderRadius: 8 }}>
                <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
              </TouchableOpacity>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary, textTransform: 'capitalize' }}>
                  {formatDateLabel(date)}
                </Text>
              </View>
              <TouchableOpacity onPress={() => changeWeek(1)} style={{ padding: 8, borderRadius: 8 }}>
                <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {loadingNote ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: 24 }} />
            ) : (
              <>
                {/* ── HS ONLY: Pendientes (to-do list) ───────────────────── */}
                {isHS && (
                  <View style={{
                    backgroundColor: HS_ACCENT + '08',
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: HS_ACCENT + '25',
                    padding: 14,
                    marginBottom: 20,
                  }}>
                    {/* Section header */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Ionicons name="checkmark-done-outline" size={15} color={HS_ACCENT} />
                        <Text style={{ fontSize: 13, fontWeight: '700', color: HS_ACCENT }}>
                          Pendientes
                        </Text>
                        {todos.length > 0 && (
                          <View style={{
                            paddingHorizontal: 6, paddingVertical: 1,
                            borderRadius: 8, backgroundColor: HS_ACCENT + '20',
                          }}>
                            <Text style={{ fontSize: 10, color: HS_ACCENT, fontWeight: '700' }}>
                              {doneCount}/{todos.length}
                            </Text>
                          </View>
                        )}
                      </View>
                      {pedagogyLoading && <ActivityIndicator size="small" color={HS_ACCENT} />}
                    </View>

                    {/* To-do items */}
                    {todos.length === 0 && !pedagogyLoading ? (
                      <Text style={[typography.caption, { fontSize: 12, fontStyle: 'italic', marginBottom: 8 }]}>
                        Sin pendientes. Se generarán automáticamente con el análisis de Tendencias.
                      </Text>
                    ) : (
                      <View style={{ marginBottom: 8 }}>
                        {todos.map(item => (
                          <TodoRow
                            key={item.id}
                            item={item}
                            onToggle={() => toggleTodo(item.id)}
                            onDelete={() => deleteTodo(item.id)}
                          />
                        ))}
                      </View>
                    )}

                    {/* Add todo */}
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      <TextInput
                        value={newTodoText}
                        onChangeText={setNewTodoText}
                        onSubmitEditing={addTodo}
                        placeholder="Agregar pendiente…"
                        placeholderTextColor={colors.textMuted}
                        style={[input, { flex: 1, height: 36, paddingVertical: 0, fontSize: 13 }]}
                        returnKeyType="done"
                      />
                      <TouchableOpacity
                        onPress={addTodo}
                        disabled={!newTodoText.trim()}
                        style={{
                          width: 36, height: 36, borderRadius: 8,
                          backgroundColor: newTodoText.trim() ? HS_ACCENT : colors.bgCardElevated,
                          alignItems: 'center', justifyContent: 'center',
                          borderWidth: 1, borderColor: newTodoText.trim() ? HS_ACCENT : colors.border,
                        }}
                      >
                        <Ionicons name="add" size={18} color={newTodoText.trim() ? '#fff' : colors.textMuted} />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Notes section */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="create-outline" size={15} color={colors.accent} />
                    <Text style={[typography.captionBold, { fontSize: 13, color: colors.accent }]}>Notas de clase</Text>
                  </View>
                  <SaveIndicator state={saveState} />
                </View>

                <TextInput
                  value={content}
                  onChangeText={handleContentChange}
                  onBlur={handleBlur}
                  multiline
                  numberOfLines={7}
                  placeholder="Escribe los temas que verás en clase, actividades, objetivos del día, puntos clave que quieras recordar…"
                  placeholderTextColor={colors.textMuted}
                  style={[input, {
                    minHeight: 160,
                    textAlignVertical: 'top',
                    paddingTop: 12,
                    fontSize: 14,
                    lineHeight: 22,
                    marginBottom: 24,
                  }]}
                />

                {/* Materials section */}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="attach-outline" size={15} color={colors.accent} />
                    <Text style={[typography.captionBold, { fontSize: 13, color: colors.accent }]}>
                      Materiales ({files.length})
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={uploadFile}
                    disabled={uploading}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 5,
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: radius.full,
                      backgroundColor: colors.accentBg,
                      borderWidth: 1,
                      borderColor: `${colors.accent}33`,
                      opacity: uploading ? 0.6 : 1,
                    }}
                  >
                    {uploading
                      ? <ActivityIndicator size="small" color={colors.accent} />
                      : <Ionicons name="cloud-upload-outline" size={14} color={colors.accent} />}
                    <Text style={{ fontSize: 12, fontWeight: '700', color: colors.accent }}>
                      {uploading ? 'Subiendo…' : 'Subir archivo'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {files.length === 0 ? (
                  <View style={{
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderStyle: 'dashed',
                    padding: 20,
                    alignItems: 'center',
                    gap: 6,
                    marginBottom: 8,
                  }}>
                    <Ionicons name="cloud-upload-outline" size={28} color={colors.textMuted} />
                    <Text style={[typography.caption, { textAlign: 'center' }]}>
                      Sin materiales para esta sesión.{'\n'}Sube PDFs, presentaciones o imágenes.
                    </Text>
                    <Text style={[typography.caption, { fontSize: 10, color: colors.textMuted }]}>
                      Máx. 10 MB por archivo
                    </Text>
                  </View>
                ) : (
                  files.map((f) => (
                    <FileChip
                      key={f.id}
                      file={f}
                      onOpen={() => openFile(f)}
                      onDelete={() => deleteFile(f.id)}
                    />
                  ))
                )}

                {openingFile && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <ActivityIndicator size="small" color={colors.accent} />
                    <Text style={[typography.caption]}>Abriendo archivo…</Text>
                  </View>
                )}

                {/* ── HS ONLY: Mensaje para padres ───────────────────────── */}
                {isHS && (
                  <View style={{
                    marginTop: 24,
                    backgroundColor: HS_ACCENT + '08',
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: HS_ACCENT + '25',
                    padding: 14,
                  }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                      <Ionicons name="chatbubble-ellipses-outline" size={15} color={HS_ACCENT} />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: HS_ACCENT }}>
                        Mensaje para padres
                      </Text>
                    </View>

                    {!showParentMsg ? (
                      <>
                        <Text style={[typography.caption, { fontSize: 12, marginBottom: 10 }]}>
                          Genera un mensaje de WhatsApp listo para enviar a los padres, basado en el análisis de esta semana.
                        </Text>
                        <TouchableOpacity
                          onPress={handleGenerateMessage}
                          style={{
                            flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                            gap: 6, height: 40, borderRadius: 10,
                            backgroundColor: HS_ACCENT,
                          }}
                        >
                          <Ionicons name="sparkles" size={14} color="#fff" />
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#fff' }}>
                            Generar mensaje
                          </Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <>
                        <TextInput
                          value={parentMsg}
                          onChangeText={setParentMsg}
                          multiline
                          style={[input, {
                            minHeight: 180,
                            textAlignVertical: 'top',
                            paddingTop: 12,
                            fontSize: 13,
                            lineHeight: 20,
                            marginBottom: 10,
                          }]}
                        />
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TouchableOpacity
                            onPress={handleCopyMessage}
                            style={{
                              flex: 1, flexDirection: 'row', alignItems: 'center',
                              justifyContent: 'center', gap: 6, height: 38, borderRadius: 10,
                              backgroundColor: msgCopied ? colors.success + '20' : HS_ACCENT,
                              borderWidth: 1,
                              borderColor: msgCopied ? colors.success : HS_ACCENT,
                            }}
                          >
                            <Ionicons
                              name={msgCopied ? 'checkmark-circle' : 'copy-outline'}
                              size={14}
                              color={msgCopied ? colors.success : '#fff'}
                            />
                            <Text style={{ fontSize: 13, fontWeight: '700', color: msgCopied ? colors.success : '#fff' }}>
                              {msgCopied ? '¡Copiado!' : 'Copiar mensaje'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => { setShowParentMsg(false); setParentMsg(''); }}
                            style={{
                              height: 38, paddingHorizontal: 14, borderRadius: 10,
                              alignItems: 'center', justifyContent: 'center',
                              backgroundColor: colors.bgCardElevated,
                              borderWidth: 1, borderColor: colors.border,
                            }}
                          >
                            <Text style={{ fontSize: 12, color: colors.textMuted, fontWeight: '600' }}>Nuevo</Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
