import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, LoadingCard, PrimaryButton, SecondaryButton } from '@/components/ui';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

const PRESETS = [
  'Aprendizajes esperados',
  'Causas y consecuencias',
  'Relaciones entre conceptos',
  'Ideas principales vs secundarias',
];

export default function Analiza() {
  const router = useRouter();
  const { lang, t } = useLang();
  const [preset, setPreset] = useState<string>(PRESETS[0]);
  const [loading, setLoading] = useState<boolean>(false);
  const [done, setDone] = useState<boolean>(false);

  const run = () => {
    setLoading(true);
    setDone(false);
    setTimeout(() => {
      setLoading(false);
      setDone(true);
    }, 800);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={localizeCatalogText('Analiza', lang)} showBack onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>{t('student.analizaIntroTitle')}</Text>
        <Text style={[typography.body, { marginTop: 6, marginBottom: 16 }]}>
          {t('student.analizaIntroText')}
        </Text>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {PRESETS.map((presetLabel) => (
            <Chip key={presetLabel} label={localizeCatalogText(presetLabel, lang)} active={preset === presetLabel} onPress={() => setPreset(presetLabel)} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <Chip label={`${t('student.subjectFieldLabel')}: ${localizeCatalogText('Biología', lang)}`} />
          <Chip label={localizeCatalogText('Unidad 2', lang)} />
        </View>

        <PrimaryButton label={t('student.analyzeResource')} icon="search-outline" onPress={run} />

        <View style={{ height: 20 }} />
        {loading ? <LoadingCard /> : null}

        {done ? (
          <>
            <View
              style={{
                backgroundColor: colors.bgCardCream,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 12,
              }}
            >
              <Image
                source={{ uri: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?w=600' }}
                style={{ height: 130, borderRadius: 10, marginBottom: 12 }}
                contentFit="cover"
              />
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 8 }]}>{localizeCatalogText('Aprendizajes esperados', lang)}</Text>
              {[
                'Identifica las características de los seres vivos.',
                'Describe los procesos de nutrición, relación y reproducción.',
                'Explica la importancia de la biodiversidad.',
              ].map((item, i) => (
                <View key={`ae-${i}`} style={{ flexDirection: 'row', gap: 10, marginBottom: 6 }}>
                  <Text style={{ color: colors.accent, fontSize: 15 }}>•</Text>
                  <Text style={[typography.bodyWhite, { flex: 1, fontSize: 14 }]}>{localizeCatalogText(item, lang)}</Text>
                </View>
              ))}
            </View>

            <View
              style={{
                backgroundColor: colors.bgCardWarm,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 12,
              }}
            >
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 10 }]}>{t('student.relationMapTitle')}</Text>
              {[
                { t: 'Célula', level: 0 },
                { t: 'Nutrición', level: 1 },
                { t: 'Fotosíntesis', level: 2 },
                { t: 'Respiración', level: 2 },
                { t: 'Reproducción', level: 1 },
              ].map((n, i) => (
                <View key={`rel-${i}`} style={{ flexDirection: 'row', marginBottom: 6, paddingLeft: n.level * 18 }}>
                  <Text style={{ color: colors.accent, marginRight: 8 }}>
                    {n.level === 0 ? '◆' : n.level === 1 ? '▸' : '·'}
                  </Text>
                  <Text style={[typography.bodyWhite, { fontSize: 14 }]}>{localizeCatalogText(n.t, lang)}</Text>
                </View>
              ))}
            </View>

            <View
              style={{
                backgroundColor: colors.bgCardWarm,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 16,
              }}
            >
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 8 }]}>{t('student.keyConceptsTitle')}</Text>
              <Text style={[typography.bodyWhite, { fontSize: 14 }]}>
                {localizeCatalogText('Célula', lang)} (p. 12) · {localizeCatalogText('Organismo', lang)} (p. 15) · {localizeCatalogText('Ecosistema', lang)} (p. 20) · {localizeCatalogText('Adaptación', lang)} (p. 25) · {localizeCatalogText('Evolución', lang)} (p. 30)
              </Text>
            </View>

            <CitationBadge bloque={1} unidad={2} pagina={42} />
            <Text style={[typography.caption, { marginTop: 6, marginBottom: 16 }]}>
              {t('student.sepApprovedOnly')}
            </Text>

            <PrimaryButton label={t('student.saveAnalysis')} icon="bookmark-outline" />
            <View style={{ height: 8 }} />
            <SecondaryButton label={t('student.addToStudyPlan')} icon="calendar-outline" />
          </>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
