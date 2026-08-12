/**
 * Bulk Grading Screen — "Calificación Masiva con IA"
 *
 * Flow:
 *  1. Teacher picks an existing assignment (or goes standalone)
 *  2. Writes / confirms grading criteria (rubric)
 *  3. Uploads N documents (PDF / DOCX / TXT)
 *  4. Clicks "Calificar todo" → AI grades each doc sequentially
 *  5. Reviews per-doc results in an expandable table
 *  6. Downloads CSV
 */

import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, radius, typography } from '@/constants/theme';
import {
  teacher,
  type BulkDocumentUpload,
  type BulkGradeDocumentResult,
  type BulkGradeSession,
  type TeacherAssignmentListItem,
} from '@/lib/api';
import { RubricQuickPrompts } from '@/components/teacher/RubricQuickPrompts';

// ── Helpers ───────────────────────────────────────────────────────────────────

function scoreColor(pct: number | null): string {
  if (pct === null) return colors.textMuted;
  if (pct >= 80) return colors.success;
  if (pct >= 60) return '#f59e0b'; // amber
  return '#ef4444'; // red
}

function statusLabel(s: BulkGradeDocumentResult['status']): string {
  if (s === 'graded') return 'Calificado';
  if (s === 'grading') return 'Calificando…';
  if (s === 'error') return 'Error';
  return 'Pendiente';
}

function statusColor(s: BulkGradeDocumentResult['status']): string {
  if (s === 'graded') return colors.success;
  if (s === 'grading') return colors.warning;
  if (s === 'error') return '#ef4444';
  return colors.textMuted;
}

