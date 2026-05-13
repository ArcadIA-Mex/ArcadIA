import { BarChart2, BookOpen, GraduationCap, Key, LogOut, RefreshCw } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useLang } from '@/providers/LanguageProvider';
import { admin, type AdminAnalytics } from '@/lib/api';

const ACTIONS = [
  { label: 'Docentes', sub: 'Gestionar cuentas', Icon: GraduationCap, route: '/(admin)/docentes' },
  { label: 'Códigos de acceso', sub: 'Invitar usuarios', Icon: Key, route: '/(admin)/escuelas' },
  { label: 'Analítica', sub: 'Ver estadísticas', Icon: BarChart2, route: '/(admin)/analitica' },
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

  const kpis = data ? [
    { label: 'Estudiantes', value: data.totals.total_students },
    { label: 'Docentes', value: data.totals.total_teachers },
    { label: 'Prompts (30d)', value: data.totals.total_prompts },
    { label: 'Activos', value: data.totals.active_users },
  ] : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={colors.accent} />}
      >
        {/* Header */}
        <View style={{
          paddingHorizontal: 20, paddingTop: 16, paddingBottom: 16,
          borderBottomWidth: 1, borderBottomColor: colors.border,
        }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[typography.caption, { marginBottom: 2 }]}>Panel de administración</Text>
              <Text style={[typography.screenTitle, { fontSize: 20 }]}>{user?.schoolName ?? 'Institución'}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <LangToggle />
              <View style={{
                width: 38, height: 38, borderRadius: 19,
                backgroundColor: colors.accentBg,
                alignItems: 'center', justifyContent: 'center',
                borderWidth: 1.5, borderColor: colors.accent,
              }}>
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 13 }}>
                  {(user?.nombre?.[0] ?? '') + (user?.apellido?.[0] ?? '')}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Primary CTA — Assign classes */}
        <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
          <TouchableOpacity
            onPress={() => router.push('/(admin)/clases' as never)}
            style={{
              backgroundColor: colors.accent,
              borderRadius: 12, height: 52,
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
            }}>
            <BookOpen size={18} color="#fff" strokeWidth={2} />
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Asignar clases a docentes</Text>
          </TouchableOpacity>
        </View>

        {/* KPI row */}
        <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
          <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 11 }]}>
            Métricas · últimos 30 días
          </Text>
          {loading ? (
            <ActivityIndicator color={colors.accent} style={{ marginVertical: 20 }} />
          ) : kpis ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {kpis.map((k) => (
                <View key={k.label} style={{
                  width: '47%',
                  backgroundColor: colors.bgCardElevated,
                  borderRadius: 12, padding: 14,
                  borderWidth: 1, borderColor: colors.border,
                }}>
                  <Text style={{ fontSize: 28, fontWeight: '900', color: colors.textPrimary, lineHeight: 32 }}>{k.value}</Text>
                  <Text style={[typography.caption, { marginTop: 4 }]}>{k.label}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>

        {/* Agent usage */}
        {data && data.byAgent.length > 0 && (
          <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
            <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 11 }]}>
              Uso por agente IA
            </Text>
            <View style={{
              backgroundColor: colors.bgCardElevated,
              borderRadius: 12, borderWidth: 1, borderColor: colors.border,
              overflow: 'hidden',
            }}>
              {(() => {
                const max = Math.max(...data.byAgent.map((a) => a.count));
                return data.byAgent.map((a, i) => (
                  <View key={a.agent} style={{
                    padding: 12,
                    borderBottomWidth: i < data.byAgent.length - 1 ? 1 : 0,
                    borderBottomColor: colors.border,
                  }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={[typography.captionBold, { fontSize: 12 }]}>{a.agent}</Text>
                      <Text style={[typography.captionBold, { fontSize: 12, color: colors.textSecondary }]}>{a.count}</Text>
                    </View>
                    <View style={{ height: 4, backgroundColor: colors.border, borderRadius: 2 }}>
                      <View style={{ width: `${max > 0 ? (a.count / max) * 100 : 0}%`, height: '100%', backgroundColor: colors.accent, borderRadius: 2 }} />
                    </View>
                  </View>
                ));
              })()}
            </View>
          </View>
        )}

        {/* Quick actions */}
        <View style={{ paddingHorizontal: 20, marginTop: 24 }}>
          <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 0.5, textTransform: 'uppercase', fontSize: 11 }]}>
            Acciones
          </Text>
          <View style={{ gap: 8 }}>
            {ACTIONS.map((a) => (
              <TouchableOpacity key={a.label} onPress={() => router.push(a.route as never)}
                style={{
                  flexDirection: 'row', alignItems: 'center', gap: 14,
                  backgroundColor: colors.bgCardElevated,
                  borderRadius: 12, padding: 14,
                  borderWidth: 1, borderColor: colors.border,
                }}>
                <View style={{
                  width: 38, height: 38, borderRadius: 10,
                  backgroundColor: colors.accentBg,
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <a.Icon size={18} color={colors.accent} strokeWidth={2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyBold, { fontSize: 14 }]}>{a.label}</Text>
                  <Text style={[typography.caption, { marginTop: 1 }]}>{a.sub}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Logout */}
        <View style={{ paddingHorizontal: 20, marginTop: 20 }}>
          <TouchableOpacity
            onPress={logout}
            style={{
              flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              height: 48, borderRadius: 12,
              borderWidth: 1, borderColor: colors.border,
              backgroundColor: colors.bgCardElevated,
            }}>
            <LogOut size={16} color={colors.textMuted} strokeWidth={2} />
            <Text style={{ color: colors.textMuted, fontWeight: '600', fontSize: 14 }}>Cerrar sesión</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
