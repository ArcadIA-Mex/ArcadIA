import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

const HS = '#4F46E5';
const MS = '#0B9E8A';

// ── Inject DM Sans on web ────────────────────────────────────
let _fontDone = false;
function ensureFont() {
  if (_fontDone || Platform.OS !== 'web' || typeof document === 'undefined') return;
  _fontDone = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700;9..40,800;9..40,900&display=swap';
  document.head.appendChild(l);
}

const FONT = Platform.OS === 'web' ? "'DM Sans', sans-serif" : undefined;

// ── Illustrations ─────────────────────────────────────────────

/** Stack of colourful books — Secundaria */
function BooksIllustration() {
  const books = [
    { w: 88, color: '#0B9E8A', rotate: '-3deg', left: 55 },
    { w: 72, color: '#34D399', rotate: '2deg',  left: 68 },
    { w: 96, color: '#059669', rotate: '-1deg', left: 46 },
    { w: 78, color: '#6EE7B7', rotate: '3deg',  left: 62 },
    { w: 84, color: '#10B981', rotate: '-2deg', left: 52 },
  ];
  return (
    <View style={s.illWrap}>
      <View style={[s.illBg, { backgroundColor: MS + '10' }]} />
      {/* Stacked books */}
      {books.map((b, i) => (
        <View key={i} style={{
          position: 'absolute',
          width: b.w, height: 13,
          backgroundColor: b.color,
          borderRadius: 3,
          bottom: 28 + i * 17,
          left: b.left,
          transform: [{ rotate: b.rotate }],
          shadowColor: '#000', shadowOpacity: 0.10, shadowRadius: 3, shadowOffset: { width: 0, height: 1 },
        }} />
      ))}
      {/* Pencil */}
      <View style={{ position: 'absolute', width: 7, height: 58, backgroundColor: '#FCD34D', borderRadius: 3, bottom: 32, right: 88, transform: [{ rotate: '14deg' }] }} />
      <View style={{ position: 'absolute', width: 7, height: 8,  backgroundColor: '#EC4899', borderRadius: 2, bottom: 88, right: 88, transform: [{ rotate: '14deg' }] }} />
      {/* Deco circles */}
      <View style={{ position: 'absolute', width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: MS + '35', top: 14, left: 18 }} />
      <View style={{ position: 'absolute', width: 22, height: 22, borderRadius: 11, backgroundColor: MS + '18', top: 10, right: 26 }} />
      {/* Label */}
      <Text style={{ position: 'absolute', bottom: 12, left: 20, fontSize: 9, fontWeight: '700', color: MS + '70', letterSpacing: 2, fontFamily: FONT }}>SECUNDARIA</Text>
    </View>
  );
}

/** Graduation cap + science symbols — Preparatoria */
function CapIllustration() {
  return (
    <View style={s.illWrap}>
      <View style={[s.illBg, { backgroundColor: HS + '08' }]} />
      {/* Cap top (diamond) */}
      <View style={{ position: 'absolute', width: 54, height: 54, backgroundColor: HS, borderRadius: 6, top: 22, left: '50%' as any, marginLeft: -27, transform: [{ rotate: '45deg' }] }} />
      {/* Cap brim */}
      <View style={{ position: 'absolute', height: 14, left: 90, right: 90, backgroundColor: '#312E81', borderRadius: 3, top: 55 }} />
      {/* Tassel string */}
      <View style={{ position: 'absolute', width: 2, height: 26, backgroundColor: '#A5B4FC', top: 60, right: 128 }} />
      <View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: '#818CF8', top: 84, right: 123 }} />
      {/* Formula hints */}
      {['∫', 'Σ', 'Δ', 'π'].map((sym, i) => (
        <Text key={sym} style={{
          position: 'absolute',
          fontSize: 14, fontWeight: '800',
          color: HS + (i % 2 === 0 ? '55' : '35'),
          bottom: 14 + (i < 2 ? 0 : 16),
          left: i === 0 ? 20 : i === 2 ? 38 : undefined,
          right: i === 1 ? 22 : i === 3 ? 40 : undefined,
          fontFamily: FONT,
        }}>{sym}</Text>
      ))}
      {/* Deco dots */}
      {[{ t: 14, l: 24 }, { t: 18, r: 28 }, { t: 105, l: 55 }].map((p, i) => (
        <View key={i} style={{ position: 'absolute', width: 5, height: 5, borderRadius: 3, backgroundColor: HS + '45', top: p.t, left: (p as any).l, right: (p as any).r }} />
      ))}
      <Text style={{ position: 'absolute', bottom: 12, left: 20, fontSize: 9, fontWeight: '700', color: HS + '70', letterSpacing: 2, fontFamily: FONT }}>PREPARATORIA</Text>
    </View>
  );
}

// ── Animations ────────────────────────────────────────────────

