import { useRouter } from 'expo-router';
import { Shield, Cpu, BookOpen } from 'lucide-react-native';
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
                  {t('welcome.badge')}
                </Text>
              </View>
              <Text style={{ fontSize: 34, fontWeight: '900', color: colors.textPrimary, textAlign: 'center', lineHeight: 42 }} testID="welcome-title">
                {t('welcome.hero')}
              </Text>
              <Text style={{ marginTop: 14, fontSize: 15, color: colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>
                {t('welcome.tagline')}
              </Text>
            </View>
          </FadeInView>

          {/* CTA buttons */}
          <FadeInView delay={300}>
            <View style={{ gap: 12, marginTop: 32, alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/signup')}
                activeOpacity={0.85}
                testID="welcome-start"
                style={{
                  backgroundColor: colors.accent,
                  borderRadius: 14,
                  height: 50,
                  width: '100%',
                  maxWidth: 320,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: colors.accent,
                  shadowOpacity: 0.3,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 5,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>{t('welcome.start')} ›</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                activeOpacity={0.85}
                testID="welcome-login"
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  height: 46,
                  width: '100%',
                  maxWidth: 320,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>{t('welcome.haveAccount')}</Text>
              </TouchableOpacity>
            </View>
          </FadeInView>

          {/* Feature list */}
          <FadeInView delay={500}>
            <View style={{ marginTop: 36, alignSelf: 'center', width: 280, gap: 16 }}>
              {[
                { Icon: Shield,   label: t('welcome.feature1') },
                { Icon: Cpu,      label: t('welcome.feature2') },
                { Icon: BookOpen, label: t('welcome.feature3') },
              ].map(({ Icon, label }) => (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    backgroundColor: colors.accent + '22',
                    borderWidth: 1.5,
                    borderColor: colors.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    <Icon size={18} color={colors.accent} strokeWidth={2} />
                  </View>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, fontWeight: '600', flex: 1 }}>{label}</Text>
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
