import { useRouter } from 'expo-router';
import { BookOpen, GraduationCap } from 'lucide-react-native';
import React, { useRef } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS_ACCENT = '#4F46E5';
const MS_ACCENT = '#0B9E8A';

const SEC_LABELS = ['Primero', 'Segundo', 'Tercero'];
const PREP_LABELS = ['Cuarto Semestre', 'Quinto Semestre', 'Sexto Semestre'];

function FadeCard({
  delay, onPress, accent, testID, children,
}: {
  delay: number;
  onPress: () => void;
  accent: string;
  testID?: string;
  children: React.ReactNode;
}) {
  const op = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(24)).current;
  const sc = useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 500, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(ty, { toValue: 0, duration: 500, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, []);

  return (
    <Animated.View style={{ opacity: op, transform: [{ translateY: ty }, { scale: sc }] }}>
      <Pressable
        testID={testID}
        onPress={onPress}
        onPressIn={() => Animated.spring(sc, { toValue: 0.97, useNativeDriver: Platform.OS !== 'web' }).start()}
        onPressOut={() => Animated.spring(sc, { toValue: 1, useNativeDriver: Platform.OS !== 'web' }).start()}
        style={{
          borderRadius: 18,
          borderWidth: 2,
          borderColor: accent + '35',
          backgroundColor: accent + '07',
          padding: 20,
          shadowColor: accent,
          shadowOpacity: 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 4 },
          elevation: 4,
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

function Chip({ label, accent }: { label: string; accent: string }) {
  return (
    <View style={{ backgroundColor: accent + '14', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: accent }}>{label}</Text>
    </View>
  );
}

export default function SchoolSelect() {
  const router = useRouter();
  const { setSchoolType } = useSchoolType();

  const go = async (type: 'secundaria' | 'preparatoria') => {
    await setSchoolType(type);
    router.replace('/(auth)/welcome');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFF' }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <View style={{ flex: 1, paddingHorizontal: 20, justifyContent: 'center', gap: 0 }}>
          {/* Header */}
          <View style={{ alignItems: 'center', marginBottom: 32 }}>
            <Text style={{ fontSize: 26, fontWeight: '900', color: colors.textPrimary, textAlign: 'center', letterSpacing: -0.4 }}>
              Bienvenido a{' '}
              <Text style={{ color: MS_ACCENT }}>Arcad</Text>
              <Text style={{ color: HS_ACCENT }}>IA</Text>
            </Text>
            <Text style={{ marginTop: 8, fontSize: 14, color: colors.textSecondary, textAlign: 'center' }}>
              ¿A qué nivel perteneces?
            </Text>
          </View>

          <View style={{ gap: 14 }}>
            {/* ── Secundaria ── */}
            <FadeCard testID="select-secundaria" delay={80} accent={MS_ACCENT} onPress={() => go('secundaria')}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: MS_ACCENT + '18', borderWidth: 1.5, borderColor: MS_ACCENT + '35', alignItems: 'center', justifyContent: 'center' }}>
                  <BookOpen size={22} color={MS_ACCENT} strokeWidth={2} />
                </View>
                <View>
                  <Text style={{ fontSize: 20, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.2 }}>Secundaria</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>Colecciones SEP · 3 grados</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SEC_LABELS.map(l => <Chip key={l} label={l} accent={MS_ACCENT} />)}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: MS_ACCENT }}>Seleccionar</Text>
                <Text style={{ fontSize: 15, color: MS_ACCENT }}>›</Text>
              </View>
            </FadeCard>

            {/* ── Preparatoria ── */}
            <FadeCard testID="select-preparatoria" delay={200} accent={HS_ACCENT} onPress={() => go('preparatoria')}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: HS_ACCENT + '18', borderWidth: 1.5, borderColor: HS_ACCENT + '35', alignItems: 'center', justifyContent: 'center' }}>
                  <GraduationCap size={22} color={HS_ACCENT} strokeWidth={2} />
                </View>
                <View>
                  <Text style={{ fontSize: 20, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.2 }}>Preparatoria</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>Bachillerato General · 3 semestres</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {PREP_LABELS.map(l => <Chip key={l} label={l} accent={HS_ACCENT} />)}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: HS_ACCENT }}>Seleccionar</Text>
                <Text style={{ fontSize: 15, color: HS_ACCENT }}>›</Text>
              </View>
            </FadeCard>
          </View>

          <Text style={{ marginTop: 24, fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 }}>
            Puedes cambiar esto más tarde desde tu perfil
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}
