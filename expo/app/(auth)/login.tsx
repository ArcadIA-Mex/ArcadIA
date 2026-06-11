import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Eye, EyeOff } from 'lucide-react-native';
import { ErrorCard, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

export default function Login() {
  const router = useRouter();
  const { login, loginStatus, logout } = useAuth();
  const { t } = useLang();
  const { schoolType } = useSchoolType();
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPw, setShowPw] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  const handleLogin = async () => {
    setError('');
    if (!email || !password) {
      setError(t('login.emptyError'));
      return;
    }
    try {
      const u = await login({ email: email.trim(), password });
      // Students must access via their matching site — derive from grade, not DB school_type
      // (school_type defaults to 'secundaria' in DB, so we trust grade instead)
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
    } catch (e) {
      setError(t('login.error'));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      {/* Top bar */}
      <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bg }}>
        <View style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}>
          <View style={{ flex: 1 }}>
            <TouchableOpacity onPress={() => router.canGoBack() ? router.back() : router.replace('/(auth)/welcome')} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontSize: 16, color: colors.textPrimary, fontWeight: '600' }}>{t('common.back')}</Text>
            </TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.textPrimary }}>
              Arcad<Text style={{ color: colors.accent }}>IA</Text>
            </Text>
          </View>
          <View style={{ flex: 1 }} />
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingTop: 32, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', maxWidth: 460, paddingHorizontal: 24 }}>
          {/* Title */}
          <View style={{ marginBottom: 28, alignItems: 'center' }}>
            <Text style={{ fontSize: 28, fontWeight: '900', color: colors.textPrimary, textAlign: 'center' }}>
              {t('login.title')}
            </Text>
          </View>

          {error ? <View style={{ marginBottom: 16 }}><ErrorCard message={error} /></View> : null}

          {/* Email */}
          <Text style={[typography.captionBold, { marginBottom: 8, fontSize: 13 }]}>{t('login.email')}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="tu@correo.com"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
            style={[input, { marginBottom: 16 }]}
            testID="login-email"
          />

          {/* Password */}
          <Text style={[typography.captionBold, { marginBottom: 8, fontSize: 13 }]}>{t('login.password')}</Text>
          <View style={{ position: 'relative', marginBottom: 8 }}>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPw}
              style={[input, { paddingRight: 52 }]}
              testID="login-password"
            />
            <TouchableOpacity onPress={() => setShowPw((s) => !s)} style={{ position: 'absolute', right: 14, top: 14 }}>
              {showPw ? <EyeOff size={22} color={colors.textMuted} /> : <Eye size={22} color={colors.textMuted} />}
            </TouchableOpacity>
          </View>

          {/* Forgot password */}
          <TouchableOpacity onPress={() => router.push('/(auth)/forgot-password')} style={{ alignSelf: 'flex-end', marginBottom: 28 }}>
            <Text style={[typography.link, { fontSize: 13 }]}>{t('login.forgot')}</Text>
          </TouchableOpacity>

          {/* Submit */}
          <PrimaryButton
            label={loginStatus === 'pending' ? t('login.submitting') : t('login.submit')}
            onPress={handleLogin}
            disabled={loginStatus === 'pending'}
            testID="login-submit"
          />

          {/* Footer */}
          <View style={{ marginTop: 28, alignItems: 'center', gap: 8 }}>
            <Text style={[typography.caption, { textAlign: 'center', lineHeight: 18 }]}>
              {t('login.footer')}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={typography.caption}>{t('login.noAccount')}</Text>
              <TouchableOpacity onPress={() => router.push('/(auth)/signup')}>
                <Text style={[typography.link, { fontSize: 12 }]}>{t('login.createAccount')}</Text>
              </TouchableOpacity>
            </View>
          </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
