import { useRouter } from 'expo-router';
import { BookOpen, GraduationCap } from 'lucide-react-native';
import React, { useRef } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '@/constants/theme';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS_ACCENT = '#4F46E5';
const MS_ACCENT = '#0B9E8A';

const SEC_GRADES = [
  { label: 'Primero' },
  { label: 'Segundo' },
  { label: 'Tercero' },
];

const PREP_SEMESTERS = [
  {
    label: 'Cuarto Semestre',
    books: ['Física I & II', 'Matemáticas I & II', 'Ética y Valores I & II', 'Taller de Lectura I & II', 'Ciencias Sociales', 'Metodología'],
  },
  {
    label: 'Quinto Semestre',
    books: ['Biología I & II', 'Química I & II', 'Historia de México I & II', 'Literatura I & II', 'Cálculo', 'Desarrollo Comunitario'],
  },
  {
    label: 'Sexto Semestre',
    books: ['Ciencias de la Comunicación I & II', 'Derecho I & II', 'Geografía', 'Filosofía', 'Historia Universal', 'Estadística', 'Ciencias de la Salud'],
  },
];

function FadeCard({
  delay,
  children,
  onPress,
  accent,
  testID,
}: {
  delay: number;
  children: React.ReactNode;
  onPress: () => void;
  accent: string;
  testID?: string;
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

  const handleIn = () => Animated.spring(sc, { toValue: 0.97, useNativeDriver: Platform.OS !== 'web' }).start();
  const handleOut = () => Animated.spring(sc, { toValue: 1, useNativeDriver: Platform.OS !== 'web' }).start();

  return (
    <Animated.View style={{ opacity: op, transform: [{ translateY: ty }, { scale: sc }] }}>
      <Pressable
        testID={testID}
        onPress={onPress}
        onPressIn={handleIn}
        onPressOut={handleOut}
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
    <View style={{
      backgroundColor: accent + '14',
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    }}>
      <Text style={{ fontSize: 11, fontWeight: '600', color: accent }}>{label}</Text>
    </View>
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
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Header */}
          <View style={{ alignItems: 'center', paddingTop: 36, marginBottom: 28 }}>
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
            <FadeCard
              testID="select-secundaria"
              delay={80}
              accent={MS_ACCENT}
              onPress={() => handleSelect('secundaria')}
            >
              {/* Icon + Title */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <View style={{
                  width: 44, height: 44, borderRadius: 12,
                  backgroundColor: MS_ACCENT + '18', borderWidth: 1.5, borderColor: MS_ACCENT + '35',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <BookOpen size={22} color={MS_ACCENT} strokeWidth={2} />
                </View>
                <View>
                  <Text style={{ fontSize: 20, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.2 }}>Secundaria</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>Colecciones SEP · 3 grados</Text>
                </View>
              </View>

              {/* Grade chips */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {SEC_GRADES.map(g => (
                  <Chip key={g.label} label={g.label} accent={MS_ACCENT} />
                ))}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 14 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: MS_ACCENT }}>Seleccionar</Text>
                <Text style={{ fontSize: 15, color: MS_ACCENT }}>›</Text>
              </View>
            </FadeCard>

            {/* ── Preparatoria ── */}
            <FadeCard
              testID="select-preparatoria"
              delay={200}
              accent={HS_ACCENT}
              onPress={() => handleSelect('preparatoria')}
            >
              {/* Icon + Title */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <View style={{
                  width: 44, height: 44, borderRadius: 12,
                  backgroundColor: HS_ACCENT + '18', borderWidth: 1.5, borderColor: HS_ACCENT + '35',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <GraduationCap size={22} color={HS_ACCENT} strokeWidth={2} />
                </View>
                <View>
                  <Text style={{ fontSize: 20, fontWeight: '900', color: colors.textPrimary, letterSpacing: -0.2 }}>Preparatoria</Text>
                  <Text style={{ fontSize: 12, color: colors.textSecondary, marginTop: 1 }}>Bachillerato General · 3 semestres</Text>
                </View>
              </View>

              {/* One row per semester showing its books */}
              <View style={{ gap: 12 }}>
                {PREP_SEMESTERS.map((sem, idx) => (
                  <View key={sem.label}>
                    {/* Semester label */}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                      <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: HS_ACCENT }} />
                      <Text style={{ fontSize: 11, fontWeight: '800', color: HS_ACCENT, letterSpacing: 0.4, textTransform: 'uppercase' }}>
                        {sem.label}
                      </Text>
                    </View>
                    {/* Book chips — scrollable horizontally */}
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ flexDirection: 'row', gap: 6 }}
                    >
                      {sem.books.map(book => (
                        <Chip key={book} label={book} accent={HS_ACCENT} />
                      ))}
                    </ScrollView>
                    {/* Divider except last */}
                    {idx < PREP_SEMESTERS.length - 1 && (
                      <View style={{ height: 1, backgroundColor: HS_ACCENT + '18', marginTop: 12 }} />
                    )}
                  </View>
                ))}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 16 }}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: HS_ACCENT }}>Seleccionar</Text>
                <Text style={{ fontSize: 15, color: HS_ACCENT }}>›</Text>
              </View>
            </FadeCard>
          </View>

          {/* Footer */}
          <Text style={{ marginTop: 20, fontSize: 12, color: colors.textMuted, textAlign: 'center', lineHeight: 18 }}>
            Puedes cambiar esto más tarde desde tu perfil
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
