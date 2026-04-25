import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';

export default function NuevaTarea() {
  const router = useRouter();
  const [title, setTitle] = useState<string>('');
  const [desc, setDesc] = useState<string>('');
  const [subject, setSubject] = useState<string>('Historia');
  const [groups, setGroups] = useState<string[]>(['2° B']);
  const [agents, setAgents] = useState<string[]>(['Resume']);

  const toggle = (list: string[], set: (l: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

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

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Materia</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['Historia', 'Biología', 'Matemáticas', 'Español'].map((s) => <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />)}
        </View>

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Grupo(s)</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['1° A', '2° A', '2° B', '3° A'].map((g) => <Chip key={g} label={g} active={groups.includes(g)} onPress={() => toggle(groups, setGroups, g)} />)}
        </View>

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Prompts IA permitidos</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['Explica', 'Resume', 'Analiza', 'Destaca', 'Planifica'].map((a) => (
            <Chip key={a} label={a} active={agents.includes(a)} onPress={() => toggle(agents, setAgents, a)} />
          ))}
        </View>

        <View style={{ height: 28 }} />
        <PrimaryButton label="Crear tarea" icon="add-circle" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
