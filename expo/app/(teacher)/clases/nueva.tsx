import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';

export default function NuevaClase() {
  const router = useRouter();
  const [name, setName] = useState<string>('');
  const [subject, setSubject] = useState<string>('Historia de México');
  const [grade, setGrade] = useState<string>('2° B');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Nueva clase" showBack rightLabel="Guardar" rightAction={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Nombre del grupo</Text>
        <TextInput value={name} onChangeText={setName} placeholder="Ej: Grupo B" placeholderTextColor={colors.textMuted} style={input} />

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Materia</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['Historia de México', 'Biología', 'Matemáticas', 'Español'].map((s) => <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />)}
        </View>

        <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8 }]}>Grado y grupo</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['1° A', '1° B', '2° A', '2° B', '3° A', '3° B'].map((g) => <Chip key={g} label={g} active={grade === g} onPress={() => setGrade(g)} />)}
        </View>

        <View style={{ height: 24 }} />
        <PrimaryButton label="Crear clase" onPress={() => router.back()} />
      </ScrollView>
    </View>
  );
}
