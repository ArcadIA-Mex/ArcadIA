import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, ErrorCard, PrimaryButton } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

export default function Planifica() {
  const router = useRouter();
  const { lang, t } = useLang();
  const [prompt, setPrompt] = useState('');
  const [sesiones, setSesiones] = useState(2);
  const [result, setResult] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    if (!prompt.trim() || loading) return;
    setError(''); setResult(''); setLoading(true);
    try {
      const res = await student.agent('planifica', prompt.trim(), { sesiones });
      setResult(res.respuesta);
    } catch (e: any) {
      setError(e.message ?? t('student.planError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={localizeCatalogText('Planifica', lang)} subtitle={t('student.planificaSubtitle')} showBack onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>{t('student.studyTopicLabel')}</Text>
        <TextInput
          value={prompt} onChangeText={setPrompt}
          placeholder={t('student.studyTopicPlaceholder')}
          placeholderTextColor={colors.textMuted}
          style={[input, { minHeight: 80, textAlignVertical: 'top', marginBottom: 16 }]}
          multiline maxLength={300}
        />

        <Text style={[typography.captionBold, { marginBottom: 8 }]}>{t('student.sessionCountLabel')}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
          {[1, 2, 3].map(n => (
            <TouchableOpacity key={n} onPress={() => setSesiones(n)} style={{
              flex: 1, padding: 14, borderRadius: 10, alignItems: 'center',
              backgroundColor: sesiones === n ? colors.accent + '22' : colors.bgCard,
              borderWidth: 1, borderColor: sesiones === n ? colors.accent : colors.border,
            }}>
              <Text style={{ color: sesiones === n ? colors.accent : colors.textMuted, fontWeight: '800', fontSize: 18 }}>{n}</Text>
              <Text style={{ color: sesiones === n ? colors.accent : colors.textMuted, fontSize: 11, marginTop: 2 }}>
                {n === 1 ? t('student.singleSessionLabel') : t('student.multipleSessionsLabel')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <PrimaryButton label={loading ? t('student.creatingPlan') : t('student.createStudyPlan')} onPress={run} disabled={loading || !prompt.trim()} />

        {loading
          ? <View style={{ alignItems: 'center', marginTop: 32 }}><ActivityIndicator size="large" color={colors.accent} /></View>
          : result
            ? (
              <View style={{ marginTop: 20, backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border }}>
                <MarkdownText content={result} fontSize={14} />
              </View>
            )
            : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
