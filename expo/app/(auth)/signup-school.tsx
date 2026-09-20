import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Chip, ErrorCard, ProgressBar } from '@/components/ui';
import { surface, ink, line, accent, input, type } from '@/constants/theme';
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

  const [code, setCode] = useState('');
  const [level, setLevel] = useState<Level>('Secundaria');
  const [grade, setGrade] = useState<number>(2);
  const [schoolName, setSchoolName] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [error, setError] = useState('');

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
    } catch {
      setError('No pudimos crear tu cuenta. Intenta de nuevo.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: surface.page }}>
      {/* Header */}
      <View style={{
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        borderBottomWidth: 1,
        borderBottomColor: line.default,
      }}>
        <TouchableOpacity onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <ChevronLeft size={16} color={ink[500]} strokeWidth={1.75} />
          <Text style={{ fontSize: 14, color: ink[500] }}>Atrás</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
        <Text style={{ fontSize: 13, color: ink[300] }}>3 de 3</Text>
      </View>

      <View style={{ paddingHorizontal: 24, paddingTop: 12 }}>
        <ProgressBar pct={100} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 24, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
          {error ? <View style={{ marginBottom: 14 }}><ErrorCard message={error} /></View> : null}

          {role !== 'director' ? (
            <>
              <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>Código de escuela</Text>
              <TextInput
                value={code}
                onChangeText={(t) => setCode(t.toUpperCase())}
                placeholder="ARC-2024"
                placeholderTextColor={ink[300]}
                autoCapitalize="characters"
                maxLength={10}
                style={input}
              />
              <Text style={{ fontSize: 13, color: ink[300], marginTop: 6 }}>Tu escuela te proporcionó este código.</Text>

              {role === 'estudiante' ? (
                <>
                  <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginTop: 20, marginBottom: 8 }}>Nivel escolar</Text>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {(['Primaria', 'Secundaria', 'Prepa'] as Level[]).map((l) => (
                      <Chip key={l} label={l} active={level === l} onPress={() => { setLevel(l); setGrade(GRADES[l][0]); }} />
                    ))}
                  </View>

                  <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginTop: 20, marginBottom: 8 }}>Grado</Text>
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
              <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>Nombre de la escuela</Text>
              <TextInput value={schoolName} onChangeText={setSchoolName} placeholder="Colegio..." placeholderTextColor={ink[300]} style={input} />
              <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginTop: 16, marginBottom: 6 }}>Ciudad</Text>
              <TextInput value={city} onChangeText={setCity} placeholder="Ciudad de México" placeholderTextColor={ink[300]} style={input} />
              <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginTop: 16, marginBottom: 6 }}>Estado</Text>
              <TextInput value={state} onChangeText={setState} placeholder="CDMX" placeholderTextColor={ink[300]} style={input} />
            </>
          )}

          <View style={{ height: 28 }} />
          <TouchableOpacity
            onPress={submit}
            style={{
              backgroundColor: accent.default,
              borderRadius: 6,
              height: 34,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            testID="school-submit"
          >
            <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>Crear cuenta</Text>
          </TouchableOpacity>
          <TouchableOpacity style={{ marginTop: 12, alignSelf: 'center' }} onPress={() => setCode('')}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: accent.default }}>No tengo código</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
