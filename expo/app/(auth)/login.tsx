import { useRouter } from 'expo-router';
import { ChevronLeft, Eye, EyeOff } from 'lucide-react-native';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { ErrorCard } from '@/components/ui';
import { surface, ink, line, accent, input, type } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

export default function Login() {
  const router = useRouter();
  const { login, loginStatus, logout } = useAuth();
  const { t } = useLang();
  const { schoolType } = useSchoolType();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');

  const handleLogin = async () => {
    setError('');
    if (!email || !password) {
      setError(t('login.emptyError'));
      return;
    }
    try {
      const u = await login({ email: email.trim(), password });
      if (u.role === 'estudiante' && schoolType) {
        const accountLevel = (u.grade ?? 0) >= 10 ? 'preparatoria' : 'secundaria';
        if (accountLevel !== schoolType) {
          await logout();
          setError(`Esta cuenta es de ${accountLevel}. Por favor accede desde el sitio de ${accountLevel}.`);
          return;
        }
      }
      if (u.role === 'docente') router.replace('/(teacher)/home');
      else if (u.role === 'admin') router.replace('/(admin)/home');
      else router.replace('/(student)/home');
    } catch {
      setError(t('login.error'));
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
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ width: '100%', maxWidth: 400, paddingHorizontal: 24 }}>
            <Text style={[type.pageTitle, { marginBottom: 24 }]}>{t('login.title')}</Text>

            {error ? <View style={{ marginBottom: 16 }}><ErrorCard message={error} /></View> : null}

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('login.email')}</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={ink[300]}
              autoCapitalize="none"
              keyboardType="email-address"
              style={[input, { marginBottom: 16 }]}
              testID="login-email"
            />

            <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>{t('login.password')}</Text>
            <View style={{ position: 'relative', marginBottom: 8 }}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={ink[300]}
                secureTextEntry={!showPw}
                style={[input, { paddingRight: 40 }]}
                testID="login-password"
              />
              <TouchableOpacity onPress={() => setShowPw((s) => !s)} style={{ position: 'absolute', right: 10, top: 7 }}>
                {showPw ? <EyeOff size={16} color={ink[300]} strokeWidth={1.75} /> : <Eye size={16} color={ink[300]} strokeWidth={1.75} />}
              </TouchableOpacity>
            </View>

            <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')} style={{ alignSelf: 'flex-end', marginBottom: 24 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: accent.default }}>{t('login.forgot')}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loginStatus === 'pending'}
              style={{
                backgroundColor: accent.default,
                borderRadius: 6,
                height: 34,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: loginStatus === 'pending' ? 0.5 : 1,
              }}
              testID="login-submit"
            >
              <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>
                {loginStatus === 'pending' ? t('login.submitting') : t('login.submit')}
              </Text>
            </TouchableOpacity>

            <View style={{ marginTop: 24, alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 13, color: ink[300] }}>{t('login.noAccount')}</Text>
              <TouchableOpacity onPress={() => router.push('/(auth)/signup')}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: accent.default }}>{t('login.createAccount')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
