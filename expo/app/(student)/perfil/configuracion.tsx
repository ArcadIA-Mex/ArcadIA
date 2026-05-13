import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 1, textTransform: 'uppercase' }]}>{title}</Text>
      <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}

function Row({ label, value, toggle, onToggle }: { label: string; value?: string; toggle?: boolean; onToggle?: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={[typography.bodyWhite, { fontSize: 14, flex: 1 }]}>{label}</Text>
      {toggle != null ? (
        <Switch
          value={toggle}
          onValueChange={onToggle}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {value ? <Text style={typography.caption}>{value}</Text> : null}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      )}
    </View>
  );
}

export default function Configuracion() {
  const router = useRouter();
  const { t } = useLang();
  const { user } = useAuth();
  const [reminder, setReminder] = useState<boolean>(true);
  const [results, setResults] = useState<boolean>(true);
  const [messages, setMessages] = useState<boolean>(true);
  const [motivation, setMotivation] = useState<boolean>(false);
  const [shareProgress, setShareProgress] = useState<boolean>(true);
  const [anonymous, setAnonymous] = useState<boolean>(true);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('student.settingsTitle')} showBack onBack={() => router.replace('/(student)/perfil')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Section title={t('student.accountSection')}>
          <Row label={t('student.fullNameLabel')} value={user ? `${user.nombre} ${user.apellido}` : '—'} />
          <Row label={t('student.emailLabel')} value={user?.email ?? '—'} />
          <Row label={t('student.passwordLabel')} value={t('student.changeLabel')} />
          <Row label={t('student.schoolGradeLabel')} value={user?.grade ? `${user.grade}° ${user.schoolName ?? ''}` : '—'} />
        </Section>

        <Section title={t('student.notificationsSection')}>
          <Row label={t('student.dailyStudyReminder')} toggle={reminder} onToggle={setReminder} />
          <Row label={t('student.examResultsLabel')} toggle={results} onToggle={setResults} />
          <Row label={t('student.teacherMessagesLabel')} toggle={messages} onToggle={setMessages} />
          <Row label={t('student.dailyMotivationLabel')} toggle={motivation} onToggle={setMotivation} />
        </Section>

        <Section title={t('student.privacySection')}>
          <Row label={t('student.shareProgressTeacherLabel')} toggle={shareProgress} onToggle={setShareProgress} />
          <Row label={t('student.anonymousAnalyticsLabel')} toggle={anonymous} onToggle={setAnonymous} />
          <Row label={t('student.exportDataLabel')} value="" />
          <Row label={t('student.deleteAccountLabel')} value="" />
        </Section>

        <Section title={t('student.appearanceSection')}>
          <Row label={t('student.darkModeLabel')} value={t('student.activeLabel')} />
          <Row label={t('student.textSizeLabel')} value={t('student.normalLabel')} />
        </Section>

        <Section title={t('student.aboutSection')}>
          <Row label={t('student.versionLabel')} value="1.0.0" />
          <Row label={t('student.termsOfUseLabel')} value="" />
          <Row label={t('student.privacyPolicyLabel')} value="" />
        </Section>
      </ScrollView>
    </View>
  );
}