function useFadeSlide(delay: number) {
  const op = useRef(new Animated.Value(0)).current;
  const ty = useRef(new Animated.Value(16)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.timing(op, { toValue: 1, duration: 600, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(ty, { toValue: 0, duration: 600, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
  }, []);
  return { opacity: op, transform: [{ translateY: ty }] };
}

// ── Level card ────────────────────────────────────────────────

function LevelCard({ delay, onPress, accent, title, grades, Illustration, testID }: {
  delay: number;
  onPress: () => void;
  accent: string;
  title: string;
  grades: string[];
  Illustration: React.ComponentType;
  testID?: string;
}) {
  const anim = useFadeSlide(delay);
  const sc   = useRef(new Animated.Value(1)).current;

  return (
    <Animated.View style={[anim, s.card, { borderColor: accent + '25' }]}>
      <Pressable
        testID={testID}
        onPress={onPress}
        onPressIn={() => Animated.spring(sc, { toValue: 0.975, useNativeDriver: Platform.OS !== 'web' }).start()}
        onPressOut={() => Animated.spring(sc, { toValue: 1,     useNativeDriver: Platform.OS !== 'web' }).start()}
      >
        <Animated.View style={{ transform: [{ scale: sc }] }}>
          {/* Illustration */}
          <Illustration />

          {/* Content */}
          <View style={{ padding: 20, paddingTop: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={[s.cardTitle, { color: '#0F172A', fontFamily: FONT }]}>{title}</Text>
                <Text style={[s.cardSub, { color: '#94A3B8', fontFamily: FONT }]}>
                  {grades.join('  ·  ')}
                </Text>
              </View>
              <View style={[s.arrow, { backgroundColor: accent + '12' }]}>
                <ArrowRight size={16} color={accent} strokeWidth={2.5} />
              </View>
            </View>
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

// ── Screen ────────────────────────────────────────────────────

export default function SchoolSelect() {
  const router = useRouter();
  const { setSchoolType } = useSchoolType();

  useEffect(() => { ensureFont(); }, []);

  const brand   = useFadeSlide(0);
  const head    = useFadeSlide(130);
  const pills   = useFadeSlide(260);
  const photo   = useFadeSlide(310);
  const elige   = useFadeSlide(420);

  const go = async (type: 'secundaria' | 'preparatoria') => {
    await setSchoolType(type);
    router.replace('/(auth)/welcome');
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} showsVerticalScrollIndicator={false} bounces={false}>

        {/* ── Hero gradient ── */}
        <LinearGradient
          colors={['#042F1E', '#065F46', '#0B9E8A', '#1E1B6B']}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ paddingBottom: 60 }}
        >
          <SafeAreaView edges={['top']}>
            <View style={{ paddingHorizontal: 28, paddingTop: 40 }}>

              <Animated.View style={[brand, { alignItems: 'center', marginBottom: 36 }]}>
                <Text style={{ fontSize: 48, fontWeight: '900', color: '#FFF', letterSpacing: -2, lineHeight: 50, fontFamily: FONT }}>
                  Arcad<Text style={{ color: '#5EEAD4' }}>IA</Text>
                </Text>
                <Text style={{ fontSize: 9, color: 'rgba(255,255,255,0.4)', fontWeight: '700', letterSpacing: 4.5, marginTop: 8, fontFamily: FONT }}>
                  EDUCACIÓN UNO A UNO
                </Text>
              </Animated.View>

              <Animated.View style={[head, { alignItems: 'center', marginBottom: 30 }]}>
                <Text style={{ fontSize: 24, fontWeight: '800', color: '#FFF', textAlign: 'center', lineHeight: 30, letterSpacing: -0.4, fontFamily: FONT }}>
                  Más simple para enseñar.{'\n'}Más claro para aprender.
                </Text>
              </Animated.View>

              <Animated.View style={[pills, { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' }]}>
                {['IA personalizada', 'Contenido SEP', 'Privado y seguro'].map((label, i) => (
                  <View key={label} style={{ flexDirection: 'row', alignItems: 'center' }}>
                    {i > 0 && <View style={{ width: 1, height: 10, backgroundColor: 'rgba(255,255,255,0.2)', marginHorizontal: 12 }} />}
                    <Text style={{ fontSize: 11, color: 'rgba(255,255,255,0.52)', fontWeight: '600', fontFamily: FONT }}>{label}</Text>
                  </View>
                ))}
              </Animated.View>

            </View>
          </SafeAreaView>

          {/* Hero photo */}
          <Animated.View style={[photo, { marginHorizontal: 20, marginTop: 24, marginBottom: -24, borderRadius: 16, height: 180, overflow: 'hidden' }]}>
            <Image
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              source={require('../../assets/images/StudentTeacher.jpg')}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
            <View style={{ ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(4,47,30,0.18)' }} />
          </Animated.View>

        </LinearGradient>

        {/* ── Cards panel ── */}
        <View style={{ backgroundColor: '#F8FAFC', borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -28, paddingHorizontal: 20, paddingTop: 50, paddingBottom: 48, flex: 1 }}>

          <Animated.Text style={[elige, { fontSize: 10, fontWeight: '700', color: '#CBD5E1', textAlign: 'center', letterSpacing: 3.5, marginBottom: 24, fontFamily: FONT }]}>
            ELIGE TU NIVEL
          </Animated.Text>

          <View style={{ gap: 14 }}>
            <LevelCard
              testID="select-secundaria"
              delay={400}
              accent={MS}
              title="Secundaria"
              grades={['Primero', 'Segundo', 'Tercero']}
              Illustration={BooksIllustration}
              onPress={() => go('secundaria')}
            />
            <LevelCard
              testID="select-preparatoria"
              delay={510}
              accent={HS}
              title="Preparatoria"
              grades={['Cuarto Grado', 'Quinto Grado', 'Sexto Grado']}
              Illustration={CapIllustration}
              onPress={() => go('preparatoria')}
            />
          </View>

          <Text style={{ marginTop: 36, fontSize: 12, color: '#CBD5E1', textAlign: 'center', fontFamily: FONT }}>
            Puedes cambiar esto más tarde desde tu perfil
          </Text>
        </View>

      </ScrollView>
    </View>
  );
}

// ── Styles ────────────────────────────────────────────────────

const s = StyleSheet.create({
  illWrap: {
    height: 130,
    overflow: 'hidden',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    position: 'relative',
  },
  illBg: {
    ...StyleSheet.absoluteFillObject,
  },
  card: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    shadowColor: '#0F172A',
    shadowOpacity: 0.07,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
    overflow: 'hidden',
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  cardSub: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.1,
  },
  arrow: {
    width: 34, height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 14,
  },
});
