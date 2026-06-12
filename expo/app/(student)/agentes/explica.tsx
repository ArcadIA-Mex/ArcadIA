import React, { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { SciMathRenderer, isSciMathSubject } from '@/components/SciMathRenderer';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { gradeBadgeLabel } from '@/constants/spanishText';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

const PRESETS_BY_GRADE: Record<number, string[]> = {
  6: [
    '¿Cómo funciona la célula y para qué sirven sus partes?',
    '¿Por qué ocurren los sismos en México?',
    '¿Para qué sirven los porcentajes en la vida diaria?',
    '¿Quiénes fueron los pueblos originarios de México?',
  ],
  7: [
    '¿Por qué estalló la Revolución Mexicana?',
    '¿Qué es la velocidad y cómo se calcula?',
    '¿Cómo resuelvo un sistema de dos ecuaciones?',
    '¿Qué son los derechos humanos y quién los protege?',
  ],
  8: [
    '¿Cómo funciona la tabla periódica de los elementos?',
    '¿Cómo se usa el teorema de Pitágoras para resolver problemas?',
    '¿Por qué ocurrió la Primera Guerra Mundial?',
    '¿Qué sucede durante una reacción química?',
  ],
  // ── Preparatoria ────────────────────────────────────────────────────────────
  10: [
    '¿Cómo se factoriza una expresión algebraica?',
    '¿Cuáles son las leyes de Newton y cómo se aplican?',
    '¿Qué es el enlace químico y cuáles son sus tipos?',
    '¿Cómo funciona la mitosis y para qué sirve?',
  ],
  11: [
    '¿Cómo se calcula un límite de una función?',
    '¿Qué es una derivada y cuál es su interpretación geométrica?',
    '¿Qué diferencia hay entre ácidos fuertes y débiles?',
    '¿Cómo funciona la electroquímica en las baterías?',
  ],
  12: [
    '¿Qué es una ecuación diferencial y cómo se resuelve?',
    '¿Cómo afecta el cambio climático a los ecosistemas?',
    '¿Qué es la biotecnología y cuáles son sus aplicaciones?',
    '¿Cuáles son los fundamentos de la ética filosófica?',
  ],
};

interface Msg {
  role: 'user' | 'agent';
  text: string;
  subject?: string;
  fuentes?: Array<{ libro: string; materia: string; pagina: number | null }>;
}

export default function Explica() {
  const { user } = useAuth();
  const { lang, t } = useLang();
  const gradeNum = user?.grade ?? 7;
  const presets = PRESETS_BY_GRADE[gradeNum] ?? PRESETS_BY_GRADE[7];
  const gradeDisplay = gradeBadgeLabel(gradeNum);
  const introText = t('student.explicaIntro').replace('{grade}', gradeDisplay);
  const [messages, setMessages] = useState<Msg[]>([
    { role: 'agent', text: introText },
  ]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const scrollRef = useRef<ScrollView>(null);

  const send = async (text: string) => {
    if (!text.trim() || loading) return;
    const userMsg: Msg = { role: 'user', text: text.trim() };
    setMessages(prev => [...prev, userMsg]);
    setPrompt('');
    setError('');
    setLoading(true);
    try {
      const res = await student.agent('explica', text.trim());
      const subject = res.fuentes?.[0]?.materia;
      setMessages(prev => [...prev, { role: 'agent', text: res.respuesta, subject, fuentes: res.fuentes }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: any) {
      setError(e.message ?? t('student.chatProcessError'));
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={localizeCatalogText('Explica', lang)} subtitle={gradeBadgeLabel(user?.grade)} showBack />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 12 }}>
          {error ? <ErrorCard message={error} /> : null}
          <View style={{ gap: 10 }}>
            {messages.map((m, i) => (
              <View key={i} style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                backgroundColor: m.role === 'user' ? colors.bgCardElevated : colors.bgCard,
                maxWidth: '88%', padding: 12, borderRadius: 14,
                borderTopRightRadius: m.role === 'user' ? 4 : 14,
                borderTopLeftRadius: m.role === 'agent' ? 4 : 14,
                borderWidth: 1, borderColor: colors.border,
              }}>
                {m.role === 'agent'
                  ? isSciMathSubject(m.subject)
                    ? <SciMathRenderer content={m.text} fontSize={14} />
                    : <MarkdownText content={m.text} fontSize={14} />
                  : <Text style={[typography.bodyWhite, { fontSize: 14, lineHeight: 20 }]}>{m.text}</Text>
                }
                {m.fuentes?.length ? (
                  <Text style={[typography.caption, { marginTop: 6, fontSize: 10 }]}>
                    {t('student.sourceLabel')}: {m.fuentes[0].libro}
                  </Text>
                ) : null}
              </View>
            ))}
            {loading ? (
              <View style={{ alignSelf: 'flex-start', padding: 12, backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
                <ActivityIndicator size="small" color={colors.accent} />
              </View>
            ) : null}
          </View>
        </ScrollView>

        <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg, gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}>
            {presets.map((p) => (
              <TouchableOpacity key={p} onPress={() => send(p)} style={{
                backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border,
                borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
                flexDirection: 'row', alignItems: 'center', gap: 4,
              }}>
                <Ionicons name="sparkles" size={10} color={colors.accent} />
                <Text style={{ color: colors.textPrimary, fontSize: 11, fontWeight: '600' }}>{localizeCatalogText(p, lang)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput
              value={prompt} onChangeText={setPrompt}
              placeholder={t('student.writeQuestionPlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={[input, { flex: 1, minHeight: 44 }]}
              multiline maxLength={500}
              onSubmitEditing={() => send(prompt)}
            />
            <TouchableOpacity onPress={() => send(prompt)} disabled={!prompt.trim() || loading}
              style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', opacity: (!prompt.trim() || loading) ? 0.4 : 1 }}>
              <Ionicons name="send" size={20} color="#000" />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
