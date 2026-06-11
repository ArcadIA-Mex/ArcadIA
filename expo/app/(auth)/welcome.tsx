import { useRouter } from 'expo-router';
import { BookOpen, Cpu, GraduationCap, Shield, Zap } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS_ACCENT = '#5B21B6';
const HS_ACCENT_MID = '#7C3AED';
const HS_ACCENT_BG = '#EDE9FE';
const HS_BG = '#F5F3FF';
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

function FeatureCard({ Icon, title, desc, accent, accentBg }: {
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth: number }>;
  title: string;
  desc: string;
  accent: string;
  accentBg: string;
}) {
  return (
    <View style={{
      flex: 1,
      backgroundColor: '#FFFFFF',
      borderRadius: 16,
      padding: 16,
      borderWidth: 1,
      borderColor: accent + '20',
      shadowColor: accent,
      shadowOpacity: 0.08,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 3 },
      elevation: 2,
      alignItems: 'flex-start',
      gap: 10,
    }}>
      <View style={{
        width: 40, height: 40, borderRadius: 10,
        backgroundColor: accentBg,
        borderWidth: 1.5, borderColor: accent + '30',
        alignItems: 'center', justifyContent: 'center',
      }}>
        <Icon size={20} color={accent} strokeWidth={2} />
      </View>
      <Text style={{ fontSize: 12, fontWeight: '800', color: accent, letterSpacing: 0.8, textTransform: 'uppercase' }}>
        {title}
      </Text>
      <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17, fontWeight: '500' }}>
        {desc}
      </Text>
    </View>
  );
}

export default function Welcome() {
  const router = useRouter();
  const { t } = useLang();
  const { schoolType } = useSchoolType();
  const isPrepa = schoolType === 'preparatoria';

  const accent = isPrepa ? HS_ACCENT_MID : MS_ACCENT;
  const accentBg = isPrepa ? HS_ACCENT_BG : MS_ACCENT_BG;
  const bgColor = isPrepa ? HS_BG : MS_BG;

  const badge = isPrepa ? 'Preparatoria · Bachillerato General' : t('welcome.badge');
  const hero = isPrepa ? '¡Domina tu preparatoria con Inteligencia Artificial!' : t('welcome.hero');
  const tagline = isPrepa
    ? 'Cálculo, Física, Química y más — apoyo inteligente para cada materia'
    : t('welcome.tagline');

  const features = isPrepa
    ? [
        { Icon: GraduationCap, title: 'Contenido SEP', desc: 'Cuarto a sexto grado de preparatoria' },
        { Icon: Zap,           title: 'IA Especializada', desc: 'Agentes para ciencias y humanidades' },
        { Icon: Shield,        title: 'Privado y seguro', desc: 'Solo para tu institución' },
      ]
    : [
        { Icon: Shield,   title: 'Datos protegidos',    desc: t('welcome.feature1') },
        { Icon: Cpu,      title: 'LLM privado',          desc: t('welcome.feature2') },
        { Icon: BookOpen, title: 'Todo en un lugar',     desc: t('welcome.feature3') },
      ];

  return (
    <View style={{ flex: 1, backgroundColor: bgColor }}>
      <SafeAreaView edges={['top']} style={{ backgroundColor: bgColor }}>
        {/* Top bar */}
        <View style={{
          flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
          paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10,
        }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.5 }}>
            Arcad<Text style={{ color: accent }}>IA</Text>
          </Text>
          <TouchableOpacity
            onPress={() => router.push('/(auth)/school-select')}
            style={{
              backgroundColor: accentBg, borderRadius: 999,
              paddingHorizontal: 12, paddingVertical: 5,
              borderWidth: 1, borderColor: accent + '30',
            }}
          >
            <Text style={{ fontSize: 11, fontWeight: '700', color: accent }}>
              {isPrepa ? 'Preparatoria' : 'Secundaria'}
            </Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>

      <ScrollView
        contentContainerStyle={{ flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ paddingHorizontal: 24, paddingBottom: 40 }}>

          {/* Hero section */}
          <FadeInView delay={80}>
            <View style={{ alignItems: 'center', paddingTop: 32, paddingBottom: 28 }}>
              {/* Badge pill */}
              <View style={{
                backgroundColor: accentBg, borderRadius: 999,
                paddingHorizontal: 14, paddingVertical: 6,
                marginBottom: 20, borderWidth: 1, borderColor: accent + '28',
              }}>
                <Text style={{ fontSize: 11, color: accent, fontWeight: '700', letterSpacing: 0.5 }}>
                  {badge}
                </Text>
              </View>

              {/* Headline */}
              <Text style={{
                fontSize: 32, fontWeight: '900', color: colors.textPrimary,
                textAlign: 'center', lineHeight: 38, letterSpacing: -0.8,
                maxWidth: 340,
              }} testID="welcome-title">
                {hero}
              </Text>

              {/* Decorative underline */}
              <View style={{
                height: 4, width: 60, borderRadius: 2,
                backgroundColor: accent + 'AA',
                marginTop: 14, marginBottom: 14,
              }} />

              {/* Tagline */}
              <Text style={{
                fontSize: 14, color: colors.textSecondary,
                textAlign: 'center', lineHeight: 22, maxWidth: 300,
              }}>
                {tagline}
              </Text>
            </View>
          </FadeInView>

          {/* CTA Buttons */}
          <FadeInView delay={220}>
            <View style={{ alignItems: 'center', gap: 11, marginBottom: 36 }}>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/signup')}
                activeOpacity={0.85}
                testID="welcome-start"
                style={{
                  backgroundColor: accent,
                  borderRadius: 14,
                  height: 52,
                  width: '100%',
                  maxWidth: 340,
                  alignItems: 'center',
                  justifyContent: 'center',
                  shadowColor: accent,
                  shadowOpacity: 0.32,
                  shadowRadius: 12,
                  shadowOffset: { width: 0, height: 5 },
                  elevation: 6,
                }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 16 }}>
                  {t('welcome.start')} ›
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => router.push('/(auth)/login')}
                activeOpacity={0.85}
                testID="welcome-login"
                style={{
                  backgroundColor: '#FFFFFF',
                  borderRadius: 14,
                  height: 48,
                  width: '100%',
                  maxWidth: 340,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1.5,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                  {t('welcome.haveAccount')}
                </Text>
              </TouchableOpacity>
            </View>
          </FadeInView>

          {/* Feature cards — 3-column editorial grid */}
          <FadeInView delay={380}>
            <View style={{ marginBottom: 8 }}>
              <Text style={{
                fontSize: 11, fontWeight: '700', color: colors.textMuted,
                letterSpacing: 1.8, textTransform: 'uppercase',
                textAlign: 'center', marginBottom: 14,
              }}>
                {isPrepa ? 'POR QUÉ ARCADIA' : 'LO QUE INCLUYE'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {features.map(({ Icon, title, desc }) => (
                  <FeatureCard
                    key={title}
                    Icon={Icon}
                    title={title}
                    desc={desc}
                    accent={accent}
                    accentBg={accentBg}
                  />
                ))}
              </View>
            </View>
          </FadeInView>

        </View>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={{ backgroundColor: bgColor }} />
    </View>
  );
}
