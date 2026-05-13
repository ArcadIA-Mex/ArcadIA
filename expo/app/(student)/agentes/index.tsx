import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { AgentBadge } from '@/components/AgentBadge';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, ProgressBar, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';
import { AGENTS, localizeCatalogText } from '@/constants/catalog';
import { student, type LimitsResponse } from '@/lib/api';
import { useLevelTheme } from '@/providers/LevelThemeProvider';
import { useLang } from '@/providers/LanguageProvider';

export default function AgentsHub() {
  const router = useRouter();
  const { visibleAgents, isPrimaria, theme } = useLevelTheme();
  const { lang, t } = useLang();
  const [limits, setLimits] = useState<LimitsResponse | null>(null);

  useEffect(() => {
    student.limits().then(setLimits).catch(() => {});
  }, []);

  const used = limits?.promptsUsedToday ?? 0;
  const limit = limits?.dailyLimit ?? 30;
  const reached = used >= limit;

  const primaryAgents = visibleAgents.slice(0, isPrimaria ? visibleAgents.length : 4);
  const moreAgents = isPrimaria ? [] : visibleAgents.slice(4);
  const buscaTools = moreAgents.filter((a) => a.key === 'busca');

  const tileRadius = theme.radius.lg;

  const agentHubSlot = (a: (typeof AGENTS)[number]) => {
    const agentMeta = AGENTS.find((item) => item.key === a.key) ?? a;
    const borderColor = agentMeta.color + '66';
    const showDesc = !isPrimaria;
    return (
      <View key={a.key} style={{ flex: 1, minWidth: 0 }}>
        <TouchableOpacity
          onPress={() => router.push(`/(student)/agentes/${a.key}` as never)}
          style={{
            width: '100%',
            minHeight: isPrimaria ? 156 : 150,
            backgroundColor: colors.bgCard,
            padding: isPrimaria ? 15 : 16,
            borderRadius: tileRadius,
            borderWidth: 2,
            borderColor: borderColor,
            justifyContent: 'space-between',
            shadowColor: '#000',
            shadowOpacity: 0.04,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          }}
          testID={`agent-${a.key}`}
        >
          <AgentBadge
            icon={agentMeta.icon}
            color={agentMeta.color}
            backgroundColor={agentMeta.badgeBg}
            size={isPrimaria ? 24 : 20}
            containerSize={isPrimaria ? 44 : 40}
          />
          <Text style={[typography.bodyBold, { fontSize: isPrimaria ? 16 : 15 }]} numberOfLines={isPrimaria ? 2 : undefined}>{localizeCatalogText(a.name, lang)}</Text>
          {showDesc ? (
            <View style={{ gap: 4 }}>
              <Text style={[typography.caption, { minHeight: 32, lineHeight: 18 }]}>{localizeCatalogText(a.desc, lang)}</Text>
              <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accentBg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4 }}>
                <Text style={{ fontSize: 10, fontWeight: '700', color: reached ? colors.danger : colors.accent }}>
                  {reached ? t('student.limitShort') : t('student.available')}
                </Text>
              </View>
            </View>
          ) : null}
        </TouchableOpacity>
      </View>
    );
  };

  const emptyHubSlot = (key: string) => <View key={key} style={{ flex: 1, minWidth: 0 }} />;

  const renderThreeColAgentRows = (agents: readonly (typeof AGENTS)[number][]) => {
    const n = agents.length;
    const row1 = agents.slice(0, 3);
    const row2 = agents.slice(3, 6);
    const row2Slots: React.ReactNode[] = row2.map((a) => agentHubSlot(a));
    while (row2Slots.length < 3) row2Slots.push(emptyHubSlot(`agent-spacer-${row2Slots.length}`));
    return (
      <View style={{ gap: 12, width: '100%' }}>
        <View style={{ flexDirection: 'row', gap: 12, width: '100%', alignSelf: 'stretch' }}>
          {row1.map((a) => agentHubSlot(a))}
          {row1.length < 3 ? Array.from({ length: 3 - row1.length }, (_, i) => emptyHubSlot(`r1-spacer-${i}`)) : null}
        </View>
        {n > 3 ? (
          <View style={{ flexDirection: 'row', gap: 12, width: '100%', alignSelf: 'stretch' }}>
            {row2Slots}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={isPrimaria ? t('student.myAgentsTitle') : t('student.aiAgentsTitle')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, flexGrow: 1, width: '100%', alignSelf: 'stretch' }}>
        {/* Prompt counter card */}
        {!isPrimaria ? (
          <View style={{
            backgroundColor: colors.bgCard,
            borderRadius: 14,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 20,
            shadowColor: '#000',
            shadowOpacity: 0.04,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
          }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View>
                <Text style={[typography.bodyBold, { fontSize: 15 }]}>{t('student.promptsTodayTitle')}</Text>
                <Text style={[typography.caption, { marginTop: 2 }]}>{t('student.eachAgentCountsPrompt')}</Text>
              </View>
              <Text style={{ color: reached ? colors.danger : colors.accent, fontWeight: '900', fontSize: 22 }}>
                {used}/{limit}
              </Text>
            </View>
            <ProgressBar pct={(used / limit) * 100} color={reached ? colors.danger : colors.accent} height={8} />
            {reached ? (
              <Text style={[typography.caption, { marginTop: 8, color: colors.danger }]}>
                {t('student.promptLimitReached')}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={{
            backgroundColor: colors.bgCardElevated,
            borderRadius: tileRadius,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}>
            <Text style={{ fontSize: 32 }}>🌟</Text>
            <Text style={[typography.bodyBold, { flex: 1, fontSize: 16 }]}>
              {t('student.learnedToday')}
            </Text>
          </View>
        )}

        <SectionHeader title={isPrimaria ? t('student.chooseAgent') : t('student.mainAgents')} />
        {renderThreeColAgentRows(primaryAgents)}

        {buscaTools.length > 0 ? (
          <>
            <View style={{ height: 24 }} />
            <SectionHeader title={t('student.moreTools')} />
            {/* Same 3-column tile width as Agentes principales (one tile + spacers) */}
            <View style={{ marginTop: 4, width: '100%' }}>{renderThreeColAgentRows(buscaTools)}</View>
          </>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
