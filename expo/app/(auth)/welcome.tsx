import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';
import { translations } from '@/constants/i18n';

interface Feature {
  icon: keyof typeof Ionicons.glyphMap;
  key: keyof typeof translations['es']['welcome'];
}

const FEATURE_KEYS: Feature[] = [
  { icon: 'shield-checkmark', key: 'dataProtected' },
  { icon: 'lock-closed', key: 'privateLLM' },
  { icon: 'library', key: 'books' },
];

function BookMotif() {
  return (
    <View style={{ position: 'absolute', top: 60, left: 0, right: 0, alignItems: 'center', opacity: 0.25 }} pointerEvents="none">
      <Svg width={280} height={200} viewBox="0 0 280 200">
        <Path d="M20 150 Q 140 130 260 150 L 260 60 Q 140 40 20 60 Z" stroke="#2D3F2D" strokeWidth={1.5} fill="none" />
        <Line x1="140" y1="55" x2="140" y2="150" stroke="#2D3F2D" strokeWidth={1.5} />
        {[78, 92, 106].map((y) => <Line key={`l-${y}`} x1="35" y1={y} x2="130" y2={y - 2} stroke="#2D3F2D" strokeWidth={1} />)}
        {[78, 92, 106].map((y) => <Line key={`r-${y}`} x1="150" y1={y - 2} x2="245" y2={y} stroke="#2D3F2D" strokeWidth={1} />)}
        <Circle cx="140" cy="40" r="3" fill="#2D3F2D" />
        {[-20, 0, 20].map((d) => <Line key={`ray-${d}`} x1={140 + d} y1={32} x2={140 + d * 1.8} y2={10} stroke="#2D3F2D" strokeWidth={1} />)}
      </Svg>
    </View>
  );
}

function FadeInRow({ children, delay }: { children: React.ReactNode; delay: number }) {
  const op = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(12)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 500, delay, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, [op, ty, delay]);
  return <Animated.View style={{ opacity: op, transform: [{ translateY: ty }] }}>{children}</Animated.View>;
}

export default function Welcome() {
  const router = useRouter();
  const { lang, toggle, t } = useLang();
  const logoOp = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(logoOp, { toValue: 1, duration: 800, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [logoOp]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BookMotif />
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        {/* Language toggle top-right */}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 20, paddingTop: 12 }}>
          <TouchableOpacity onPress={toggle} style={{
            flexDirection: 'row',
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.border,
            overflow: 'hidden',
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
                  color: lang === l ? '#000' : colors.textMuted,
                  textTransform: 'uppercase',
                }}>{l}</Text>
              </View>
            ))}
          </TouchableOpacity>
        </View>

        <View style={{ flex: 1, paddingHorizontal: 28, justifyContent: 'space-between' }}>
          <Animated.View style={{ opacity: logoOp, alignItems: 'center', marginTop: 48 }}>
            <Text style={{ fontSize: 48, fontWeight: '800', color: colors.textPrimary, letterSpacing: 0.5 }} testID="welcome-title">
              Arcad<Text style={{ color: colors.accent }}>IA</Text>
            </Text>
            <Text style={{ marginTop: 10, fontSize: 15, color: colors.textSecondary, fontWeight: '400', textAlign: 'center' }}>
              {t('welcome.tagline')}
            </Text>
          </Animated.View>

          <View style={{ gap: 20, marginVertical: 32, paddingLeft: 12 }}>
            {FEATURE_KEYS.map((f, i) => (
              <FadeInRow key={f.key} delay={100 * (i + 1)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
                  <Ionicons name={f.icon} size={24} color={colors.accent} />
                  <Text style={{ fontSize: 15, color: colors.textPrimary, flex: 1 }}>{t(`welcome.${f.key}`)}</Text>
                </View>
              </FadeInRow>
            ))}
          </View>

          <View>
            <PrimaryButton label={t('welcome.start')} onPress={() => router.push('/(auth)/signup')} testID="welcome-start" />
            <View style={{ height: 12 }} />
            <SecondaryButton label={t('welcome.haveAccount')} onPress={() => router.push('/(auth)/login')} testID="welcome-login" />
            <Text style={[typography.tagline, { marginTop: 18 }]}>{t('welcome.footer')}</Text>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
