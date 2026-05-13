import React, { useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { admin, type AdminAnalytics } from '@/lib/api';

const KPI_CONFIGS = [
  { icon: '👨‍🎓', bg: '#E6F7F5', accent: '#0B9E8A', label: '' },
  { icon: '👩‍🏫', bg: '#EDE9FE', accent: '#7C3AED', label: '' },
  { icon: '💬', bg: '#FEF3C7', accent: '#F59E0B', label: '' },
  { icon: '🏫', bg: '#DBEAFE', accent: '#3B82F6', label: '' },
];

const ACTION_CONFIGS = [
  { icon: '👥', bg: '#E6F7F5', accent: '#0B9E8A' },
  { icon: '🔑', bg: '#EDE9FE', accent: '#7C3AED' },
  { icon: '📊', bg: '#DBEAFE', accent: '#3B82F6' },
  { icon: '🏫', bg: '#FEF3C7', accent: '#F59E0B' },
];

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

  const kpiValues = data ? [
    { l: t('admin.students'), v: String(data.totals.total_students) },
    { l: t('admin.teachers'), v: String(data.totals.total_teachers) },
    { l: t('admin.prompts30d'), v: String(data.totals.total_prompts) },
    { l: t('admin.activeUsers'), v: String(data.totals.active_users) },
  ] : [
    { l: t('admin.students'), v: '…' },
    { l: t('admin.teachers'), v: '…' },
    { l: t('admin.prompts30d'), v: '…' },
    { l: t('admin.activeUsers'), v: '…' },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        {/* Header */}
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, backgroundColor: colors.bgCardElevated, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.screenTitle, { fontSize: 20 }]}>{t('admin.title')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                <Text style={{ fontSize: 14 }}>🏫</Text>
                <Text style={[typography.caption, { fontSize: 12 }]}>{user?.schoolName ?? 'Institución'}</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#DBEAFE', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#3B82F6' }}>
                <Text style={{ fontSize: 18 }}>🔐</Text>
              </View>
            </View>
          </View>
        </View>

        {/* KPI grid */}
        <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
          <Text style={[typography.sectionHead, { fontSize: 16, marginBottom: 12 }]}>Métricas del sistema</Text>
          {loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
              {kpiValues.map((k, i) => {
                const cfg = KPI_CONFIGS[i];
                return (
                  <View key={k.l} style={{
                    width: '47%',
                    backgroundColor: colors.bgCard,
                    borderRadius: 16,
                    padding: 16,
                    borderWidth: 1,
                    borderColor: colors.border,
                    gap: 8,
                    shadowColor: '#000',
                    shadowOpacity: 0.04,
                    shadowRadius: 8,
                    shadowOffset: { width: 0, height: 2 },
                    elevation: 2,
                  }}>
                    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: cfg.bg, alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ fontSize: 20 }}>{cfg.icon}</Text>
                    </View>
                    <Text style={{ fontSize: 28, fontWeight: '900', color: cfg.accent }}>{k.v}</Text>
                    <Text style={[typography.caption, { fontSize: 12 }]}>{k.l}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* RAG/System status */}
        {data && data.ragStatus.length > 0 && (
          <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
            <Text style={[typography.sectionHead, { fontSize: 16, marginBottom: 12 }]}>Estado del sistema</Text>
            <View style={{
              backgroundColor: colors.bgCard,
              borderRadius: 14,
              padding: 16,
              borderWidth: 1,
              borderColor: colors.border,
              shadowColor: '#000',
              shadowOpacity: 0.04,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 2 },
              elevation: 2,
            }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#10B981' }} />
                <Text style={[typography.bodyBold, { fontSize: 14 }]}>RAG activo · IA operacional</Text>
              </View>
              {data.ragStatus.map(r => (
                <View key={r.grade} style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingVertical: 8,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#10B981' }} />
                    <Text style={[typography.caption, { flex: 1 }]}>{t('admin.grade')} {r.grade} · {r.subjects} {t('admin.subjects')}</Text>
                  </View>
                  <View style={{ backgroundColor: colors.accentBg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <Text style={[typography.captionBold, { color: colors.accent, fontSize: 11 }]}>{r.chunks} {t('admin.fragments')}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* By agent usage */}
        {data && data.byAgent.length > 0 && (
          <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
            <Text style={[typography.sectionHead, { fontSize: 16, marginBottom: 12 }]}>{t('admin.usageByAgent')}</Text>
            <View style={{
              backgroundColor: colors.bgCard,
              borderRadius: 14,
              padding: 16,
              borderWidth: 1,
              borderColor: colors.border,
              gap: 8,
              shadowColor: '#000',
              shadowOpacity: 0.04,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 2 },
              elevation: 2,
            }}>
              {data.byAgent.map((r, i) => {
                const dotColors = ['#0B9E8A', '#7C3AED', '#F59E0B', '#3B82F6', '#EC4899'];
                return (
                  <View key={r.agent} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dotColors[i % dotColors.length] }} />
                      <Text style={typography.caption}>{r.agent}</Text>
                    </View>
                    <Text style={[typography.captionBold, { color: dotColors[i % dotColors.length], fontSize: 14, fontWeight: '800' }]}>{r.count}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        )}

        {/* Quick actions */}
        <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
          <Text style={[typography.sectionHead, { fontSize: 16, marginBottom: 12 }]}>{t('admin.actions')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {ACTIONS.map((a, i) => {
              const cfg = ACTION_CONFIGS[i];
              return (
                <TouchableOpacity key={a.label} onPress={() => router.push(a.route as never)} style={{
                  width: '47%',
                  backgroundColor: colors.bgCard,
                  borderRadius: 14,
                  padding: 16,
                  borderWidth: 1,
                  borderColor: colors.border,
                  gap: 10,
                  shadowColor: '#000',
                  shadowOpacity: 0.04,
                  shadowRadius: 6,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: 2,
                }}>
                  <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: cfg.bg, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 20 }}>{cfg.icon}</Text>
                  </View>
                  <Text style={[typography.bodyBold, { fontSize: 14 }]}>{a.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Logout — compact, centered */}
        <View style={{ paddingHorizontal: 16, marginTop: 20, marginBottom: 24, alignItems: 'center' }}>
          <TouchableOpacity
            onPress={logout}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              paddingVertical: 12,
              paddingHorizontal: 28,
              borderRadius: 999,
              borderWidth: 1.5,
              backgroundColor: '#FEF2F2',
              borderColor: colors.danger,
            }}
          >
            <Text style={{ fontSize: 20 }}>🚪</Text>
            <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
