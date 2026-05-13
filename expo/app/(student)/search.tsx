import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState, useMemo, useEffect } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { SEP_CURRICULUM, getSubjectImage, localizeCatalogText } from '@/constants/catalog';
import { PrimaryButton, SepCitationBadge } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import { useLevelTheme } from '@/providers/LevelThemeProvider';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

const MAX_CHARS = 280;

export default function StudentSearch() {
  const router = useRouter();
  const { user } = useAuth();
  const { grade, theme, isGrade1, isGrade3 } = useLevelTheme();
  const { lang, t } = useLang();
  const [query, setQuery] = useState<string>('');
  const [recents, setRecents] = useState<string[]>([]);

  useEffect(() => {
    student.history()
      .then((logs) => {
        const seen = new Set<string>();
        const prompts: string[] = [];
        for (const log of logs) {
          const q = log.prompt.trim();
          if (!seen.has(q)) { seen.add(q); prompts.push(q); }
          if (prompts.length >= 3) break;
        }
        setRecents(prompts);
      })
      .catch(() => {});
  }, []);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const grado = SEP_CURRICULUM.grados[grade - 1];
  const accent = theme.palette.accent;

  const placeholder = useMemo(() => {
    if (isGrade1) return t('student.searchPlaceholder');
    if (isGrade3) return t('student.searchSEP2');
    return t('student.writeQuestionPlaceholder');
  }, [isGrade1, isGrade3, t]);

  const canSubmit = query.trim().length > 3 && query.length <= MAX_CHARS;

  const onSubmit = () => {
    if (!canSubmit) return;
    setSubmitted(query.trim());
  };

  const fieldHeight = isGrade1 ? 56 : isGrade3 ? 44 : 48;
  const radius = isGrade1 ? 20 : isGrade3 ? 8 : 12;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 }}>
          <TouchableOpacity onPress={() => router.back()} style={{ padding: 6 }}>
            <Ionicons name="close" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={[typography.screenTitle, { flex: 1, marginLeft: 8, fontSize: 20 }]}>{t('student.quickSearchPageTitle')}</Text>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: accent + '22', borderWidth: 1, borderColor: accent + '55', marginBottom: 14 }}>
            <Text style={{ fontSize: 11, color: accent, fontWeight: '600' }}>📚 {t('student.basedOnSepBooks').replace('{grade}', localizeCatalogText(grado.nombre, lang))}</Text>
          </View>

          <View style={{ position: 'relative' }}>
            <TextInput
              value={query}
              onChangeText={(t) => setQuery(t.slice(0, MAX_CHARS))}
              placeholder={placeholder}
              placeholderTextColor={colors.textMuted}
              multiline
              autoFocus
              style={{
                minHeight: fieldHeight,
                maxHeight: 140,
                backgroundColor: colors.bgCard,
                borderRadius: radius,
                borderWidth: 1,
                borderColor: colors.border,
                color: colors.textPrimary,
                paddingHorizontal: 14,
                paddingVertical: 12,
                fontSize: isGrade1 ? 17 : 15,
                textAlignVertical: 'top',
              }}
            />
            <Text style={{ position: 'absolute', right: 10, bottom: -18, fontSize: 11, color: colors.textMuted }}>
              {query.length}/{MAX_CHARS}
            </Text>
          </View>

          <View style={{ height: 22 }} />

          <Text style={[typography.captionBold, { marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }]}>{t('student.filterBySubjectLabel')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
            <Chip label={t('student.allSubjects')} active accent={accent} />
            {grado.materias.slice(0, 5).map((m) => (
              <Chip key={m.id} label={localizeCatalogText(m.nombre, lang).split(' ')[0]} imageUrl={getSubjectImage(m.nombre)} accent={accent} />
            ))}
          </ScrollView>

          {recents.length > 0 ? (
            <>
              <Text style={[typography.captionBold, { marginTop: 18, marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.5 }]}>{t('student.recentsTitle')}</Text>
              <View style={{ gap: 6 }}>
                {recents.map((r) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setQuery(r)}
                    style={{ padding: 10, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8 }}
                  >
                    <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                    <Text style={{ fontSize: 13, color: colors.textSecondary, flex: 1 }} numberOfLines={1}>{r}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}

          <View style={{ marginTop: 20 }}>
            <PrimaryButton
              label={isGrade1 ? t('student.askButtonGrade1') : isGrade3 ? t('student.searchButton') : t('student.askButton')}
              onPress={onSubmit}
              disabled={!canSubmit}
              style={{ backgroundColor: accent }}
            />
          </View>

          {submitted ? (
            <View style={{ marginTop: 20, padding: 16, borderRadius: radius, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border }}>
              <Text style={[typography.bodyBold, { marginBottom: 8 }]}>{t('student.answerTitle')}</Text>
              <Text style={[typography.bodyWhite, { lineHeight: 22 }]}>
                {t('student.verifiedAnswerText').replace('{grade}', localizeCatalogText(grado.nombre, lang)).replace('{question}', submitted)}
              </Text>
              <SepCitationBadge bookTitle={grado.materias[2]?.nombre ?? 'Saberes y Pensamiento Científico'} collection={grado.coleccion} grade={grado.nombre} />
              <Text style={[typography.caption, { marginTop: 10, fontStyle: 'italic' }]}>
                {t('student.verifiedSepOnly')}
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Chip({ label, active, accent, imageUrl }: { label: string; active?: boolean; accent: string; imageUrl?: string }) {
  return (
    <View style={{ paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: active ? accent : 'transparent', borderWidth: 1, borderColor: active ? accent : colors.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
      {imageUrl ? <Image source={{ uri: imageUrl }} style={{ width: 18, height: 18, borderRadius: 9 }} /> : null}
      <Text style={{ fontSize: 12, color: active ? '#fff' : colors.textSecondary, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}
