import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, LoadingCard, PrimaryButton, SecondaryButton } from '@/components/ui';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

const PRESETS = [
  'Explícame la consigna',
  'Ayúdame a planificar',
  '¿Qué conceptos necesito?',
  'Propón estructura',
];

export default function Tarea() {
  const params = useLocalSearchParams<{ id: string }>();
  const { lang, t } = useLang();
  const [active, setActive] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<string | null>(null);

  const run = (p: string) => {
    setActive(p);
    setResult(null);
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setResult(
        t('student.assignmentHelpResponse').replace('{preset}', localizeCatalogText(p, lang)),
      );
    }, 700);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('student.taskTitle')} showBack rightIcon="ellipsis-horizontal" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ backgroundColor: colors.bgCard, padding: 18, borderRadius: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}>
          <Text style={[typography.screenTitle, { marginBottom: 8 }]}>{localizeCatalogText('Ensayo: Causas de la Revolución Mexicana', lang)}</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <Chip label={localizeCatalogText('Historia', lang)} />
            <Chip label={t('student.dueInOneDay')} />
          </View>
          <Text style={typography.caption}>{t('student.teacherPrefix')} Martínez</Text>
          <Text style={[typography.bodyWhite, { marginTop: 10, fontSize: 14 }]}>
            {localizeCatalogText('Escribe un ensayo de 500 palabras analizando las causas sociales, políticas y económicas de la Revolución Mexicana. Debes citar al menos 2 fuentes del libro SEP.', lang)}
          </Text>
        </View>

        <Text style={[typography.sectionHead]}>{t('student.aiGuidesYou')}</Text>
        <Text style={[typography.body, { marginBottom: 12 }]}>
          {t('student.chooseAiGuidance')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {PRESETS.map((p) => <Chip key={p} label={localizeCatalogText(p, lang)} active={active === p} onPress={() => run(p)} />)}
        </View>

        {loading ? <LoadingCard lines={3} /> : null}
        {result ? (
          <View style={{ backgroundColor: colors.bgCardElevated, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}>
            <Text style={[typography.bodyWhite, { fontSize: 14, lineHeight: 22 }]}>{result}</Text>
            <View style={{ height: 8 }} />
            <CitationBadge bloque={2} unidad={1} pagina={56} />
          </View>
        ) : null}

        <PrimaryButton label={t('student.markCompleted')} icon="checkmark-circle" />
        <View style={{ height: 8 }} />
        <SecondaryButton label={t('student.sendToTeacher')} icon="paper-plane-outline" />
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
