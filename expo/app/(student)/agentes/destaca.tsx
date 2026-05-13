import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, ErrorCard, PrimaryButton } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

export default function Destaca() {
  const { lang, t } = useLang();
  const [prompt, setPrompt] = useState('');
  const [subject, setSubject] = useState('');
  const [result, setResult] = useState('');
  const [conceptosMaestro, setConceptosMaestro] = useState<string[]>([]);
  const [fuentes, setFuentes] = useState<Array<{ libro: string; materia: string; pagina: number | null }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    if (!prompt.trim() || loading) return;
    setError(''); setResult(''); setLoading(true);
    try {
      const res = await student.agent('destaca', prompt.trim(), { subject: subject.trim() || undefined });
      setResult(res.respuesta);
      setConceptosMaestro((res as any).conceptosMaestro ?? []);
      setFuentes(res.fuentes ?? []);
    } catch (e: any) {
      setError(e.message ?? t('student.highlightError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={localizeCatalogText('Destaca', lang)} subtitle={t('student.destacaSubtitle')} showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        {conceptosMaestro.length > 0 && (
          <View style={{ backgroundColor: colors.accent + '15', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.accent + '40', marginBottom: 16 }}>
            <Text style={[typography.captionBold, { color: colors.accent, marginBottom: 6 }]}>{t('student.teacherConceptsLabel')}</Text>
            {conceptosMaestro.map((c, i) => (
              <Text key={i} style={[typography.caption, { marginBottom: 2 }]}>• {localizeCatalogText(c, lang)}</Text>
            ))}
          </View>
        )}

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('student.optionalSubjectLabel')}</Text>
        <TextInput
          value={subject} onChangeText={setSubject}
          placeholder={t('student.subjectPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={[input, { marginBottom: 12 }]}
        />

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('student.highlightTopicLabel')}</Text>
        <TextInput
          value={prompt} onChangeText={setPrompt}
          placeholder={t('student.highlightTopicPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
          multiline maxLength={400}
        />

        <View style={{ marginTop: 16 }}>
          <PrimaryButton label={loading ? t('student.highlightingPoints') : t('student.highlightPointsButton')} onPress={run} disabled={loading || !prompt.trim()} />
        </View>

        {loading
          ? <View style={{ alignItems: 'center', marginTop: 32 }}><ActivityIndicator size="large" color={colors.accent} /></View>
          : result
            ? (
              <View style={{ marginTop: 20, backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border }}>
                <MarkdownText content={result} fontSize={14} />
                {fuentes.length > 0 && (
                  <Text style={[typography.caption, { marginTop: 12, fontSize: 11, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }]}>
                    {t('student.sourceLabel')}: {fuentes[0].libro}
                  </Text>
                )}
              </View>
            )
            : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
