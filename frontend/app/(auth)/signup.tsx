import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function Signup() {
  const router = useRouter();
  const { register, registerStatus, registerError } = useAuth();
  const { t } = useLang();
  const [code, setCode]         = useState('');
  const [email, setEmail]       = useState('');
  const [nombre, setNombre]     = useState('');
  const [apellido, setApellido] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw]     = useState(false);
  const [localError, setLocalError] = useState('');

  const error = localError || (registerError?.message ?? '');

  const handleRegister = async () => {
    setLocalError('');
    if (!code.trim() || !email.trim() || !nombre.trim() || !apellido.trim() || !password) {
      setLocalError(t('signup.emptyError'));
      return;
    }
    if (password.length < 8) {
      setLocalError(t('signup.passwordError'));
      return;
    }
    try {
      const u = await register({
        code: code.trim().toUpperCase(),
        email: email.trim(),
        nombre: nombre.trim(),
        apellido: apellido.trim(),
        password,
      });
      if (u.role === 'docente') router.replace('/(teacher)/home');
      else if (u.role === 'admin') router.replace('/(admin)/home');
      else router.replace('/(student)/home');
    } catch {
      // error shown via registerError
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('signup.title')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 24 }} keyboardShouldPersistTaps="handled">

          <Text style={{ fontSize: 28, fontWeight: '900', color: colors.textPrimary, marginBottom: 4 }}>
            Arcad<Text style={{ color: colors.accent }}>IA</Text>
          </Text>
          <Text style={[typography.body, { marginBottom: 24 }]}>
            {t('signup.subtitle')}
          </Text>

          {error ? <View style={{ marginBottom: 16 }}><ErrorCard message={error} /></View> : null}

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('signup.accessCode')}</Text>
          <TextInput
            value={code} onChangeText={(v) => setCode(v.toUpperCase())}
            placeholder="ARC-XXXXXXXX"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
            style={[input, { marginBottom: 16, letterSpacing: 2, fontWeight: '700' }]}
          />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('signup.nombre')}</Text>
          <TextInput value={nombre} onChangeText={setNombre} placeholder={t('signup.nombrePh')}
            placeholderTextColor={colors.textMuted} style={[input, { marginBottom: 12 }]} />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('signup.apellido')}</Text>
          <TextInput value={apellido} onChangeText={setApellido} placeholder={t('signup.apellidoPh')}
            placeholderTextColor={colors.textMuted} style={[input, { marginBottom: 12 }]} />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('signup.email')}</Text>
          <TextInput value={email} onChangeText={setEmail} placeholder="tu@correo.com"
            placeholderTextColor={colors.textMuted} keyboardType="email-address"
            autoCapitalize="none" style={[input, { marginBottom: 12 }]} />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('signup.password')}</Text>
          <View style={{ position: 'relative', marginBottom: 24 }}>
            <TextInput value={password} onChangeText={setPassword} placeholder="••••••••"
              placeholderTextColor={colors.textMuted} secureTextEntry={!showPw}
              style={[input, { paddingRight: 48 }]} />
            <TouchableOpacity onPress={() => setShowPw((s) => !s)} style={{ position: 'absolute', right: 14, top: 14 }}>
              <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>

          <PrimaryButton
            label={registerStatus === 'pending' ? t('signup.submitting') : t('signup.submit')}
            onPress={handleRegister}
            disabled={registerStatus === 'pending'}
          />

          <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, alignItems: 'center' }}>
            <Text style={typography.link}>{t('signup.haveAccount')}</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
