import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type KeyConcept } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const GRADES = [6, 7, 8] as const;

export default function Conceptos() {
  const { t: lt } = useLang();
  const [grade, setGrade] = useState<6 | 7 | 8>(7);
  const [subject, setSubject] = useState('');
  const [conceptInput, setConceptInput] = useState('');
  const [concepts, setConcepts] = useState<string[]>([]);
  const [existing, setExisting] = useState<KeyConcept[]>([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await teacher.concepts();
        setExisting(data);
      } catch {}
    })();
  }, []);

  // Auto-load concepts when grade+subject match an existing entry
  useEffect(() => {
    const found = existing.find(
      (c) =>
        c.grade === grade &&
        c.subject.toLowerCase() === subject.toLowerCase(),
    );
    if (found) setConcepts(found.concepts);
  }, [grade, subject, existing]);

  const addConcept = () => {
    const trimmed = conceptInput.trim();
    if (trimmed && !concepts.includes(trimmed)) {
      setConcepts([...concepts, trimmed]);
      setConceptInput('');
    }
  };

  const removeConcept = (c: string) => {
    setConcepts(concepts.filter((x) => x !== c));
  };

  const save = async () => {
    if (!subject.trim()) return;
    setLoading(true);
    try {
      await teacher.setConcepts({
        grade,
        subject: subject.trim(),
        concepts,
      });
      setSaved(true);
      const updated = await teacher.concepts();
      setExisting(updated);
      setTimeout(() => setSaved(false), 2500);
    } catch {}
    setLoading(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Conceptos clave" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.caption, { marginBottom: 20 }]}>
          Define los conceptos que tus alumnos deben estudiar para cada materia y grado.
          La IA los usará como contexto en sus respuestas.
        </Text>

        {/* Grade selector */}
        <Text style={[typography.captionBold, { marginBottom: 8 }]}>Grado</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
          {GRADES.map((g) => (
            <TouchableOpacity
              key={g}
              onPress={() => setGrade(g)}
              style={{
                flex: 1,
                paddingVertical: 10,
                paddingHorizontal: 6,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: grade === g ? colors.accent + '22' : colors.bgCard,
                borderWidth: 1,
                borderColor: grade === g ? colors.accent : colors.border,
                minHeight: 56,
              }}
            >
              <Text
                style={{
                  color: grade === g ? colors.accent : colors.textMuted,
                  fontWeight: '800',
                  fontSize: 10,
                  textAlign: 'center',
                }}
                numberOfLines={3}
              >
                {gradeFullSecundariaLine(g, lt)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Subject input */}
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Materia</Text>
        <TextInput
          value={subject}
          onChangeText={setSubject}
          placeholder="Ej. Historia de México"
          placeholderTextColor={colors.textMuted}
          style={[input, { marginBottom: 16 }]}
        />

        {/* Concept input */}
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Agregar concepto</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          <TextInput
            value={conceptInput}
            onChangeText={setConceptInput}
            placeholder="Ej. Revolución Industrial"
            placeholderTextColor={colors.textMuted}
            style={[input, { flex: 1 }]}
            onSubmitEditing={addConcept}
            returnKeyType="done"
          />
          <TouchableOpacity
            onPress={addConcept}
            style={{
              width: 52,
              height: 52,
              borderRadius: 12,
              backgroundColor: colors.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="add" size={24} color="#000" />
          </TouchableOpacity>
        </View>

        {/* Concept tag list */}
        {concepts.length > 0 && (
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
            <Text style={[typography.captionBold, { marginBottom: 10 }]}>
              Conceptos agregados ({concepts.length})
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {concepts.map((c) => (
                <TouchableOpacity
                  key={c}
                  onPress={() => removeConcept(c)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors.accent + '22',
                    borderWidth: 1,
                    borderColor: colors.accent,
                  }}
                >
                  <Text
                    style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}
                  >
                    {c}
                  </Text>
                  <Ionicons name="close" size={12} color={colors.accent} />
                </TouchableOpacity>
              ))}
            </View>
            <Text style={[typography.caption, { marginTop: 10, fontStyle: 'italic' }]}>
              Toca un concepto para eliminarlo
            </Text>
          </View>
        )}

        {/* Save button */}
        <TouchableOpacity
          onPress={save}
          disabled={loading || !subject.trim()}
          style={{
            padding: 16,
            borderRadius: 12,
            alignItems: 'center',
            backgroundColor: saved
              ? '#10B981'
              : !subject.trim()
                ? colors.bgCardElevated
                : colors.accent,
            opacity: loading ? 0.6 : 1,
            marginBottom: 24,
          }}
        >
          {loading ? (
            <ActivityIndicator color="#000" />
          ) : (
            <Text
              style={{
                color:
                  saved || !subject.trim() ? colors.textMuted : '#000',
                fontWeight: '800',
                fontSize: 16,
              }}
            >
              {saved ? '¡Guardado!' : 'Guardar conceptos'}
            </Text>
          )}
        </TouchableOpacity>

        {/* Existing configurations */}
        {existing.length > 0 && (
          <View>
            <Text style={[typography.captionBold, { marginBottom: 10 }]}>
              Configuraciones guardadas
            </Text>
            {existing.map((e) => (
              <TouchableOpacity
                key={e.id}
                onPress={() => {
                  setGrade(e.grade as 6 | 7 | 8);
                  setSubject(e.subject);
                  setConcepts(e.concepts);
                }}
                style={{
                  backgroundColor: colors.bgCard,
                  padding: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: colors.border,
                  marginBottom: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: 4,
                  }}
                >
                  <Text style={typography.captionBold} numberOfLines={2}>
                    {gradeFullSecundariaLine(e.grade, lt)} · {e.subject}
                  </Text>
                  <Text style={[typography.caption, { color: colors.accent }]}>
                    {e.concepts.length} conceptos
                  </Text>
                </View>
                <Text style={typography.caption} numberOfLines={1}>
                  {e.concepts.slice(0, 4).join(', ')}
                  {e.concepts.length > 4 ? '…' : ''}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
