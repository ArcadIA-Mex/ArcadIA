import { useRouter } from 'expo-router';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ErrorCard } from '@/components/ui';
import { surface, ink, line, accent, input, type } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function Signup() {
  const router = useRouter();
  const { register, registerStatus, registerError } = useAuth();
  const { t } = useLang();
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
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
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/welcome'))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <ChevronLeft size={16} color={ink[500]} strokeWidth={1.75} />
          <Text style={{ fontSize: 14, color: ink[500] }}>{t('common.back')}</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
        <View style={{ width: 60 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingVertical: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%', maxWidth: 400, paddingHorizontal: 24 }}>
            <Text style={[type.pageTitle, { marginBottom: 8 }]}>{t('signup.title')}</Text>
            <Text style={[type.body, { marginBottom: 24 }]}>{t('signup.subtitle')}</Text>

            {error ? <View style={{ marginBottom: 16 }}><ErrorCard message={error} /></View> : null}

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('signup.accessCode')}</Text>
            <TextInput
              value={code}
              onChangeText={(v) => setCode(v.toUpperCase())}
              placeholder="ARC-XXXXXXXX"
              placeholderTextColor={ink[300]}
              autoCapitalize="characters"
              style={[input, { marginBottom: 16, letterSpacing: 1, fontWeight: '600' }]}
            />

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('signup.nombre')}</Text>
            <TextInput
              value={nombre}
              onChangeText={setNombre}
              placeholder={t('signup.nombrePh')}
              placeholderTextColor={ink[300]}
              style={[input, { marginBottom: 12 }]}
            />

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('signup.apellido')}</Text>
            <TextInput
              value={apellido}
              onChangeText={setApellido}
              placeholder={t('signup.apellidoPh')}
              placeholderTextColor={ink[300]}
              style={[input, { marginBottom: 12 }]}
            />

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('signup.email')}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={ink[300]}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[input, { marginBottom: 12 }]}
            />

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('signup.password')}</Text>
            <View style={{ position: 'relative', marginBottom: 24 }}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={ink[300]}
                secureTextEntry={!showPw}
                style={[input, { paddingRight: 40 }]}
              />
              <TouchableOpacity onPress={() => setShowPw((s) => !s)} style={{ position: 'absolute', right: 10, top: 7 }}>
                {showPw ? <EyeOff size={16} color={ink[300]} strokeWidth={1.75} /> : <Eye size={16} color={ink[300]} strokeWidth={1.75} />}
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              onPress={handleRegister}
              disabled={registerStatus === 'pending'}
              style={{
                backgroundColor: accent.default,
                borderRadius: 6,
                height: 34,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: registerStatus === 'pending' ? 0.5 : 1,
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>
                {registerStatus === 'pending' ? t('signup.submitting') : t('signup.submit')}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => router.back()} style={{ marginTop: 20, alignItems: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: accent.default }}>{t('signup.haveAccount')}</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
