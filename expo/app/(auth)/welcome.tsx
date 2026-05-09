import { useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

function FadeInView({ children, delay }: { children: React.ReactNode; delay: number }) {
  const op = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(16)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 600, delay, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(ty, { toValue: 0, duration: 600, delay, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, [op, ty, delay]);
  return <Animated.View style={{ opacity: op, transform: [{ translateY: ty }] }}>{children}</Animated.View>;
}

export default function Welcome() {
  const router = useRouter();
  const { lang, toggle, t } = useLang();

  return (
    <View style={{ flex: 1, backgroundColor: '#EFF6FF' }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        {/* Top bar */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 22 }}>🌐</Text>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.textPrimary }}>
              Arcad<Text style={{ color: colors.accent }}>IA</Text>
            </Text>
          </View>
          <TouchableOpacity onPress={toggle} style={{
            flexDirection: 'row',
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.border,
            overflow: 'hidden',
            backgroundColor: '#FFFFFF',
          }}>
            {(['es', 'en'] as const).map((l) => (
              <View key={l} style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                backgroundColor: lang === l ? colors.accent : 'transparent',
              }}>
                <Text style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: lang === l ? '#FFFFFF' : colors.textMuted,
                  textTransform: 'uppercase',
                }}>{l}</Text>
              </View>
            ))}
          </TouchableOpacity>
        </View>

        {/* Hero section */}
        <View style={{ flex: 1, paddingHorizontal: 28, justifyContent: 'space-between', paddingBottom: 16 }}>
          <FadeInView delay={100}>
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <View style={{ backgroundColor: colors.accentBg, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6, marginBottom: 18 }}>
                <Text style={{ fontSize: 12, color: colors.accent, fontWeight: '700' }}>
                  Soluciones de IA para profesores y estudiantes
                </Text>
              </View>
              <Text style={{ fontSize: 34, fontWeight: '900', color: colors.textPrimary, textAlign: 'center', lineHeight: 42 }} testID="welcome-title">
                ¡Aprende con{'\n'}
                <Text style={{ color: colors.accent }}>Inteligencia Artificial!</Text>
              </Text>
              <Text style={{ marginTop: 14, fontSize: 15, color: colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>
                {t('welcome.tagline')}
              </Text>
            </View>
          </FadeInView>

          {/* CTA button */}
          <FadeInView delay={300}>
            <View style={{ gap: 12, marginTop: 32 }}>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                activeOpacity={0.85}
                testID="welcome-start"
                style={{
                  backgroundColor: colors.accent,
                  borderRadius: 14,
                  height: 56,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: colors.accent,
                  shadowOpacity: 0.3,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 6,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 17 }}>Comenzar ahora ›</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                activeOpacity={0.85}
                testID="welcome-login"
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  height: 52,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>{t('welcome.haveAccount')}</Text>
              </TouchableOpacity>
            </View>
          </FadeInView>

          {/* Feature cards */}
          <FadeInView delay={500}>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 28, justifyContent: 'center' }}>
              {[
                { emoji: '✨', label: 'IA que te entiende' },
                { emoji: '📖', label: 'Contenido SEP' },
                { emoji: '👥', label: 'Aprende con amigos' },
              ].map((f) => (
                <View key={f.label} style={{
                  flex: 1,
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  padding: 12,
                  alignItems: 'center',
                  gap: 6,
                  borderWidth: 1,
                  borderColor: colors.border,
                  shadowColor: '#000',
                  shadowOpacity: 0.04,
                  shadowRadius: 4,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 1,
                }}>
                  <Text style={{ fontSize: 22 }}>{f.emoji}</Text>
                  <Text style={{ fontSize: 11, color: colors.textSecondary, fontWeight: '600', textAlign: 'center' }}>{f.label}</Text>
                </View>
              ))}
            </View>
          </FadeInView>

          {/* Footer */}
          <View style={{ alignItems: 'center', marginTop: 20 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ fontSize: 14 }}>🏛️</Text>
              <Text style={{ fontSize: 12, color: colors.textMuted, fontStyle: 'italic' }}>
                {t('welcome.footer')}
              </Text>
            </View>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
