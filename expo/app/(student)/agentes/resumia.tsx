import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, PrimaryButton } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { SciMathRenderer, isSciMathSubject } from '@/components/SciMathRenderer';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

const TIPOS = [
  { key: 'resumen', labelKey: 'student.generalSummaryOption' },
  { key: 'ideas_clave', labelKey: 'student.keyIdeasOption' },
  { key: 'antes_examen', labelKey: 'student.beforeExamOption' },
] as const;

type TipoKey = typeof TIPOS[number]['key'];

export default function Resumia() {
  const { lang, t } = useLang();
  const [tipo, setTipo] = useState<TipoKey>('resumen');
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState('');
  const [resultSubject, setResultSubject] = useState<string | undefined>();
  const [fuentes, setFuentes] = useState<Array<{ libro: string; materia: string; pagina: number | null }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    if (!prompt.trim() || loading) return;
    setError(''); setResult(''); setLoading(true);
    try {
      const res = await student.agent('resumia', prompt.trim(), { tipo });
      setResult(res.respuesta);
      setResultSubject(res.fuentes?.[0]?.materia);
      setFuentes(res.fuentes ?? []);
    } catch (e: any) {
      setError(e.message ?? t('student.summaryError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={localizeCatalogText('ResumIA', lang)} subtitle={t('student.resumiaSubtitle')} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        <Text style={[typography.captionBold, { marginBottom: 8 }]}>{t('student.summaryTypeLabel')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          {TIPOS.map((option) => (
            <TouchableOpacity key={option.key} onPress={() => setTipo(option.key)} style={{
              flex: 1, padding: 10, borderRadius: 10, alignItems: 'center',
              backgroundColor: tipo === option.key ? colors.accent + '22' : colors.bgCard,
              borderWidth: 1, borderColor: tipo === option.key ? colors.accent : colors.border,
            }}>
              <Text style={{ color: tipo === option.key ? colors.accent : colors.textMuted, fontWeight: '700', fontSize: 12, textAlign: 'center' }}>
                {t(option.labelKey)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('student.whatToSummarizeLabel')}</Text>
        <TextInput
          value={prompt} onChangeText={setPrompt}
          placeholder={localizeCatalogText(t('student.summarizePlaceholder'), lang)}
          placeholderTextColor={colors.textMuted}
          style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
          multiline maxLength={400}
        />

        <View style={{ marginTop: 16 }}>
          <PrimaryButton label={loading ? t('student.generatingSummary') : t('student.generateSummary')} onPress={run} disabled={loading || !prompt.trim()} />
        </View>

        {loading
          ? <View style={{ alignItems: 'center', marginTop: 32 }}><ActivityIndicator size="large" color={colors.accent} /></View>
          : result
            ? (
              <View style={{ marginTop: 20, backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border }}>
                {isSciMathSubject(resultSubject)
                  ? <SciMathRenderer content={result} fontSize={14} />
                  : <MarkdownText content={result} fontSize={14} />
                }
                {fuentes.length > 0 && (
                  <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                    <Text style={[typography.caption, { fontSize: 11 }]}>{t('student.sourceLabel')}: {fuentes[0].libro}</Text>
                  </View>
                )}
              </View>
            )
            : null}
      </ScrollView>
    </View>
  );
}
