import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { teacher, type ClassNote, type ClassNoteFile } from '@/lib/api';
import type { ScheduleClassRow } from '@/components/WeeklyScheduleCalendar';
import { gradeFullSecundariaLine } from '@/constants/spanishText';
import { useLang } from '@/providers/LanguageProvider';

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

// ── Main modal ─────────────────────────────────────────────────────────────

interface Props {
  visible: boolean;
  onClose: () => void;
  cls: ScheduleClassRow;
  initialDate: Date;
}

export function ClassNotesModal({ visible, onClose, cls, initialDate }: Props) {
  const { t: lt } = useLang();
  const [date, setDate] = useState(initialDate);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<ClassNoteFile[]>([]);
  const [loadingNote, setLoadingNote] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [uploading, setUploading] = useState(false);
  const [openingFile, setOpeningFile] = useState<string | null>(null);

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestContent = useRef(content);
  latestContent.current = content;

  // Load note whenever class or date changes
  const loadNote = useCallback(async () => {
    setLoadingNote(true);
    try {
      const notes = await teacher.classNotes(cls.id, isoDate(date));
      const note = notes[0] ?? null;
      setNoteId(note?.id ?? null);
      setContent(note?.content ?? '');
      setFiles(note?.files ?? []);
    } catch {
      setContent('');
      setFiles([]);
    }
    setLoadingNote(false);
    setSaveState('idle');
  }, [cls.id, date]);

  useEffect(() => {
    if (visible) {
      setDate(initialDate);
    }
  }, [visible, initialDate]);

  useEffect(() => {
    if (visible) loadNote();
  }, [visible, loadNote]);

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

  // Save immediately on blur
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
    // Flush any pending save before changing date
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

      // Make sure note exists before uploading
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

  const color = { 6: '#F59E0B', 7: '#10B981', 8: '#6366F1' }[cls.grade] ?? colors.accent;
  const gradeLabel = gradeFullSecundariaLine(cls.grade, lt);
  const timeLabel = cls.start_time
    ? `${cls.start_time}${cls.end_time ? `–${cls.end_time}` : ''}`
    : '';

  return (
    <Modal visible={visible} animationType="slide" transparent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }}>
        <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} />

        <View style={{
          backgroundColor: colors.bg,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          maxHeight: '90%',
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
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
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
              <TouchableOpacity
                onPress={() => changeWeek(-1)}
                style={{ padding: 8, borderRadius: 8 }}
              >
                <Ionicons name="chevron-back" size={16} color={colors.textPrimary} />
              </TouchableOpacity>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary, textTransform: 'capitalize' }}>
                  {formatDateLabel(date)}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => changeWeek(1)}
                style={{ padding: 8, borderRadius: 8 }}
              >
                <Ionicons name="chevron-forward" size={16} color={colors.textPrimary} />
              </TouchableOpacity>
            </View>

            {loadingNote ? (
              <ActivityIndicator color={colors.accent} style={{ marginVertical: 24 }} />
            ) : (
              <>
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
                  placeholder={
                    `Escribe los temas que verás en clase, actividades, objetivos del día, puntos clave que quieras recordar…`
                  }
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
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