/** Read a web File and return { filename, mimeType, base64 } */
async function readFileAsBase64(file: File): Promise<{ filename: string; mimeType: string; base64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      resolve({ filename: file.name, mimeType: file.type || 'application/octet-stream', base64: result });
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

// ── Sub-components ────────────────────────────────────────────────────────────

function DocumentRow({
  doc,
  maxScore,
  onRename,
  onRemove,
  canEdit,
}: {
  doc: BulkGradeDocumentResult;
  maxScore: number;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  canEdit: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [nameInput, setNameInput] = useState(doc.student_name || '');

  const isGraded = doc.status === 'graded';
  const isError = doc.status === 'error';

  return (
    <View style={{
      backgroundColor: isGraded
        ? `${colors.success}08`
        : isError ? '#ef444408' : colors.bgCard,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: isGraded
        ? `${colors.success}30`
        : isError ? '#ef444430' : colors.border,
      marginBottom: 8,
      overflow: 'hidden',
    }}>
      {/* Header row */}
      <TouchableOpacity
        onPress={() => setExpanded((v) => !v)}
        style={{ flexDirection: 'row', alignItems: 'center', padding: 12, gap: 10 }}
      >
        {/* Avatar / icon */}
        <View style={{
          width: 36, height: 36, borderRadius: 18,
          backgroundColor: isGraded ? `${colors.success}20` : isError ? '#ef444420' : `${colors.accent}15`,
          alignItems: 'center', justifyContent: 'center',
        }}>
          {doc.status === 'grading'
            ? <ActivityIndicator size="small" color={colors.warning} />
            : <Ionicons
                name={isGraded ? 'document-text' : isError ? 'alert-circle' : 'document-outline'}
                size={18}
                color={isGraded ? colors.success : isError ? '#ef4444' : colors.accent}
              />}
        </View>

        <View style={{ flex: 1 }}>
          {editing ? (
            <TextInput
              value={nameInput}
              onChangeText={setNameInput}
              onBlur={() => {
                setEditing(false);
                if (nameInput.trim()) onRename(doc.id, nameInput.trim());
              }}
              autoFocus
              style={[input, { height: 32, padding: 4, fontSize: 13 }]}
              placeholderTextColor={colors.textMuted}
            />
          ) : (
            <Text style={typography.bodyBold} numberOfLines={1}>
              {doc.student_name || doc.filename}
            </Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: statusColor(doc.status) }} />
            <Text style={{ fontSize: 11, fontWeight: '600', color: statusColor(doc.status) }}>
              {statusLabel(doc.status)}
              {isGraded && doc.ai_score !== null ? ` · ${doc.ai_score}/${maxScore} (${doc.percentage}%)` : ''}
            </Text>
          </View>
          {doc.low_confidence && (
            <View style={{
              flexDirection: 'row', alignItems: 'center', gap: 3,
              backgroundColor: '#FEF3C7', borderRadius: 4,
              paddingHorizontal: 6, paddingVertical: 2,
              alignSelf: 'flex-start', marginTop: 4,
            }}>
              <Ionicons name="warning-outline" size={10} color="#92400E" />
              <Text style={{ fontSize: 10, fontWeight: '700', color: '#92400E' }}>
                Transcripción incierta — revisa
              </Text>
            </View>
          )}
        </View>

        {/* Edit name / remove buttons (before grading) */}
        {canEdit && !isGraded && (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <TouchableOpacity
              onPress={() => { setEditing(true); setNameInput(doc.student_name || ''); }}
              style={{ padding: 6 }}
            >
              <Ionicons name="pencil-outline" size={14} color={colors.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => onRemove(doc.id)} style={{ padding: 6 }}>
              <Ionicons name="trash-outline" size={14} color="#ef4444" />
            </TouchableOpacity>
          </View>
        )}
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
      </TouchableOpacity>

      {/* Expanded: feedback + per-question breakdown */}
      {expanded && isGraded && (
        <View style={{ paddingHorizontal: 12, paddingBottom: 14, gap: 10 }}>
          {/* Score bar */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[typography.captionBold, { fontSize: 13 }]}>Calificación:</Text>
            <Text style={{
              fontSize: 18, fontWeight: '800',
              color: scoreColor(doc.percentage),
            }}>
              {doc.ai_score}/{maxScore}
            </Text>
            <View style={{
              paddingHorizontal: 8, paddingVertical: 2,
              borderRadius: radius.full,
              backgroundColor: `${scoreColor(doc.percentage)}20`,
            }}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: scoreColor(doc.percentage) }}>
                {doc.percentage}%
              </Text>
            </View>
          </View>

          {/* Per-question breakdown */}
          {doc.per_question_scores && doc.per_question_scores.length > 0 && (
            <View style={{
              backgroundColor: colors.bgCardElevated,
              borderRadius: radius.sm,
              padding: 10, gap: 8,
            }}>
              <Text style={[typography.captionBold, { fontSize: 11, color: colors.textMuted }]}>
                DESGLOSE POR PREGUNTA
              </Text>
              {doc.per_question_scores.map((q, i) => (
                <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                  <View style={{
                    width: 22, height: 22, borderRadius: 11,
                    backgroundColor: scoreColor(q.maxPoints > 0 ? Math.round((q.score / q.maxPoints) * 100) : 0) + '25',
                    alignItems: 'center', justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <Text style={{
                      fontSize: 10, fontWeight: '800',
                      color: scoreColor(q.maxPoints > 0 ? Math.round((q.score / q.maxPoints) * 100) : 0),
                    }}>
                      {q.score}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.captionBold, { fontSize: 12 }]} numberOfLines={2}>
                      {q.question || `Pregunta ${i + 1}`}
                    </Text>
                    <Text style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 16, marginTop: 2 }}>
                      {q.feedback}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted, flexShrink: 0 }}>
                    {q.score}/{q.maxPoints}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {/* AI feedback */}
          {doc.ai_feedback && (
            <View style={{
              backgroundColor: `${colors.accent}10`,
              borderRadius: radius.sm,
              padding: 10,
              borderLeftWidth: 3,
              borderLeftColor: colors.accent,
            }}>
              <Text style={[typography.captionBold, { fontSize: 11, color: colors.accent, marginBottom: 4 }]}>
                OBSERVACIONES IA
              </Text>
              <Text style={[typography.body, { fontSize: 13, lineHeight: 19 }]}>
                {doc.ai_feedback}
              </Text>
            </View>
          )}
        </View>
      )}

      {/* Expanded: error message */}
      {expanded && isError && (
        <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
          <View style={{
            backgroundColor: '#ef444410', borderRadius: radius.sm, padding: 10,
            borderLeftWidth: 3, borderLeftColor: '#ef4444',
          }}>
            <Text style={{ fontSize: 12, color: '#ef4444', lineHeight: 17 }}>
              {doc.error_message || 'Error desconocido al procesar este documento.'}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ── Assignment picker modal ───────────────────────────────────────────────────

function AssignmentPickerModal({
  visible,
  assignments,
  onSelect,
  onClose,
}: {
  visible: boolean;
  assignments: TeacherAssignmentListItem[];
  onSelect: (a: TeacherAssignmentListItem | null) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{
        flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
        justifyContent: 'flex-end',
      }}>
        <View style={{
          backgroundColor: colors.bg,
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          maxHeight: '70%',
        }}>
          <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border,
          }}>
            <Text style={[typography.bodyBold, { fontSize: 16 }]}>Seleccionar tarea</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 12, gap: 8 }}>
            {/* Standalone option */}
            <TouchableOpacity
              onPress={() => { onSelect(null); onClose(); }}
              style={{
                padding: 14, borderRadius: radius.md,
                borderWidth: 1, borderColor: colors.border,
                backgroundColor: colors.bgCard,
              }}
            >
              <Text style={typography.bodyBold}>Sin tarea específica (modo libre)</Text>
              <Text style={[typography.caption, { marginTop: 2 }]}>
                La IA calificará basándose solo en tu rúbrica
              </Text>
            </TouchableOpacity>

            {assignments.map((a) => (
              <TouchableOpacity
                key={a.id}
                onPress={() => { onSelect(a); onClose(); }}
                style={{
                  padding: 14, borderRadius: radius.md,
                  borderWidth: 1, borderColor: colors.border,
                  backgroundColor: colors.bgCard,
                }}
              >
                <Text style={typography.bodyBold} numberOfLines={1}>{a.title}</Text>
                <Text style={[typography.caption, { marginTop: 2 }]}>
                  {a.subject} · Grado {a.grade} · Grupo {a.group_name} · Máx. {a.max_score} pts
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Past sessions modal ───────────────────────────────────────────────────────

function PastSessionsModal({
  visible,
  sessions,
  onOpen,
  onDelete,
  onClose,
}: {
  visible: boolean;
  sessions: BulkGradeSession[];
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' }}>
        <View style={{
          backgroundColor: colors.bg,
          borderTopLeftRadius: 20, borderTopRightRadius: 20,
          maxHeight: '70%',
        }}>
          <View style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
            padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border,
          }}>
            <Text style={[typography.bodyBold, { fontSize: 16 }]}>Sesiones anteriores</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={{ padding: 12, gap: 8 }}>
            {sessions.length === 0 && (
              <Text style={[typography.caption, { textAlign: 'center', padding: 20 }]}>
                No hay sesiones anteriores.
              </Text>
            )}
            {sessions.map((s) => (
              <View key={s.id} style={{
                flexDirection: 'row', alignItems: 'center', gap: 10,
                padding: 12, borderRadius: radius.md,
                borderWidth: 1, borderColor: colors.border,
                backgroundColor: colors.bgCard,
              }}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => { onOpen(s.id); onClose(); }}>
                  <Text style={typography.bodyBold} numberOfLines={1}>{s.title}</Text>
                  <Text style={[typography.caption, { marginTop: 2 }]}>
                    {s.graded_docs}/{s.total_docs} calificados · Máx. {s.max_score} pts
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 }}>
                    <View style={{
                      width: 6, height: 6, borderRadius: 3,
                      backgroundColor: s.status === 'completed' ? colors.success : s.status === 'processing' ? colors.warning : colors.textMuted,
                    }} />
                    <Text style={{ fontSize: 11, color: colors.textMuted }}>
                      {s.status === 'completed' ? 'Completada' : s.status === 'processing' ? 'En proceso' : 'Pendiente'}
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => onDelete(s.id)}
                  style={{ padding: 8 }}
                >
                  <Ionicons name="trash-outline" size={16} color="#ef4444" />
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

// ── Main screen ───────────────────────────────────────────────────────────────

type Step = 'setup' | 'upload' | 'review';

export default function BulkGradeScreen() {
  const router = useRouter();

  // Setup state
  const [step, setStep] = useState<Step>('setup');
  const [assignments, setAssignments] = useState<TeacherAssignmentListItem[]>([]);
  const [selectedAssignment, setSelectedAssignment] = useState<TeacherAssignmentListItem | null>(null);
  const [rubric, setRubric] = useState('');
  const [maxScore, setMaxScore] = useState('100');
  const [sessionTitle, setSessionTitle] = useState('');

  // Session / upload state
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [documents, setDocuments] = useState<BulkGradeDocumentResult[]>([]);
  const [uploading, setUploading] = useState(false);
  const [grading, setGrading] = useState(false);
  const [gradingProgress, setGradingProgress] = useState(0);
  const [gradingTotal, setGradingTotal] = useState(0);
  const [exporting, setExporting] = useState(false);

  // UI state
  const [showAssignmentPicker, setShowAssignmentPicker] = useState(false);
  const [showPastSessions, setShowPastSessions] = useState(false);
  const [pastSessions, setPastSessions] = useState<BulkGradeSession[]>([]);
  const [loadingPast, setLoadingPast] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useFocusEffect(
    useCallback(() => {
      teacher.assignments()
        .then(setAssignments)
        .catch(() => {});
    }, [])
  );

  // ── Handlers ────────────────────────────────────────────────────────────────

  const handleAssignmentSelect = (a: TeacherAssignmentListItem | null) => {
    setSelectedAssignment(a);
    if (a) {
      setMaxScore(String(a.max_score));
      setSessionTitle(a.title);
      // Pre-fill rubric hint
      if (!rubric) {
        setRubric(`Califica las respuestas según los criterios de la tarea "${a.title}" (${a.subject}). Máximo ${a.max_score} puntos.`);
      }
    }
  };

  const handleCreateSession = async () => {
    if (!rubric.trim()) {
      Alert.alert('Criterios requeridos', 'Describe cómo debe calificar la IA antes de continuar.');
      return;
    }
    const ms = Math.min(100, Math.max(1, Number(maxScore) || 100));
    const title = sessionTitle.trim() || selectedAssignment?.title || `Sesión ${new Date().toLocaleDateString('es-MX')}`;

    try {
      const res = await teacher.createBulkGradeSession({
        title,
        rubric: rubric.trim(),
        maxScore: ms,
        assignmentId: selectedAssignment?.id ?? null,
      });
      setSessionId(res.id);
      setStep('upload');
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo crear la sesión.');
    }
  };

  const handlePickFiles = () => {
    if (Platform.OS === 'web') {
      fileInputRef.current?.click();
    } else {
      Alert.alert('Sube documentos', 'La carga de archivos está disponible en la versión web.');
    }
  };

  const handleWebFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    if (!sessionId) return;

    // Validate count
    const currentCount = documents.length;
    if (currentCount + files.length > 30) {
      Alert.alert('Límite de documentos', `Máximo 30 documentos por sesión. Ya tienes ${currentCount}.`);
      return;
    }

    setUploading(true);
    try {
      const uploads: BulkDocumentUpload[] = [];
      for (const file of files) {
        const { filename, mimeType, base64 } = await readFileAsBase64(file);
        uploads.push({ filename, mime_type: mimeType, file_data: base64 });
      }

      const result = await teacher.uploadBulkDocuments(sessionId, uploads);

      // Refresh session documents
      const detail = await teacher.getBulkGradeSession(sessionId);
      setDocuments(detail.documents);

      const errors = result.uploaded.filter((u) => u.status === 'error');
      if (errors.length > 0) {
        Alert.alert(
          `${errors.length} archivo(s) con error`,
          errors.map((e) => `• ${e.filename}: ${e.error}`).join('\n'),
        );
      }
    } catch (e: unknown) {
      Alert.alert('Error al subir', e instanceof Error ? e.message : 'Error desconocido.');
    } finally {
      setUploading(false);
      // Reset input so same files can be picked again
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveDoc = async (docId: string) => {
    try {
      await teacher.deleteBulkDocument(docId);
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  const handleRenameDoc = async (docId: string, name: string) => {
    try {
      await teacher.updateBulkDocument(docId, { student_name: name });
      setDocuments((prev) =>
        prev.map((d) => d.id === docId ? { ...d, student_name: name } : d)
      );
    } catch {}
  };

  const handleGradeAll = async () => {
    if (!sessionId) return;
    const pending = documents.filter((d) => d.status === 'pending');
    if (pending.length === 0) {
      Alert.alert('Sin documentos', 'No hay documentos pendientes de calificación.');
      return;
    }

    setGrading(true);
    setGradingTotal(pending.length);
    setGradingProgress(0);

    // Mark all pending as "grading" optimistically
    setDocuments((prev) =>
      prev.map((d) => d.status === 'pending' ? { ...d, status: 'grading' as const } : d)
    );

    try {
      const result = await teacher.gradeBulkSession(sessionId);

      // Refresh final state
      const detail = await teacher.getBulkGradeSession(sessionId);
      setDocuments(detail.documents);
      setStep('review');

      const msg = result.errors > 0
        ? `${result.graded} documento(s) calificados. ${result.errors} con error.`
        : `¡${result.graded} documento(s) calificados con éxito!`;
      Alert.alert('Calificación completa', msg);
    } catch (e: unknown) {
      // Refresh anyway to show partial results
      try {
        const detail = await teacher.getBulkGradeSession(sessionId);
        setDocuments(detail.documents);
      } catch {}
      Alert.alert('Error', e instanceof Error ? e.message : 'Error al calificar con IA.');
    } finally {
      setGrading(false);
      setGradingProgress(0);
    }
  };

  const handleExportCsv = async () => {
    if (!sessionId) return;
    setExporting(true);
    try {
      const { csv, filename } = await teacher.bulkGradeCsv(sessionId);
      if (Platform.OS === 'web') {
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } else {
        Alert.alert('CSV listo', `Archivo: ${filename}\n\n${csv.slice(0, 400)}…`);
      }
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo exportar.');
    } finally {
      setExporting(false);
    }
  };

  const handleLoadPastSessions = async () => {
    setLoadingPast(true);
    try {
      const sessions = await teacher.bulkGradeSessions();
      setPastSessions(sessions);
      setShowPastSessions(true);
    } catch {}
    setLoadingPast(false);
  };

  const handleOpenPastSession = async (id: string) => {
    try {
      const detail = await teacher.getBulkGradeSession(id);
      setSessionId(id);
      setDocuments(detail.documents);
      setRubric(detail.session.rubric);
      setMaxScore(String(detail.session.max_score));
      setSessionTitle(detail.session.title);
      setStep(detail.session.status === 'completed' ? 'review' : 'upload');
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'No se pudo cargar la sesión.');
    }
  };

  const handleDeletePastSession = async (id: string) => {
    Alert.alert('Eliminar sesión', '¿Estás seguro? Se borrarán todos los documentos y calificaciones.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Eliminar', style: 'destructive',
        onPress: async () => {
          try {
            await teacher.deleteBulkSession(id);
            setPastSessions((prev) => prev.filter((s) => s.id !== id));
          } catch {}
        },
      },
    ]);
  };

  const handleReset = () => {
    setStep('setup');
    setSessionId(null);
    setDocuments([]);
    setSelectedAssignment(null);
    setRubric('');
    setMaxScore('100');
    setSessionTitle('');
  };

  // ── Derived state ─────────────────────────────────────────────────────────

  const pendingDocs = documents.filter((d) => d.status === 'pending');
  const gradedDocs = documents.filter((d) => d.status === 'graded');
  const errorDocs = documents.filter((d) => d.status === 'error');
  const ms = Math.min(100, Math.max(1, Number(maxScore) || 100));
  const avgScore = gradedDocs.length > 0
    ? Math.round(gradedDocs.reduce((sum, d) => sum + (d.ai_score ?? 0), 0) / gradedDocs.length)
    : null;
  const avgPct = gradedDocs.length > 0
    ? Math.round(gradedDocs.reduce((sum, d) => sum + (d.percentage ?? 0), 0) / gradedDocs.length)
    : null;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Calificación masiva de documentos" showBack />

      {/* Hidden file input for web */}
      {Platform.OS === 'web' && (
        <input
          ref={fileInputRef as React.RefObject<HTMLInputElement>}
          type="file"
          multiple
          accept=".pdf,.docx,.doc,.txt,.text,.md,.jpg,.jpeg,.png,.heic,.heif,.webp"
          style={{ display: 'none' }}
          onChange={handleWebFileChange as unknown as React.ChangeEventHandler<HTMLInputElement>}
        />
      )}

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">

        {/* ── Step indicator ─────────────────────────────────────────── */}
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 20 }}>
          {(['setup', 'upload', 'review'] as Step[]).map((s, i) => {
            const isActive = step === s;
            const isDone = ['setup', 'upload', 'review'].indexOf(step) > i;
            const labels = ['Configurar', 'Documentos', 'Resultados'];
            return (
              <React.Fragment key={s}>
                <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
                  <View style={{
                    width: 28, height: 28, borderRadius: 14,
                    backgroundColor: isDone ? colors.success : isActive ? colors.accent : colors.bgCardElevated,
                    alignItems: 'center', justifyContent: 'center',
                    borderWidth: isActive ? 0 : 1,
                    borderColor: isDone ? colors.success : colors.border,
                  }}>
                    {isDone
                      ? <Ionicons name="checkmark" size={14} color={colors.bg} />
                      : <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? colors.bg : colors.textMuted }}>
                          {i + 1}
                        </Text>}
                  </View>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: isActive ? colors.accent : colors.textMuted }}>
                    {labels[i]}
                  </Text>
                </View>
                {i < 2 && (
                  <View style={{
                    height: 1, flex: 0.3, marginTop: 14,
                    backgroundColor: isDone ? colors.success : colors.border,
                  }} />
                )}
              </React.Fragment>
            );
          })}
        </View>

        {/* ════════════════════════════════════════════════════════════
            STEP 1 — SETUP
        ════════════════════════════════════════════════════════════ */}
        {step === 'setup' && (
          <View style={{ gap: 16 }}>

            {/* Past sessions button */}
            <TouchableOpacity
              onPress={handleLoadPastSessions}
              disabled={loadingPast}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 6, paddingVertical: 10,
                borderRadius: radius.md, borderWidth: 1.5,
                borderColor: colors.border, borderStyle: 'dashed',
              }}
            >
              {loadingPast
                ? <ActivityIndicator size="small" color={colors.accent} />
                : <Ionicons name="time-outline" size={16} color={colors.accent} />}
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>
                Ver sesiones anteriores
              </Text>
            </TouchableOpacity>

            {/* Assignment selector */}
            <View>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>
                Tarea / examen de referencia (opcional)
              </Text>
              <TouchableOpacity
                onPress={() => setShowAssignmentPicker(true)}
                style={{
                  flexDirection: 'row', alignItems: 'center',
                  padding: 12, borderRadius: radius.md,
                  borderWidth: 1, borderColor: colors.border,
                  backgroundColor: colors.bgCard, gap: 10,
                }}
              >
                <Ionicons name="clipboard-outline" size={20} color={colors.accent} />
                <Text style={[typography.body, { flex: 1 }]} numberOfLines={1}>
                  {selectedAssignment ? selectedAssignment.title : 'Seleccionar tarea (opcional)'}
                </Text>
                <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
              </TouchableOpacity>
              {selectedAssignment && (
                <Text style={[typography.caption, { marginTop: 4, color: colors.accent }]}>
                  {selectedAssignment.subject} · Grado {selectedAssignment.grade} · Máx. {selectedAssignment.max_score} pts
                </Text>
              )}
            </View>

            {/* Session title */}
            <View>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>
                Nombre de esta sesión
              </Text>
              <TextInput
                value={sessionTitle}
                onChangeText={setSessionTitle}
                placeholder={selectedAssignment?.title ?? `Calificación ${new Date().toLocaleDateString('es-MX')}`}
                placeholderTextColor={colors.textMuted}
                style={[input]}
              />
            </View>

            {/* Max score */}
            <View>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>
                Puntaje máximo
              </Text>
              <TextInput
                value={maxScore}
                onChangeText={setMaxScore}
                keyboardType="numeric"
                style={[input, { width: 100 }]}
                placeholderTextColor={colors.textMuted}
              />
            </View>

            {/* Rubric */}
            <View>
              <Text style={[typography.captionBold, { marginBottom: 4 }]}>
                Criterios de calificación *
              </Text>
              <Text style={[typography.caption, { marginBottom: 8, lineHeight: 17 }]}>
                Escribe las instrucciones de evaluación. Puedes dar pesos, reglas específicas,
                penalizaciones, o incluso decir "1 punto por cada respuesta correcta". La IA seguirá
                exactamente lo que indiques.
              </Text>
              <RubricQuickPrompts onPick={setRubric} />
              <TextInput
                value={rubric}
                onChangeText={setRubric}
                multiline
                numberOfLines={6}
                placeholder={
                  `Ejemplos:\n• "Comprensión: 40 pts, Desarrollo: 35 pts, Ortografía: 25 pts. Descuenta 5 pts si falta evidencia."\n• "1 punto por cada respuesta correcta. 0 puntos si la respuesta está en blanco."\n• "Evalúa cada pregunta por separado. Penaliza con -5 si hay plagio."`
                }
                placeholderTextColor={colors.textMuted}
                style={[input, {
                  height: 140, textAlignVertical: 'top', paddingTop: 10,
                }]}
              />
            </View>

            <TouchableOpacity
              onPress={handleCreateSession}
              disabled={!rubric.trim()}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 8, paddingVertical: 14, borderRadius: radius.md,
                backgroundColor: rubric.trim() ? colors.accent : colors.bgCardElevated,
              }}
            >
              <Ionicons name="arrow-forward" size={18} color={rubric.trim() ? colors.bg : colors.textMuted} />
              <Text style={{
                color: rubric.trim() ? colors.bg : colors.textMuted,
                fontWeight: '700', fontSize: 15,
              }}>
                Continuar: subir documentos
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ════════════════════════════════════════════════════════════
            STEP 2 — UPLOAD DOCUMENTS
        ════════════════════════════════════════════════════════════ */}
        {step === 'upload' && (
          <View style={{ gap: 16 }}>

            {/* Session summary */}
            <View style={{
              backgroundColor: colors.accentBg, borderRadius: radius.lg, padding: 14,
              borderWidth: 1, borderColor: `${colors.accent}33`,
            }}>
              <Text style={[typography.captionBold, { color: colors.accent, marginBottom: 4 }]}>
                Sesión: {sessionTitle}
              </Text>
              <Text style={[typography.caption, { lineHeight: 17 }]} numberOfLines={2}>
                {rubric}
              </Text>
            </View>

            {/* Stats row */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[
                { label: 'Total', value: documents.length, color: colors.info },
                { label: 'Pendientes', value: pendingDocs.length, color: colors.textMuted },
                { label: 'Errores', value: errorDocs.length, color: '#ef4444' },
              ].map((s) => (
                <View key={s.label} style={{
                  flex: 1, backgroundColor: `${s.color}12`,
                  borderRadius: radius.md, padding: 10, alignItems: 'center',
                  borderWidth: 1, borderColor: `${s.color}30`,
                }}>
                  <Text style={{ fontSize: 18, fontWeight: '800', color: s.color }}>{s.value}</Text>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: s.color, marginTop: 2 }}>{s.label}</Text>
                </View>
              ))}
            </View>

            {/* Upload dropzone */}
            <TouchableOpacity
              onPress={handlePickFiles}
              disabled={uploading}
              style={{
                borderWidth: 2, borderStyle: 'dashed', borderColor: colors.accent,
                borderRadius: radius.lg, padding: 24, alignItems: 'center', gap: 8,
                backgroundColor: `${colors.accent}06`,
              }}
            >
              {uploading
                ? <ActivityIndicator color={colors.accent} />
                : <Ionicons name="cloud-upload-outline" size={32} color={colors.accent} />}
              <Text style={[typography.bodyBold, { color: colors.accent, textAlign: 'center' }]}>
                {uploading ? 'Subiendo documentos…' : 'Haz clic para subir documentos'}
              </Text>
              <Text style={[typography.caption, { textAlign: 'center' }]}>
                PDF · DOCX · TXT — Máximo 30 archivos, 10 MB c/u
              </Text>
              <Text style={[typography.caption, { textAlign: 'center', color: colors.textSecondary }]}>
                Trabajos escritos a mano: sube fotos JPG o PNG.{'\n'}
                La IA transcribe la escritura y califica según tu rúbrica.
              </Text>
            </TouchableOpacity>

            {/* Document list */}
            {documents.length > 0 && (
              <>
                <Text style={[typography.captionBold, { marginBottom: 2 }]}>
                  Documentos ({documents.length})
                </Text>
                {documents.map((doc) => (
                  <DocumentRow
                    key={doc.id}
                    doc={doc}
                    maxScore={ms}
                    onRename={handleRenameDoc}
                    onRemove={handleRemoveDoc}
                    canEdit={!grading}
                  />
                ))}
              </>
            )}

            {/* Empty state */}
            {documents.length === 0 && !uploading && (
              <View style={{
                padding: 24, alignItems: 'center', gap: 8,
                borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border,
              }}>
                <Ionicons name="documents-outline" size={36} color={colors.textMuted} />
                <Text style={[typography.caption, { textAlign: 'center' }]}>
                  Aún no hay documentos. Sube los trabajos de tus alumnos para continuar.
                </Text>
              </View>
            )}

            {/* Grade all button */}
            {pendingDocs.length > 0 && (
              <TouchableOpacity
                onPress={handleGradeAll}
                disabled={grading}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                  gap: 8, paddingVertical: 14, borderRadius: radius.md,
                  backgroundColor: grading ? colors.accentSoft : colors.accent,
                }}
              >
                {grading
                  ? <ActivityIndicator size="small" color={colors.bg} />
                  : <Ionicons name="sparkles" size={18} color={colors.bg} />}
                <Text style={{ color: colors.bg, fontWeight: '700', fontSize: 15 }}>
                  {grading
                    ? `Calificando ${gradedDocs.length + 1}/${pendingDocs.length + gradedDocs.length}…`
                    : `Calificar ${pendingDocs.length} documento(s) con IA`}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* ════════════════════════════════════════════════════════════
            STEP 3 — REVIEW RESULTS
        ════════════════════════════════════════════════════════════ */}
        {step === 'review' && (
          <View style={{ gap: 16 }}>

            {/* Summary stats */}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[
                { label: 'Calificados', value: gradedDocs.length, color: colors.success },
                {
                  label: 'Promedio',
                  value: avgScore !== null ? `${avgScore}/${ms}` : '—',
                  color: avgPct !== null ? scoreColor(avgPct) : colors.textMuted,
                },
                {
                  label: '% Promedio',
                  value: avgPct !== null ? `${avgPct}%` : '—',
                  color: avgPct !== null ? scoreColor(avgPct) : colors.textMuted,
                },
              ].map((s) => (
                <View key={s.label} style={{
                  flex: 1, backgroundColor: `${s.color}12`,
                  borderRadius: radius.md, padding: 10, alignItems: 'center',
                  borderWidth: 1, borderColor: `${s.color}30`,
                }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: s.color }}>{s.value}</Text>
                  <Text style={{ fontSize: 10, fontWeight: '600', color: s.color, marginTop: 2 }}>{s.label}</Text>
                </View>
              ))}
            </View>

            {/* Export CSV */}
            <TouchableOpacity
              onPress={handleExportCsv}
              disabled={exporting}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 8, paddingVertical: 12, borderRadius: radius.md,
                borderWidth: 2, borderColor: colors.accent,
                backgroundColor: 'transparent',
              }}
            >
              {exporting
                ? <ActivityIndicator size="small" color={colors.accent} />
                : <Ionicons name="download-outline" size={18} color={colors.accent} />}
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 14 }}>
                {exporting ? 'Exportando…' : 'Exportar resultados CSV'}
              </Text>
            </TouchableOpacity>

            {/* Document results */}
            <Text style={[typography.captionBold, { marginBottom: 2 }]}>
              Resultados ({documents.length})
            </Text>
            {documents.map((doc) => (
              <DocumentRow
                key={doc.id}
                doc={doc}
                maxScore={ms}
                onRename={handleRenameDoc}
                onRemove={handleRemoveDoc}
                canEdit={false}
              />
            ))}

            {/* Grade more (upload more documents) */}
            {pendingDocs.length > 0 && (
              <TouchableOpacity
                onPress={handleGradeAll}
                disabled={grading}
                style={{
                  flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                  gap: 8, paddingVertical: 14, borderRadius: radius.md,
                  backgroundColor: grading ? colors.accentSoft : colors.accent,
                }}
              >
                <Ionicons name="sparkles" size={18} color={colors.bg} />
                <Text style={{ color: colors.bg, fontWeight: '700', fontSize: 15 }}>
                  Calificar {pendingDocs.length} pendiente(s) más
                </Text>
              </TouchableOpacity>
            )}

            {/* New session */}
            <TouchableOpacity
              onPress={handleReset}
              style={{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                gap: 8, paddingVertical: 12, borderRadius: radius.md,
                borderWidth: 1.5, borderColor: colors.border,
              }}
            >
              <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
              <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 14 }}>
                Nueva sesión de calificación
              </Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* Modals */}
      <AssignmentPickerModal
        visible={showAssignmentPicker}
        assignments={assignments}
        onSelect={handleAssignmentSelect}
        onClose={() => setShowAssignmentPicker(false)}
      />
      <PastSessionsModal
        visible={showPastSessions}
        sessions={pastSessions}
        onOpen={handleOpenPastSession}
        onDelete={handleDeletePastSession}
        onClose={() => setShowPastSessions(false)}
      />
    </SafeAreaView>
  );
}
