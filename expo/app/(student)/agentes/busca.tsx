import React, { useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { ErrorCard } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { SciMathRenderer, isSciMathSubject } from '@/components/SciMathRenderer';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { student, isRetryable, messageForError } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

const SUGERENCIAS_BY_GRADE: Record<number, string[]> = {
  6: [
    '¿Qué es un ecosistema?',
    '¿Cómo se forma un sismo?',
    '¿Qué es la democracia?',
    '¿Qué son los números negativos?',
  ],
  7: [
    '¿Qué es la energía cinética?',
    '¿Cuándo ocurrió la Revolución Mexicana?',
    '¿Qué es una función lineal?',
    '¿Qué son los derechos humanos?',
  ],
  8: [
    '¿Qué es el enlace químico?',
    '¿Cuándo fue la Primera Guerra Mundial?',
    '¿Qué es el teorema de Pitágoras?',
    '¿Qué diferencia hay entre ácidos y bases?',
  ],
  // Preparatoria
  10: [
    '¿Qué es una ecuación cuadrática?',
    '¿Cuáles son los tipos de enlace químico?',
    '¿Qué es la mitosis?',
    '¿Qué es el movimiento rectilíneo uniforme?',
  ],
  11: [
    '¿Qué es un límite matemático?',
    '¿Qué es la estequiometría?',
    '¿Cómo se calcula una derivada?',
    '¿Qué es el magnetismo?',
  ],
  12: [
    '¿Qué es una ecuación diferencial?',
    '¿Qué son los organismos genéticamente modificados?',
    '¿Qué es la biodiversidad y por qué importa?',
    '¿Qué es la ética kantiana?',
  ],
};

export default function Busca() {
  const router = useRouter();
  const { user } = useAuth();
  const { lang, t } = useLang();
  const sugerencias = SUGERENCIAS_BY_GRADE[user?.grade ?? 7] ?? SUGERENCIAS_BY_GRADE[7];
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState('');
  const [fuente, setFuente] = useState<{ libro: string; materia: string; pagina: number | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [canRetry, setCanRetry] = useState(false);
  const [buscaUsed, setBuscaUsed] = useState(0);
  // Must match the server default (prompt_limits.busca_daily_limit). It read 3
  // here, so a failed fetch below silently showed a limit that was never real.
  const [buscaLimit, setBuscaLimit] = useState(10);
  const [limitsLoaded, setLimitsLoaded] = useState(false);

  useEffect(() => {
    student.limits()
      .then((l) => {
        setBuscaUsed(l.buscaUsedToday);
        setBuscaLimit(l.buscaDailyLimit);
        setLimitsLoaded(true);
      })
      .catch((e) => {
        // Don't invent a number the server never sent — hide the counter
        // instead, and leave a trace so the failure is diagnosable.
        console.warn('[busca] no se pudieron cargar los límites:', e?.message ?? e);
      });
  }, []);

  const remaining = Math.max(0, buscaLimit - buscaUsed);

  const run = async (q?: string) => {
    const query = (q ?? prompt).trim().slice(0, 200);
    if (!query || loading) return;
    if (remaining <= 0) {
      setError(t('student.quickSearchLimitError').replace('{limit}', String(buscaLimit)));
      return;
    }
    setError(''); setResult(''); setLoading(true);
    setLastQuery(query);
    try {
      const res = await student.agent('busca', query);
      setResult(res.respuesta);
      setFuente((res as any).fuente ?? null);
      setBuscaUsed((c) => c + 1);
      setPrompt('');
      setCanRetry(false);
    } catch (e: unknown) {
      // Never render e.message directly: a blocked or dropped request rejects
      // with the platform's own string ("Load failed"), which is English and
      // meaningless to a student. messageForError maps it to Spanish copy.
      setError(messageForError(e, t('student.quickSearchError')));
      setCanRetry(isRetryable(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={localizeCatalogText('Busca', lang)}
        subtitle={
          limitsLoaded
            ? t('student.searchesRemainingToday').replace('{count}', String(remaining))
            : undefined
        }
        showBack
        onBack={() => router.replace('/(student)/agentes')}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>

          <View style={{ backgroundColor: colors.bgCard, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}>
            <Text style={[typography.caption, { lineHeight: 18 }]}>
              {t('student.quickSearchClassroom')}{'\n'}
              {t('student.quickSearchRules').replace('{limit}', String(buscaLimit))}
            </Text>
          </View>

          {error ? (
            <View style={{ marginBottom: 12 }}>
              <ErrorCard
                message={error}
                onRetry={canRetry && lastQuery ? () => run(lastQuery) : undefined}
              />
            </View>
          ) : null}

          {result ? (
            <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.accent + '40', marginBottom: 16 }}>
              {isSciMathSubject(fuente?.materia)
                ? <SciMathRenderer content={result} fontSize={14} />
                : <MarkdownText content={result} fontSize={14} />
              }
              {fuente && (
                <Text style={[typography.caption, { marginTop: 10, fontSize: 11 }]}>
                  {t('student.sourceLabel')}: {fuente.libro}
                </Text>
              )}
            </View>
          ) : null}

          {!result && !loading && (
            <>
              <Text style={[typography.captionBold, { marginBottom: 8 }]}>{t('student.quickSearchSuggestions')}</Text>
              {sugerencias.map((s) => (
                <TouchableOpacity
                  key={s}
                  onPress={() => run(s)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 10,
                    backgroundColor: colors.bgCard, borderRadius: 10, padding: 12,
                    borderWidth: 1, borderColor: colors.border, marginBottom: 8,
                  }}
                >
                  <Ionicons name="search-outline" size={16} color={colors.textMuted} />
                  <Text style={typography.body}>{localizeCatalogText(s, lang)}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}

          {loading && (
            <View style={{ alignItems: 'center', marginTop: 24 }}>
              <ActivityIndicator size="large" color={colors.accent} />
            </View>
          )}
        </ScrollView>

        <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput
              value={prompt}
              onChangeText={(t) => setPrompt(t.slice(0, 200))}
              placeholder={t('student.quickSearchPlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={[input, { flex: 1 }]}
              maxLength={200}
              returnKeyType="search"
              onSubmitEditing={() => run()}
            />
            <TouchableOpacity
              onPress={() => run()}
              disabled={!prompt.trim() || loading || remaining === 0}
              style={{
                width: 44, height: 44, borderRadius: 12,
                backgroundColor: colors.accent,
                alignItems: 'center', justifyContent: 'center',
                opacity: (!prompt.trim() || loading || remaining === 0) ? 0.4 : 1,
              }}
            >
              <Ionicons name="search" size={20} color="#000" />
            </TouchableOpacity>
          </View>
          <Text style={[typography.caption, { textAlign: 'right', marginTop: 4, fontSize: 10 }]}>
            {prompt.length}/200
          </Text>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
