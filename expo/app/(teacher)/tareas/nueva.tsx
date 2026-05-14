import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type ClassRow } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const AGENT_NAMES = ['Explica', 'Resume', 'Destaca', 'Planifica'];

export default function NuevaTarea() {
  const router = useRouter();
  const { t: lt } = useLang();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [classes, setClasses] = useState<ClassRow[]>([]);
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
  const [selectedAgents, setSelectedAgents] = useState<string[]>(['Resume']);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    teacher.classes()
      .then((cls) => {
        setClasses(cls);
        if (cls.length > 0) setSelectedGroups([`${cls[0].grade}-${cls[0].group_name}`]);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const toggle = (list: string[], set: (l: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const groupTargets = classes.map((c) => ({
    key: `${c.grade}-${c.group_name}`,
    label: `${gradeFullSecundariaLine(c.grade, lt)} · ${c.group_name}`,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Nueva tarea" showBack rightLabel="Guardar" rightAction={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Título</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="Ej: Ensayo de Historia" placeholderTextColor={colors.textMuted} style={input} />

        <Text style={[typography.captionBold, { marginTop: 16, marginBottom: 6 }]}>Descripción</Text>
        <TextInput
          value={desc}
          onChangeText={setDesc}
          placeholder="Instrucciones..."
          placeholderTextColor={colors.textMuted}
          multiline
          numberOfLines={5}
          style={[input, { height: 120, textAlignVertical: 'top', paddingTop: 12 }]}
        />

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Grupo(s)</Text>
        {loading ? (
          <ActivityIndicator color={colors.accent} size="small" />
        ) : groupTargets.length === 0 ? (
          <Text style={typography.caption}>No tienes clases creadas aún.</Text>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {groupTargets.map((g) => (
              <Chip key={g.key} label={g.label} active={selectedGroups.includes(g.key)} onPress={() => toggle(selectedGroups, setSelectedGroups, g.key)} />
            ))}
          </View>
        )}

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Prompts IA permitidos</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {AGENT_NAMES.map((a) => (
            <Chip key={a} label={a} active={selectedAgents.includes(a)} onPress={() => toggle(selectedAgents, setSelectedAgents, a)} />
          ))}
        </View>

        <View style={{ height: 28 }} />
        <PrimaryButton label="Crear tarea" icon="add-circle" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
