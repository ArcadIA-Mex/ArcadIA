import React, { useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { LangToggle } from '@/components/LangToggle';
import { admin, type AdminAnalytics } from '@/lib/api';

function KPI({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border }}>
      <Text style={[typography.caption, { marginBottom: 6 }]}>{label}</Text>
      <Text style={[typography.statMD, { color: color ?? colors.textPrimary }]}>{value}</Text>
      {sub ? <Text style={[typography.caption, { marginTop: 2, fontSize: 10 }]}>{sub}</Text> : null}
    </View>
  );
}

export default function AdminHome() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { t } = useLang();
  const [data, setData] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try { setData(await admin.analytics(30)); } catch {}
    setLoading(false); setRefreshing(false);
  };

  useEffect(() => { load(); }, []);

  const ACTIONS = [
    { label: t('admin.users'), icon: 'people-outline', route: '/(admin)/escuelas' },
    { label: t('admin.accessCodes'), icon: 'key-outline', route: '/(admin)/escuelas' },
    { label: t('admin.analytics'), icon: 'bar-chart-outline', route: '/(admin)/analitica' },
    { label: t('admin.docentesLabel'), icon: 'school-outline', route: '/(admin)/analitica/docentes' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <Text style={typography.screenTitle}>{t('admin.title')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <LangToggle />
            <TouchableOpacity onPress={logout}>
              <Ionicons name="log-out-outline" size={22} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
        <Text style={[typography.caption, { marginBottom: 20 }]}>{user?.schoolName}</Text>

        {loading
          ? <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          : data
            ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                  <KPI label={t('admin.students')} value={data.totals.total_students} color={colors.accent} />
                  <KPI label={t('admin.teachers')} value={data.totals.total_teachers} />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginBottom: 20 }}>
                  <KPI label={t('admin.prompts30d')} value={data.totals.total_prompts} />
                  <KPI label={t('admin.activeUsers')} value={data.totals.active_users} sub={t('admin.last30Days')} />
                </View>

                {data.ragStatus.length > 0 && (
                  <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 16 }}>
                    <Text style={[typography.bodyBold, { marginBottom: 10 }]}>{t('admin.indexedBooks')}</Text>
                    {data.ragStatus.map(r => (
                      <View key={r.grade} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                        <Text style={[typography.caption, { flex: 1 }]}>{t('admin.grade')} {r.grade} · {r.subjects} {t('admin.subjects')}</Text>
                        <Text style={[typography.captionBold, { color: colors.accent }]}>{r.chunks} {t('admin.fragments')}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {data.byAgent.length > 0 && (
                  <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 20 }}>
                    <Text style={[typography.bodyBold, { marginBottom: 10 }]}>{t('admin.usageByAgent')}</Text>
                    {data.byAgent.map(r => (
                      <View key={r.agent} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5 }}>
                        <Text style={typography.caption}>{r.agent}</Text>
                        <Text style={[typography.captionBold, { color: colors.accent }]}>{r.count}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )
            : null}

        <Text style={[typography.bodyBold, { marginBottom: 12 }]}>{t('admin.actions')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {ACTIONS.map(a => (
            <TouchableOpacity key={a.label} onPress={() => router.push(a.route as never)} style={{
              width: '47.5%', backgroundColor: colors.bgCard, borderRadius: 12, padding: 16,
              borderWidth: 1, borderColor: colors.border, gap: 8,
            }}>
              <Ionicons name={a.icon as never} size={24} color={colors.accent} />
              <Text style={typography.bodyBold}>{a.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
