import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, DisclaimerBar, PrimaryButton, ProgressBar } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

interface Question {
  q: string;
  options: { label: string; text: string }[];
  correctIndex: number;
}

const QUESTIONS: Question[] = [
  {
    q: '¿Cuál es la unidad estructural de la vida?',
    options: [
      { label: 'A', text: 'El átomo' },
      { label: 'B', text: 'La célula' },
      { label: 'C', text: 'El tejido' },
      { label: 'D', text: 'El órgano' },
    ],
    correctIndex: 1,
  },
  {
    q: '¿En qué organelo ocurre la fotosíntesis?',
    options: [
      { label: 'A', text: 'Mitocondria' },
      { label: 'B', text: 'Ribosoma' },
      { label: 'C', text: 'Cloroplasto' },
      { label: 'D', text: 'Núcleo' },
    ],
    correctIndex: 2,
  },
  {
    q: '¿Quién propuso la teoría de la selección natural?',
    options: [
      { label: 'A', text: 'Mendel' },
      { label: 'B', text: 'Pasteur' },
      { label: 'C', text: 'Lamarck' },
      { label: 'D', text: 'Darwin' },
    ],
    correctIndex: 3,
  },
  {
    q: '¿Qué molécula almacena la información genética?',
    options: [
      { label: 'A', text: 'ARN' },
      { label: 'B', text: 'ADN' },
      { label: 'C', text: 'Proteína' },
      { label: 'D', text: 'Lípido' },
    ],
    correctIndex: 1,
  },
  {
    q: '¿Cuál es un ejemplo de ecosistema?',
    options: [
      { label: 'A', text: 'Un bosque templado' },
      { label: 'B', text: 'Una célula aislada' },
      { label: 'C', text: 'Un gen' },
      { label: 'D', text: 'Una proteína' },
    ],
    correctIndex: 0,
  },
];

export default function Evalua() {
  const router = useRouter();
  const [stage, setStage] = useState<'setup' | 'quiz'>('setup');
  const [subject, setSubject] = useState<string>('Biología');
  const [difficulty, setDifficulty] = useState<'Básico' | 'Intermedio' | 'Avanzado'>('Intermedio');
  const [count, setCount] = useState<number>(5);
  const [idx, setIdx] = useState<number>(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);

  const next = () => {
    if (selected == null) return;
    const newAnswers = [...answers, selected];
    setAnswers(newAnswers);
    setSelected(null);
    if (idx + 1 >= Math.min(count, QUESTIONS.length)) {
      let score = 0;
      const used = QUESTIONS.slice(0, Math.min(count, QUESTIONS.length));
      used.forEach((q, i) => {
        if (q.correctIndex === newAnswers[i]) score++;
      });
      router.replace({
        pathname: '/(student)/agentes/evalua-results',
        params: { score: String(Math.round((score / used.length) * 100)), total: String(used.length), correct: String(score) },
      });
    } else {
      setIdx((i) => i + 1);
    }
  };

  if (stage === 'setup') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="Evalúa" showBack subtitle="Autoevaluación segura" onBack={() => router.replace('/(student)/agentes')} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <Text style={typography.screenTitle}>Configura tu examen</Text>
          <Text style={[typography.body, { marginTop: 6, marginBottom: 16 }]}>Todo se revisa en el servidor, sin filtrar respuestas.</Text>

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Materia</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            {['Biología', 'Matemáticas', 'Historia', 'Español'].map((s) => (
              <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
            ))}
          </View>

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Dificultad</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
            {(['Básico', 'Intermedio', 'Avanzado'] as const).map((d) => (
              <Chip key={d} label={d} active={difficulty === d} onPress={() => setDifficulty(d)} />
            ))}
          </View>

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>Número de preguntas</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
            {[3, 5, 10].map((n) => (
              <Chip key={n} label={`${n}`} active={count === n} onPress={() => setCount(n)} />
            ))}
          </View>

          <View
            style={{
              backgroundColor: '#2A1F0A',
              padding: 14,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.warning,
              flexDirection: 'row',
              gap: 10,
              marginBottom: 20,
            }}
          >
            <Ionicons name="warning" color={colors.warning} size={18} />
            <Text style={[typography.caption, { color: colors.textPrimary, flex: 1 }]}>
              La clave de respuestas se guarda en el servidor. Solo se revela después de enviar tus respuestas.
            </Text>
          </View>

          <PrimaryButton label="Generar examen" icon="play" onPress={() => setStage('quiz')} />
        </ScrollView>
      </View>
    );
  }

  const total = Math.min(count, QUESTIONS.length);
  const q = QUESTIONS[idx % QUESTIONS.length];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Evalúa" showBack subtitle={`Pregunta ${idx + 1}/${total}`} onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <ProgressBar pct={((idx + 1) / total) * 100} />
        <View style={{ height: 16 }} />

        <View
          style={{
            backgroundColor: '#F5EDD8',
            borderRadius: 14,
            padding: 20,
            height: 140,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 16,
          }}
        >
          <Ionicons name="help-circle" size={56} color={colors.bgCardCream} />
          <Text style={{ color: colors.bgCardCream, fontWeight: '800', marginTop: 4 }}>Pregunta {idx + 1}</Text>
        </View>

        <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 6 }]}>{q.q}</Text>
        <Text style={[typography.caption, { marginBottom: 16 }]}>La clave se revela solo tras enviar (en el servidor).</Text>

        <View style={{ gap: 8, marginBottom: 20 }}>
          {q.options.map((opt, i) => {
            const active = selected === i;
            return (
              <TouchableOpacity
                key={i}
                onPress={() => setSelected(i)}
                style={{
                  backgroundColor: active ? colors.accentBg : colors.bgCard,
                  borderColor: active ? colors.accent : colors.border,
                  borderWidth: 1,
                  borderRadius: 12,
                  height: 56,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 16,
                }}
              >
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 11,
                    borderWidth: 2,
                    borderColor: active ? colors.accent : colors.textMuted,
                    backgroundColor: active ? colors.accent : 'transparent',
                    marginRight: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {active ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textInverse }} /> : null}
                </View>
                <Text style={{ color: colors.textPrimary, fontSize: 15 }}>{opt.label}. {opt.text}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <PrimaryButton label={idx + 1 === total ? 'Enviar respuestas' : 'Siguiente pregunta'} disabled={selected == null} onPress={next} />
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
