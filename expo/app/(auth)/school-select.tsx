import { useRouter } from 'expo-router';
import { BookOpen, GraduationCap } from 'lucide-react-native';
import React, { useRef } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS_ACCENT = '#4F46E5';
const MS_ACCENT = '#0B9E8A';

function AnimatedCard({
  onPress,
  delay,
  accent,
  icon,
  title,
  subtitle,
  tags,
  testID,
}: {
  onPress: () => void;
  delay: number;
  accent: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  tags: string[];
  testID?: string;
}) {
  const op = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(30)).current;
  const sc = useRef(new Animated.Value(1)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 550, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(ty, { toValue: 0, duration: 550, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, [op, ty, delay]);

  const handlePressIn = () =>
    Animated.spring(sc, { toValue: 0.97, useNativeDriver: Platform.OS !== 'web' }).start();
  const handlePressOut = () =>
    Animated.spring(sc, { toValue: 1, useNativeDriver: Platform.OS !== 'web' }).start();

  return (
    <Animated.View style={{ opacity: op, transform: [{ translateY: ty }, { scale: sc }] }}>
      <Pressable
        testID={testID}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={{
          borderRadius: 20,
          borderWidth: 2,
          borderColor: accent + '40',
          backgroundColor: accent + '08',
          padding: 24,
          gap: 16,
          shadowColor: accent,
          shadowOpacity: 0.18,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        }}
      >
        {/* Icon badge */}
        <View style={{
          width: 56, height: 56, borderRadius: 16,
          backgroundColor: accent + '18',
          borderWidth: 1.5, borderColor: accent + '40',
          alignItems: 'center', justifyContent: 'center',
        }}>
          {icon}
        </View>

        {/* Title & subtitle */}
        <View style={{ gap: 4 }}>
          <Text style={{ fontSize: 22, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.3 }}>
            {title}
          </Text>
          <Text style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 20 }}>
            {subtitle}
          </Text>
        </View>

        {/* Tag chips */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {tags.map(tag => (
            <View key={tag} style={{
              backgroundColor: accent + '15',
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: accent }}>{tag}</Text>
            </View>
          ))}
        </View>

        {/* CTA arrow */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Text style={{ fontSize: 14, fontWeight: '700', color: accent }}>Seleccionar</Text>
          <Text style={{ fontSize: 16, color: accent }}>›</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function SchoolSelect() {
  const router = useRouter();
  const { setSchoolType } = useSchoolType();

  const handleSelect = async (type: 'secundaria' | 'preparatoria') => {
    await setSchoolType(type);
    router.replace('/(auth)/welcome');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFF' }}>
      <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1 }}>
        <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center', gap: 0 }}>
          {/* Header */}
          <View style={{ alignItems: 'center', marginBottom: 40 }}>
            <Text style={{ fontSize: 28, fontWeight: '900', color: colors.textPrimary, textAlign: 'center', lineHeight: 34, letterSpacing: -0.5 }}>
              Bienvenido a{' '}
              <Text style={{ color: MS_ACCENT }}>Arcad</Text>
              <Text style={{ color: HS_ACCENT }}>IA</Text>
            </Text>
            <Text style={{ marginTop: 10, fontSize: 15, color: colors.textSecondary, textAlign: 'center', lineHeight: 22 }}>
              ¿A qué nivel perteneces?
            </Text>
          </View>

          {/* Cards */}
          <View style={{ gap: 16 }}>
            <AnimatedCard
              testID="select-secundaria"
              delay={100}
              accent={MS_ACCENT}
              onPress={() => handleSelect('secundaria')}
              icon={<BookOpen size={26} color={MS_ACCENT} strokeWidth={2} />}
              title="Secundaria"
              subtitle="6°, 7° y 8° grado — Colecciones SEP"
              tags={['6° Grado', '7° Grado', '8° Grado', 'Colección Ximhai']}
            />
            <AnimatedCard
              testID="select-preparatoria"
              delay={220}
              accent={HS_ACCENT}
              onPress={() => handleSelect('preparatoria')}
              icon={<GraduationCap size={26} color={HS_ACCENT} strokeWidth={2} />}
              title="Preparatoria"
              subtitle="Cuarto, Quinto y Sexto semestre"
              tags={['Cuarto Sem.', 'Quinto Sem.', 'Sexto Sem.', 'Bachillerato']}
            />
          </View>

          {/* Footer note */}
          <Text style={{ marginTop: 28, fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 }}>
            Puedes cambiar esto más tarde desde tu perfil
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}
