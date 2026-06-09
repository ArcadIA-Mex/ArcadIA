import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { teacher } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const SUBJECTS_SEC = [
  'Saberes y Pensamiento Científico', 'Lenguajes', 'Ética, Naturaleza y Sociedades',
  'De lo Humano y lo Comunitario', 'Nuestro Libro de Proyectos', 'Projects and Readings',
  'Matemáticas', 'Historia', 'Geografía',
];
const SUBJECTS_PREP = [
  'Matemáticas', 'Física', 'Química', 'Biología', 'Cálculo',
  'Taller de Lectura y Redacción', 'Literatura', 'Inglés',
  'Historia de México', 'Historia Universal', 'Ciencias Sociales',
  'Filosofía y Ética', 'Economía', 'Derecho', 'Ecología',
  'Metodología de la Investigación', 'Ciencias de la Salud', 'Desarrollo Comunitario',
];
const GRADES = [6, 7, 8, 10, 11, 12];

export default function NuevaClase() {
  const router = useRouter();
  const { t: lt } = useLang();
  const [groupName, setGroupName] = useState('');
  const subjectList = grade >= 10 ? SUBJECTS_PREP : SUBJECTS_SEC;
  const [subject, setSubject] = useState(SUBJECTS_SEC[0]);
  const [grade, setGrade] = useState(7);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const g = groupName.trim();
    if (!g) { Alert.alert('Falta el nombre del grupo', 'Escribe el nombre del grupo, por ejemplo: A, B, Matutino.'); return; }
    setSaving(true);
    try {
      await teacher.createClass({ grade, group_name: g, subject });
      router.back();
    } catch (e: any) {
      Alert.alert('Error', e.message ?? 'No se pudo crear la clase.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Nueva clase" showBack rightLabel={saving ? '…' : 'Guardar'} rightAction={save} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Nombre del grupo</Text>
        <TextInput
          value={groupName}
          onChangeText={setGroupName}
          placeholder="Ej: A, B, Matutino..."
          placeholderTextColor={colors.textMuted}
          style={input}
          maxLength={20}
        />

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 6 }]}>Secundaria</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {[6, 7, 8].map((g) => (
            <Chip key={g} label={gradeFullSecundariaLine(g, lt)} active={grade === g} onPress={() => { setGrade(g); setSubject(SUBJECTS_SEC[0]); }} />
          ))}
        </View>
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Preparatoria</Text>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
          {[10, 11, 12].map((g) => (
            <Chip key={g} label={gradeFullSecundariaLine(g, lt)} active={grade === g} onPress={() => { setGrade(g); setSubject(SUBJECTS_PREP[0]); }} />
          ))}
        </View>

        <Text style={[typography.captionBold, { marginTop: 10, marginBottom: 8 }]}>Materia</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {subjectList.map((s) => (
            <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
          ))}
        </View>

        <View style={{ height: 24 }} />
        <PrimaryButton label={saving ? 'Guardando…' : 'Crear clase'} onPress={save} />
      </ScrollView>
    </View>
  );
}
