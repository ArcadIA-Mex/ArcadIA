import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, input, typography } from '@/constants/theme';
import type { QuizLanguage, QuizQuestion } from '@/lib/api';

type Props = {
  questions: QuizQuestion[];
  onChange: (questions: QuizQuestion[]) => void;
  language?: QuizLanguage;
};

export function EditableQuizPreview({ questions, onChange, language = 'es' }: Props) {
  const en = language === 'en';
  const labels = {
    hint: en
      ? 'You can edit questions, options, and explanations before publishing.'
      : 'Puedes editar preguntas, opciones y explicaciones antes de publicar.',
    questionN: (n: number) => (en ? `QUESTION ${n}` : `PREGUNTA ${n}`),
    question: en ? 'Question' : 'Pregunta',
    options: en ? 'Options (tap to mark correct)' : 'Opciones (toca para marcar correcta)',
    option: (letter: string) => (en ? `Option ${letter}` : `Opción ${letter}`),
    explanation: en ? 'Explanation' : 'Explicación',
    explanationPh: en ? 'Brief explanation' : 'Explicación breve',
  };
  const update = (qi: number, patch: Partial<QuizQuestion>) => {
    onChange(questions.map((q, i) => (i === qi ? { ...q, ...patch } : q)));
  };

  const updateOption = (qi: number, oi: number, text: string) => {
    onChange(
      questions.map((q, i) => {
        if (i !== qi) return q;
        const opciones = [...q.opciones];
        const prev = opciones[oi];
        opciones[oi] = text;
        const respuesta = q.respuesta === prev ? text : q.respuesta;
        return { ...q, opciones, respuesta };
      }),
    );
  };

  const setCorrect = (qi: number, oi: number) => {
    onChange(
      questions.map((q, i) =>
        i === qi ? { ...q, respuesta: q.opciones[oi] ?? '' } : q,
      ),
    );
  };

  return (
    <>
      <Text style={[typography.caption, { marginBottom: 14, fontStyle: 'italic' }]}>
        {labels.hint}
      </Text>
      {questions.map((q, qi) => (
        <View
          key={qi}
          style={{
            backgroundColor: colors.bgCard,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 12,
            padding: 14,
          }}
        >
          <Text style={{ color: colors.accent, fontSize: 10, fontWeight: '800', marginBottom: 8, letterSpacing: 0.5 }}>
            {labels.questionN(qi + 1)}
          </Text>
          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{labels.question}</Text>
          <TextInput
            value={q.pregunta}
            onChangeText={(t) => update(qi, { pregunta: t })}
            multiline
            style={[input, { marginBottom: 12, minHeight: 56, textAlignVertical: 'top' }]}
            placeholderTextColor={colors.textMuted}
          />

          <Text style={[typography.captionBold, { marginBottom: 6 }]}>{labels.options}</Text>
          {q.opciones.map((opt, oi) => {
            const letter = String.fromCharCode(65 + oi);
            const isAnswer =
              opt === q.respuesta
              || q.respuesta?.toUpperCase() === letter
              || (q.respuesta?.length === 1 && opt.startsWith(q.respuesta));
            return (
              <View key={oi} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <TouchableOpacity
                  onPress={() => setCorrect(qi, oi)}
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isAnswer ? '#10B981' : colors.bgCardElevated,
                    borderWidth: 1,
                    borderColor: isAnswer ? '#10B981' : colors.border,
                  }}
                >
                  {isAnswer ? (
                    <Ionicons name="checkmark" size={16} color="#000" />
                  ) : (
                    <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted }}>{letter}</Text>
                  )}
                </TouchableOpacity>
                <TextInput
                  value={opt}
                  onChangeText={(t) => updateOption(qi, oi, t)}
                  style={[input, { flex: 1, marginBottom: 0 }]}
                  placeholder={labels.option(letter)}
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            );
          })}

          <Text style={[typography.captionBold, { marginTop: 4, marginBottom: 6 }]}>{labels.explanation}</Text>
          <TextInput
            value={q.explicacion}
            onChangeText={(t) => update(qi, { explicacion: t })}
            multiline
            style={[input, { minHeight: 64, textAlignVertical: 'top' }]}
            placeholder={labels.explanationPh}
            placeholderTextColor={colors.textMuted}
          />
        </View>
      ))}
    </>
  );
}
