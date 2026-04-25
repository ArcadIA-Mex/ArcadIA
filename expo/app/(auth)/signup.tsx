import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, PrimaryButton, ProgressBar } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';

export interface SignupDraft {
  name: string;
  email: string;
  password: string;
}

export default function Signup() {
  const router = useRouter();
  const [name, setName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [confirm, setConfirm] = useState<string>('');
  const [agree, setAgree] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const strength = useMemo(() => {
    let s = 0;
    if (password.length >= 6) s++;
    if (password.length >= 10) s++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
    if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) s++;
    return s;
  }, [password]);
  const strengthColor = [colors.textMuted, colors.danger, colors.warning, '#A3E635', colors.accent][strength];

  const handleNext = () => {
    setError('');
    if (!name || !email || !password) return setError('Completa todos los campos.');
    if (password !== confirm) return setError('Las contraseñas no coinciden.');
    if (!agree) return setError('Debes aceptar los términos para continuar.');
    router.push({
      pathname: '/(auth)/signup-role',
      params: { name, email, password },
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Crear cuenta" showBack rightLabel="1 de 3" />
      <View style={{ paddingHorizontal: 20, paddingTop: 12 }}>
        <ProgressBar pct={33} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
          {error ? (
            <View style={{ marginBottom: 14 }}>
              <ErrorCard message={error} />
            </View>
          ) : null}

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Nombre completo</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Tu nombre" placeholderTextColor={colors.textMuted} style={input} />

          <Text style={[typography.captionBold, { marginBottom: 6, marginTop: 16 }]}>Correo electrónico</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="tu@correo.com"
            placeholderTextColor={colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={input}
          />

          <Text style={[typography.captionBold, { marginBottom: 6, marginTop: 16 }]}>Contraseña</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Mínimo 6 caracteres"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            style={input}
          />
          <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={{
                  flex: 1,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: i < strength ? strengthColor : colors.border,
                }}
              />
            ))}
          </View>

          <Text style={[typography.captionBold, { marginBottom: 6, marginTop: 16 }]}>Confirmar contraseña</Text>
          <TextInput
            value={confirm}
            onChangeText={setConfirm}
            placeholder="Repite tu contraseña"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            style={input}
          />

          <TouchableOpacity
            onPress={() => setAgree((a) => !a)}
            style={{ flexDirection: 'row', gap: 10, marginTop: 20, alignItems: 'flex-start' }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderRadius: 6,
                borderWidth: 2,
                borderColor: agree ? colors.accent : colors.border,
                backgroundColor: agree ? colors.accent : 'transparent',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 2,
              }}
            >
              {agree ? <Ionicons name="checkmark" size={14} color={colors.textInverse} /> : null}
            </View>
            <Text style={[typography.body, { flex: 1 }]}>
              Acepto los <Text style={typography.link}>Términos de uso</Text> y la{' '}
              <Text style={typography.link}>Política de privacidad</Text>.
            </Text>
          </TouchableOpacity>

          <View style={{ height: 28 }} />
          <PrimaryButton label="Continuar" onPress={handleNext} testID="signup-next" />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
