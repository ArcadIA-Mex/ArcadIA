import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { Chip, ErrorCard, PrimaryButton, ProgressBar } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { useAuth, type Level, type UserRole } from '@/providers/AuthProvider';

const GRADES: Record<Level, number[]> = {
  Primaria: [1, 2, 3, 4, 5, 6],
  Secundaria: [1, 2, 3],
  Prepa: [1, 2, 3],
};

export default function SignupSchool() {
  const router = useRouter();
  const { signup } = useAuth();
  const params = useLocalSearchParams<{ name: string; email: string; password: string; role: UserRole }>();
  const role = (params.role ?? 'estudiante') as UserRole;

  const [code, setCode] = useState<string>('');
  const [level, setLevel] = useState<Level>('Secundaria');
  const [grade, setGrade] = useState<number>(2);
  const [schoolName, setSchoolName] = useState<string>('');
  const [city, setCity] = useState<string>('');
  const [state, setState] = useState<string>('');
  const [error, setError] = useState<string>('');

  const submit = async () => {
    setError('');
    try {
      const u = await signup({
        name: params.name ?? 'Usuario',
        email: params.email ?? 'user@example.com',
        role,
        level,
        grade: grade as 1 | 2 | 3,
        schoolCode: code || undefined,
        schoolName: schoolName || 'Colegio San Patricio',
      });
      if (u.role === 'docente') router.replace('/(teacher)/home');
      else if (u.role === 'director') router.replace('/(admin)/home');
      else router.replace('/(student)/home');
    } catch (e) {
      setError('No pudimos crear tu cuenta. Intenta de nuevo.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Crear cuenta" showBack rightLabel="3 de 3" />
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <ProgressBar pct={100} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {error ? <View style={{ marginBottom: 14 }}><ErrorCard message={error} /></View> : null}

          {role !== 'director' ? (
            <>
              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Código de escuela</Text>
              <TextInput
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                placeholder="ARC-2024"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                maxLength={10}
                style={input}
              />
              <Text style={[typography.caption, { marginTop: 6 }]}>Tu escuela te proporcionó este código.</Text>

              {role === 'estudiante' ? (
                <>
                  <Text style={[typography.captionBold, { marginTop: 20, marginBottom: 8 }]}>Nivel escolar</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(['Primaria', 'Secundaria', 'Prepa'] as Level[]).map((l) => (
                      <Chip key={l} label={l} active={level === l} onPress={() => { setLevel(l); setGrade(GRADES[l][0]); }} />
                    ))}
                  </View>

                  <Text style={[typography.captionBold, { marginTop: 20, marginBottom: 8 }]}>Grado</Text>
                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                    {GRADES[level].map((g) => (
                      <Chip key={g} label={`${g}°`} active={grade === g} onPress={() => setGrade(g)} />
                    ))}
                  </View>
                </>
              ) : null}
            </>
          ) : (
            <>
              <Text style={[typography.captionBold, { marginBottom: 6 }]}>Nombre de la escuela</Text>
              <TextInput value={schoolName} onChangeText={setSchoolName} placeholder="Colegio..." placeholderTextColor={colors.textMuted} style={input} />
              <Text style={[typography.captionBold, { marginTop: 16, marginBottom: 6 }]}>Ciudad</Text>
              <TextInput value={city} onChangeText={setCity} placeholder="Ciudad de México" placeholderTextColor={colors.textMuted} style={input} />
              <Text style={[typography.captionBold, { marginTop: 16, marginBottom: 6 }]}>Estado</Text>
              <TextInput value={state} onChangeText={setState} placeholder="CDMX" placeholderTextColor={colors.textMuted} style={input} />
            </>
          )}

          <View style={{ height: 28 }} />
          <PrimaryButton label="Crear cuenta" onPress={submit} testID="school-submit" />
          <TouchableOpacity style={{ marginTop: 12, alignSelf: 'center' }} onPress={() => setCode('')}>
            <Text style={typography.link}>No tengo código</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
