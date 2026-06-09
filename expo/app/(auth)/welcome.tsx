import { useRouter } from 'expo-router';
import { BookOpen, Cpu, GraduationCap, Shield, Zap } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS_ACCENT = '#4F46E5';
const HS_ACCENT_BG = '#EEF2FF';
const MS_ACCENT = colors.accent;
const MS_ACCENT_BG = colors.accentBg;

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
  const { t } = useLang();
  const { schoolType } = useSchoolType();
  const isPrepa = schoolType === 'preparatoria';

  const accent = isPrepa ? HS_ACCENT : MS_ACCENT;
  const accentBg = isPrepa ? HS_ACCENT_BG : MS_ACCENT_BG;
  const bgColor = isPrepa ? '#F5F3FF' : '#EFF6FF';

  const hero = isPrepa
    ? 'Tu asistente de IA para preparatoria'
    : t('welcome.hero');
  const tagline = isPrepa
    ? 'Cálculo, Física, Química y más — domina tu bachillerato con IA'
    : t('welcome.tagline');
  const badge = isPrepa ? 'Preparatoria · Bachillerato General' : t('welcome.badge');

  const features = isPrepa
    ? [
        { Icon: GraduationCap, label: 'Contenido de preparatoria SEP — cuarto a sexto semestre' },
        { Icon: Zap,           label: 'Agentes IA especializados en ciencias y humanidades' },
        { Icon: Shield,        label: 'Privado, seguro y solo para tu institución' },
      ]
    : [
        { Icon: Shield,   label: t('welcome.feature1') },
        { Icon: Cpu,      label: t('welcome.feature2') },
        { Icon: BookOpen, label: t('welcome.feature3') },
      ];

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        {/* Top bar */}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: colors.textPrimary }}>
              Arcad<Text style={{ color: accent }}>IA</Text>
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push('/(auth)/school-select')}
            style={{ backgroundColor: accentBg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: accent + '30' }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: accent }}>
              {isPrepa ? 'Preparatoria' : 'Secundaria'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={{ flex: 1, paddingHorizontal: 28, justifyContent: 'space-between', paddingBottom: 16 }}>
          <FadeInView delay={100}>
            <View style={{ alignItems: 'center', marginTop: 32 }}>
              <View style={{ backgroundColor: accentBg, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 6, marginBottom: 18, borderWidth: 1, borderColor: accent + '25' }}>
                <Text style={{ fontSize: 12, color: accent, fontWeight: '700' }}>{badge}</Text>
              </View>
              <Text style={{ fontSize: 34, fontWeight: '900', color: colors.textPrimary, textAlign: 'center', lineHeight: 42 }} testID="welcome-title">
                {hero}
              </Text>
              <Text style={{ marginTop: 14, fontSize: 15, color: colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>
                {tagline}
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
                  backgroundColor: accent,
                  borderRadius: 14,
                  height: 50,
                  width: '100%',
                  maxWidth: 320,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: accent,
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
              {features.map(({ Icon, label }) => (
                <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{
                    width: 36, height: 36, borderRadius: 8,
                    backgroundColor: accent + '22', borderWidth: 1.5, borderColor: accent,
                    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>
                    <Icon size={18} color={accent} strokeWidth={2} />
                  </View>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, fontWeight: '600', flex: 1 }}>{label}</Text>
                </View>
              ))}
            </View>
          </FadeInView>
        </View>
      </SafeAreaView>
    </View>
  );
}
