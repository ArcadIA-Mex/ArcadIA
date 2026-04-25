import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function Login() {
  const router = useRouter();
  const { login, loginStatus } = useAuth();
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const handleLogin = async () => {
    setError('');
    if (!email || !password) {
      setError('Completa todos los campos para continuar.');
      return;
    }
    try {
      const u = await login({ email: email.trim(), password });
      if (u.role === 'docente') router.replace('/(teacher)/home');
      else if (u.role === 'director') router.replace('/(admin)/home');
      else router.replace('/(student)/home');
    } catch (e) {
      setError('No se pudo iniciar sesión. Verifica tus datos.');
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Iniciar sesión" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 32 }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 36, fontWeight: '900', color: colors.textPrimary, textAlign: 'center' }}>
            Arcad<Text style={{ color: colors.accent }}>IA</Text>
          </Text>
          <Text style={[typography.body, { textAlign: 'center', marginTop: 6, marginBottom: 28 }]}>
            IA educativa verificada por la SEP
          </Text>

          {error ? (
            <View style={{ marginBottom: 16 }}>
              <ErrorCard message={error} />
            </View>
          ) : null}

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Correo electrónico</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="tu@correo.com"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={input}
            testID="login-email"
          />

          <Text style={[typography.captionBold, { marginBottom: 6, marginTop: 16 }]}>Contraseña</Text>
          <View style={{ position: 'relative' }}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPw}
              style={[input, { paddingRight: 48 }]}
              testID="login-password"
            />
            <TouchableOpacity
              onPress={() => setShowPw((s) => !s)}
              style={{ position: 'absolute', right: 14, top: 14 }}
            >
              <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            onPress={() => router.push('/(auth)/forgot-password')}
            style={{ alignSelf: 'flex-end', marginTop: 12, marginBottom: 24 }}
          >
            <Text style={typography.link}>¿Olvidaste tu contraseña?</Text>
          </TouchableOpacity>

          <PrimaryButton
            label={loginStatus === 'pending' ? 'Iniciando...' : 'Iniciar sesión'}
            onPress={handleLogin}
            disabled={loginStatus === 'pending'}
            testID="login-submit"
          />

          <View style={{ marginTop: 32, paddingHorizontal: 8 }}>
            <Text style={[typography.caption, { textAlign: 'center', lineHeight: 18 }]}>
              Tu acceso fue creado por tu escuela. ¿Problemas? Habla con tu maestro/a.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
