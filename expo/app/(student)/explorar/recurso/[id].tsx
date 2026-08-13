import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform,
  ScrollView, Text, TextInput, TouchableOpacity, View,
} from 'react-native';
import { AgentBadge } from '@/components/AgentBadge';
import { TopBar } from '@/components/TopBar';
import { ErrorCard } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { SciMathRenderer, isSciMathSubject } from '@/components/SciMathRenderer';
import { AGENTS, generatePresets, localizeCatalogText, type AgentKey } from '@/constants/catalog';
import { colors, input, typography } from '@/constants/theme';
import { student } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';

interface Msg {
  role: 'user' | 'agent';
  text: string;
  libro?: string;
}

export default function Recurso() {
  const router = useRouter();
  const { lang, t } = useLang();
  const params = useLocalSearchParams<{ id: string; subject: string; unit: string; page: string; from?: string }>();
  const unitNum = params.id ?? '1';
  const subjectName = decodeURIComponent(params.subject ?? '');
  const fromHome = params.from === 'home';
  const unitTitle = decodeURIComponent(params.unit ?? `Unidad ${unitNum}`);
  const localizedSubjectName = localizeCatalogText(subjectName, lang);
  const localizedUnitTitle = localizeCatalogText(unitTitle, lang);
  const bookPage = params.page ? `p. ${params.page}` : '';
  const loadErrorLabel = t('student.loadContentError');
  const chatErrorLabel = t('student.chatProcessError');
  const loadingBookLabel = t('student.loadingBookContent');
  const unitContentLabel = t('student.unitContentTitle');
  const sourceLabel = t('student.sourceLabel');
  const askAgentsLabel = t('student.askAiAgents');
  const askAboutLabel = t('student.askAboutUnit').replace('{unit}', localizedUnitTitle);
  const summaryPrompt = t('student.summarizeUnitPrompt').replace('{unit}', unitTitle);
  const replyInSelectedLanguage = t('student.replyInSelectedLanguage');

  // Auto-loaded unit summary
  const [summary, setSummary] = useState('');
  const [summaryBook, setSummaryBook] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');

  // Follow-up chat
  const [messages, setMessages] = useState<Msg[]>([]);
  const [prompt, setPrompt] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [activeAgent, setActiveAgent] = useState<AgentKey>('explica');
  const [showChat, setShowChat] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    setSummaryLoading(true);
    setSummaryError('');
    student
      .agent('resumia', summaryPrompt, {
        subject: subjectName,
        tipo: 'antes_examen',
      })
      .then((res) => {
        setSummary(res.respuesta);
        setSummaryBook(res.fuentes?.[0]?.libro ?? '');
      })
      .catch((e) => setSummaryError(e.message ?? loadErrorLabel))
      .finally(() => setSummaryLoading(false));
  }, [loadErrorLabel, summaryPrompt, subjectName]);

  const sendChat = async (text: string, agentKey: AgentKey = activeAgent) => {
    if (!text.trim() || chatLoading) return;
    setMessages((prev) => [...prev, { role: 'user', text: text.trim() }]);
    setPrompt('');
    setChatError('');
    setChatLoading(true);
    try {
      const message = `${text.trim()}${replyInSelectedLanguage}`;
      const res = await student.agent(agentKey, message, { subject: subjectName, topic: unitTitle });
      const libro = res.fuentes?.[0]?.libro ?? res.fuente?.libro ?? '';
      setMessages((prev) => [...prev, { role: 'agent', text: res.respuesta, libro }]);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (e: any) {
      setChatError(e.message ?? chatErrorLabel);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setChatLoading(false);
    }
  };

  const presets = generatePresets(activeAgent, unitTitle, lang);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar
        title={localizedUnitTitle}
        subtitle={[localizedSubjectName, bookPage].filter(Boolean).join(' · ')}
        showBack
        onBack={() =>
          router.replace(
            `/(student)/explorar/${encodeURIComponent(subjectName)}${fromHome ? '?from=home' : ''}` as never
          )
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>

          {/* Auto-loaded unit content */}
          {summaryLoading ? (
            <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, padding: 24, alignItems: 'center', gap: 10, marginBottom: 16 }}>
              <ActivityIndicator color={colors.accent} />
              <Text style={typography.caption}>{loadingBookLabel}</Text>
            </View>
          ) : summaryError ? (
            <View style={{ marginBottom: 16 }}><ErrorCard message={summaryError} /></View>
          ) : (
            <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 16, overflow: 'hidden' }}>
              <View style={{ backgroundColor: colors.accentBg, padding: 14, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Ionicons name="document-text-outline" size={18} color={colors.accent} />
                <Text style={[typography.bodyBold, { color: colors.accent }]}>{unitContentLabel}</Text>
              </View>
              <View style={{ padding: 16 }}>
                {isSciMathSubject(subjectName)
                  ? <SciMathRenderer content={summary} fontSize={14} />
                  : <MarkdownText content={summary} fontSize={14} />}
                {summaryBook ? (
                  <Text style={[typography.caption, { marginTop: 10, fontStyle: 'italic' }]}>
                    {sourceLabel}: {summaryBook}
                  </Text>
                ) : null}
              </View>
            </View>
          )}

          {/* Ask a question toggle */}
          <TouchableOpacity
            onPress={() => setShowChat((v) => !v)}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
              backgroundColor: colors.bgCard, borderRadius: 12, borderWidth: 1,
              borderColor: showChat ? colors.accent : colors.border, padding: 14, marginBottom: 12,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.accent} />
              <Text style={typography.bodyBold}>{askAgentsLabel}</Text>
            </View>
            <Ionicons name={showChat ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
          </TouchableOpacity>

          {showChat && (
            <>
              {/* Agent selector */}
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
                {AGENTS.map((a) => (
                  <TouchableOpacity
                    key={a.key}
                    onPress={() => setActiveAgent(a.key as AgentKey)}
                    style={{
                      flexDirection: 'row', alignItems: 'center', gap: 4,
                      paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999,
                      borderWidth: 1,
                      backgroundColor: activeAgent === a.key ? a.badgeBg : 'transparent',
                      borderColor: activeAgent === a.key ? a.color : colors.border,
                    }}
                  >
                    <AgentBadge
                      icon={a.icon}
                      color={activeAgent === a.key ? a.color : colors.textMuted}
                      backgroundColor={activeAgent === a.key ? a.badgeBg : colors.bgCardElevated}
                      size={10}
                      containerSize={18}
                    />
                    <Text style={{ fontSize: 12, fontWeight: '700', color: activeAgent === a.key ? a.color : colors.textMuted }}>
                      {localizeCatalogText(a.name, lang)}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* Presets */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {presets.map((p) => (
                  <TouchableOpacity
                    key={p}
                    onPress={() => sendChat(p, activeAgent)}
                    style={{
                      backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border,
                      borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6,
                      flexDirection: 'row', alignItems: 'center', gap: 4,
                    }}
                  >
                    <Ionicons name="sparkles" size={10} color={colors.accent} />
                    <Text style={{ color: colors.textPrimary, fontSize: 11, fontWeight: '600' }}>{p}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {chatError ? <View style={{ marginBottom: 8 }}><ErrorCard message={chatError} /></View> : null}

              {/* Chat messages */}
              <View style={{ gap: 10 }}>
                {messages.map((m, i) => (
                  <View
                    key={i}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                      backgroundColor: m.role === 'user' ? colors.bgCardElevated : colors.bgCard,
                      maxWidth: '88%', padding: 12, borderRadius: 14,
                      borderTopRightRadius: m.role === 'user' ? 4 : 14,
                      borderTopLeftRadius: m.role === 'agent' ? 4 : 14,
                      borderWidth: 1, borderColor: colors.border,
                    }}
                  >
                    {m.role === 'agent'
                      ? isSciMathSubject(subjectName)
                        ? <SciMathRenderer content={m.text} fontSize={14} />
                        : <MarkdownText content={m.text} fontSize={14} />
                      : <Text style={[typography.bodyWhite, { fontSize: 14, lineHeight: 20 }]}>{m.text}</Text>
                    }
                    {m.role === 'agent' && m.libro ? (
                      <Text style={[typography.caption, { marginTop: 6, fontSize: 10, fontStyle: 'italic' }]}>
                        {sourceLabel}: {m.libro}
                      </Text>
                    ) : null}
                  </View>
                ))}
                {chatLoading ? (
                  <View style={{ alignSelf: 'flex-start', padding: 12, backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
                    <ActivityIndicator size="small" color={colors.accent} />
                  </View>
                ) : null}
              </View>
            </>
          )}
        </ScrollView>

        {showChat && (
          <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <TextInput
                value={prompt}
                onChangeText={setPrompt}
                placeholder={askAboutLabel}
                placeholderTextColor={colors.textMuted}
                style={[input, { flex: 1, minHeight: 44 }]}
                multiline
                maxLength={500}
                onSubmitEditing={() => sendChat(prompt)}
              />
              <TouchableOpacity
                onPress={() => sendChat(prompt)}
                disabled={!prompt.trim() || chatLoading}
                style={{
                  width: 44, height: 44, borderRadius: 12,
                  backgroundColor: colors.accent,
                  alignItems: 'center', justifyContent: 'center',
                  opacity: !prompt.trim() || chatLoading ? 0.4 : 1,
                }}
              >
                <Ionicons name="send" size={20} color="#000" />
              </TouchableOpacity>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
