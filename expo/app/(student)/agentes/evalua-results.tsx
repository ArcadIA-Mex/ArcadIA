import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, DisclaimerBar, PrimaryButton, SecondaryButton } from '@/components/ui';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

export default function EvaluaResults() {
  const params = useLocalSearchParams<{ score: string; total: string; correct: string }>();
  const router = useRouter();
  const { lang, t } = useLang();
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
      <TopBar title={t('student.resultsTitle')} showBack onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <Text style={typography.statXL}>{score}<Text style={{ color: colors.textMuted, fontSize: 24 }}>/100</Text></Text>
          <Text style={[typography.bodyWhite, { marginTop: 6, fontSize: 16 }]}>
            {passed ? t('student.passedStatus') : t('student.keepPracticingStatus')}
          </Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {t('student.correctAnswersCount').replace('{correct}', String(correct)).replace('{total}', String(total))}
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

        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>{t('student.reviewByQuestionTitle')}</Text>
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
              <Text style={typography.bodyWhite}>{t('student.questionLabel').replace('{number}', String(i + 1))}</Text>
              <Ionicons name={ok ? 'checkmark-circle' : 'close-circle'} size={22} color={ok ? colors.accent : colors.danger} />
            </View>
          );
        })}

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>{t('student.conceptsToReinforceTitle')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['Evolución', 'Mitosis', 'Ecosistemas'].map((c) => <Chip key={c} label={localizeCatalogText(c, lang)} />)}
        </View>

        <View style={{ height: 22 }} />
        <Text style={[typography.sectionHead, { marginBottom: 8 }]}>{t('student.personalizedImprovementPlanTitle')}</Text>
        {[
          { title: t('student.reviewContentTitle'), desc: t('student.reviewContentDesc') },
          { title: t('student.practicalExercisesTitle'), desc: t('student.practicalExercisesDesc') },
          { title: t('student.groupDiscussionTitle'), desc: t('student.groupDiscussionDesc') },
        ].map((item) => (
          <View
            key={item.title}
            style={{
              backgroundColor: colors.bgCard,
              padding: 14,
              borderRadius: 12,
              marginBottom: 10,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <Text style={typography.bodyBold}>{item.title}</Text>
            <Text style={[typography.body, { marginTop: 4, fontSize: 13 }]}>{item.desc}</Text>
          </View>
        ))}

        <View style={{ height: 16 }} />
        <PrimaryButton label={t('student.practiceWeakConcepts')} icon="flash-outline" onPress={() => router.replace('/(student)/agentes/evalua')} />
        <View style={{ height: 8 }} />
        <SecondaryButton label={t('student.viewDetailedSolutions')} icon="eye-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label={t('student.shareWithTeacher')} icon="paper-plane-outline" />
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
