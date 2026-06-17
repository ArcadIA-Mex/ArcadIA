import { useRouter } from 'expo-router';
import { BookOpen, Cpu, Shield } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const MS_ACCENT = colors.accent;
const MS_ACCENT_BG = colors.accentBg;
const MS_BG = '#F0FBF9';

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

function FeatureCard({ Icon, title, desc }: {
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth: number }>;
  title: string;
  desc: string;
}) {
  return (
    <View style={{
      flex: 1,
      backgroundColor: '#FFFFFF',
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: MS_ACCENT + '20',
      shadowColor: MS_ACCENT,
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 2,
      alignItems: 'flex-start',
      gap: 10,
    }}>
      <View style={{
        width: 40, height: 40, borderRadius: 10,
        backgroundColor: MS_ACCENT_BG,
        borderWidth: 1.5, borderColor: MS_ACCENT + '30',
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={20} color={MS_ACCENT} strokeWidth={2} />
      </View>
      <Text style={{ fontSize: 12, fontWeight: '800', color: MS_ACCENT, letterSpacing: 0.8, textTransform: 'uppercase' }}>
        {title}
      </Text>
      <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17, fontWeight: '500' }}>
        {desc}
      </Text>
    </View>
  );
}

export default function MiddleSchoolLogin() {
  const router = useRouter();
  const { t } = useLang();
  const { setSchoolType } = useSchoolType();

  useEffect(() => { setSchoolType('secundaria'); }, []);

  const features = [
    { Icon: Shield,   title: 'Datos protegidos', desc: t('welcome.feature1') },
    { Icon: Cpu,      title: 'LLM privado',       desc: t('welcome.feature2') },
    { Icon: BookOpen, title: 'Todo en un lugar',  desc: t('welcome.feature3') },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: MS_BG }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: MS_BG }}>
        <View style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10,
        }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.5 }}>
            Arcad<Text style={{ color: MS_ACCENT }}>IA</Text>
          </Text>
          <TouchableOpacity
            onPress={() => router.push('/(auth)/welcome')}
            style={{
              backgroundColor: MS_ACCENT_BG, borderRadius: 999,
              paddingHorizontal: 12, paddingVertical: 5,
              borderWidth: 1, borderColor: MS_ACCENT + '30',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: MS_ACCENT }}>Secundaria</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={{ paddingHorizontal: 24, paddingBottom: 40 }}>

          <FadeInView delay={80}>
            <View style={{ alignItems: 'center', paddingTop: 32, paddingBottom: 28 }}>
              <View style={{
                backgroundColor: MS_ACCENT_BG, borderRadius: 999,
                paddingHorizontal: 14, paddingVertical: 6,
                marginBottom: 20, borderWidth: 1, borderColor: MS_ACCENT + '28',
              }}>
                <Text style={{ fontSize: 11, color: MS_ACCENT, fontWeight: '700', letterSpacing: 0.5 }}>
                  {t('welcome.badge')}
                </Text>
              </View>
              <Text style={{
                fontSize: 32, fontWeight: '900', color: colors.textPrimary,
                textAlign: 'center', lineHeight: 38, letterSpacing: -0.8, maxWidth: 340,
              }}>
                {t('welcome.hero')}
              </Text>
              <View style={{ height: 4, width: 60, borderRadius: 2, backgroundColor: MS_ACCENT + 'AA', marginTop: 14, marginBottom: 14 }} />
              <Text style={{ fontSize: 14, color: colors.textSecondary, textAlign: 'center', lineHeight: 22, maxWidth: 300 }}>
                {t('welcome.tagline')}
              </Text>
            </View>
          </FadeInView>

          <FadeInView delay={220}>
            <View style={{ alignItems: 'center', gap: 11, marginBottom: 36 }}>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/signup')}
                activeOpacity={0.85}
                style={{
                  backgroundColor: MS_ACCENT, borderRadius: 14, height: 52,
                  width: '100%', maxWidth: 340, alignItems: 'center', justifyContent: 'center',
                  shadowColor: MS_ACCENT, shadowOpacity: 0.32, shadowRadius: 12,
                  shadowOffset: { width: 0, height: 5 }, elevation: 6,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>{t('welcome.start')} ›</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                activeOpacity={0.85}
                style={{
                  backgroundColor: '#FFFFFF', borderRadius: 14, height: 48,
                  width: '100%', maxWidth: 340, alignItems: 'center', justifyContent: 'center',
                  borderWidth: 1.5, borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>{t('welcome.haveAccount')}</Text>
              </TouchableOpacity>
            </View>
          </FadeInView>

          <FadeInView delay={380}>
            <View style={{ marginBottom: 8 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted, letterSpacing: 1.8, textTransform: 'uppercase', textAlign: 'center', marginBottom: 14 }}>
                LO QUE INCLUYE
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {features.map(({ Icon, title, desc }) => (
                  <FeatureCard key={title} Icon={Icon} title={title} desc={desc} />
                ))}
              </View>
            </View>
          </FadeInView>

        </View>
      </ScrollView>
      <SafeAreaView edges={['bottom']} style={{ backgroundColor: MS_BG }} />
    </View>
  );
}
