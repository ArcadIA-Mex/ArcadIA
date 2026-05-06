import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { student, type PromptLog } from '@/lib/api';

const AGENT_ICONS: Record<string, string> = {
  explica: 'school-outline',
  resumia: 'document-text-outline',
  destaca: 'star-outline',
  planifica: 'calendar-outline',
  busca: 'search-outline',
};

const AGENT_LABELS: Record<string, string> = {
  explica: 'Explica', resumia: 'Resume', destaca: 'Destaca', planifica: 'Planifica', busca: 'Busca',
};

function formatTime(ts: number): string {
  const now = Date.now() / 1000;
  const diff = now - ts;
  const d = new Date(ts * 1000);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  const hh = d.getHours().toString().padStart(2, '0');
  const mm = d.getMinutes().toString().padStart(2, '0');

  if (d.toDateString() === today.toDateString()) return `Hoy ${hh}:${mm}`;
  if (d.toDateString() === yesterday.toDateString()) return `Ayer ${hh}:${mm}`;
  return `${d.getDate()}/${d.getMonth() + 1} ${hh}:${mm}`;
}

export default function Historial() {
  const [logs, setLogs] = useState<PromptLog[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    student.history()
      .then(setLogs)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Historial completo" showBack />
      {loading ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : logs.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <Text style={typography.caption}>Aún no tienes actividad registrada.</Text>
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16 }}
          ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={(AGENT_ICONS[item.agent] ?? 'chatbubble-outline') as any} size={18} color={colors.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <Text style={[typography.bodyBold, { fontSize: 13 }]}>
                    {AGENT_LABELS[item.agent] ?? item.agent}{item.subject ? ` · ${item.subject}` : ''}
                  </Text>
                  <Text style={[typography.caption, { fontSize: 10 }]}>{formatTime(item.created_at)}</Text>
                </View>
                <Text style={[typography.caption, { marginTop: 3, fontSize: 12, lineHeight: 17 }]} numberOfLines={2}>
                  {item.prompt}
                </Text>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}
