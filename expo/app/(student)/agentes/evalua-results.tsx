import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, DisclaimerBar, PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

export default function EvaluaResults() {
  const params = useLocalSearchParams<{ score: string; total: string; correct: string }>();
  const router = useRouter();
  const score = Number(params.score ?? 80);
  const total = Number(params.total ?? 5);
  const correct = Number(params.correct ?? 4);
  const passed = score >= 60;

  const widthAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(widthAnim, { toValue: score, duration: 900, useNativeDriver: false }).start();
  }, [widthAnim, score]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Resultados" showBack onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={typography.statXL}>{score}<Text style={{ color: colors.textMuted, fontSize: 24 }}>/100</Text></Text>
          <Text style={[typography.bodyWhite, { marginTop: 6, fontSize: 16 }]}>
            {passed ? '¡Aprobado! 🎉' : 'Sigue practicando 💪'}
          </Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {correct} de {total} preguntas correctas
          </Text>
        </View>

        <View style={{ height: 12, backgroundColor: colors.border, borderRadius: 6, overflow: 'hidden', marginHorizontal: 8 }}>
          <Animated.View
            style={{
              height: 12,
              width: widthAnim.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }),
              backgroundColor: passed ? colors.accent : colors.danger,
              borderRadius: 6,
            }}
          />
        </View>

        <View style={{ height: 28 }} />

        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>Revisión por pregunta</Text>
        {Array.from({ length: total }).map((_, i) => {
          const ok = i < correct;
          return (
            <View
              key={i}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <Text style={typography.bodyWhite}>Pregunta {i + 1}</Text>
              <Ionicons name={ok ? 'checkmark-circle' : 'close-circle'} size={22} color={ok ? colors.accent : colors.danger} />
            </View>
          );
        })}

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>Conceptos a reforzar</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['Evolución', 'Mitosis', 'Ecosistemas'].map((c) => <Chip key={c} label={c} />)}
        </View>

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>Plan de mejora personalizado</Text>
        {[
          { title: 'Revisión de contenido', desc: 'Repasa los capítulos correspondientes.' },
          { title: 'Ejercicios prácticos', desc: 'Completa los ejercicios en línea.' },
          { title: 'Discusión en grupo', desc: 'Participa en el foro de la clase.' },
        ].map((t) => (
          <View
            key={t.title}
            style={{
              backgroundColor: colors.bgCard,
              padding: 14,
              borderRadius: 12,
              marginBottom: 10,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text style={typography.bodyBold}>{t.title}</Text>
            <Text style={[typography.body, { marginTop: 4, fontSize: 13 }]}>{t.desc}</Text>
          </View>
        ))}

        <View style={{ height: 16 }} />
        <PrimaryButton label="Practicar conceptos débiles" icon="flash-outline" onPress={() => router.replace('/(student)/agentes/evalua')} />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Ver soluciones detalladas" icon="eye-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Compartir con docente" icon="paper-plane-outline" />
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
