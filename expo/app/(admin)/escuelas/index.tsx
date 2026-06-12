import React, { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { ErrorCard, PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { admin, type InviteCode, type AdminUser } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

type Tab = 'users' | 'codes';
const SEC_GRADES = [6, 7, 8] as const;
const PREP_GRADES = [10, 11, 12] as const;
const ROLES = ['estudiante', 'docente', 'admin'] as const;

function formatDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: '2-digit' });
}

export default function AdminEscuelas() {
  const { t: lt } = useLang();
  const [tab, setTab] = useState<Tab>('users');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [codes, setCodes] = useState<InviteCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Code generation form
  const [codeRole, setCodeRole] = useState<'estudiante' | 'docente' | 'admin'>('estudiante');
  const [codeGrade, setCodeGrade] = useState<number>(7);
  const [codeGroup, setCodeGroup] = useState('');
  const [codeCount, setCodeCount] = useState(1);
  const [generating, setGenerating] = useState(false);
  const [newCodes, setNewCodes] = useState<string[]>([]);

  const loadUsers = async () => {
    setLoading(true); setError('');
    try { setUsers(await admin.users()); } catch (e: any) { setError(e.message); }
    setLoading(false);
  };

  const loadCodes = async () => {
    setLoading(true); setError('');
    try { setCodes(await admin.inviteCodes()); } catch (e: any) { setError(e.message); }
    setLoading(false);
  };

  useEffect(() => { tab === 'users' ? loadUsers() : loadCodes(); }, [tab]);

  const toggleUser = async (id: string, current: number) => {
    try {
      await admin.updateUser(id, { is_active: current === 0 });
      loadUsers();
    } catch {}
  };

  const generateCodes = async () => {
    setGenerating(true); setNewCodes([]);
    try {
      const res = await admin.createInviteCodes({
        role: codeRole, grade: codeRole === 'estudiante' ? codeGrade : undefined,
        group_name: codeGroup.trim() || undefined, count: codeCount, daysValid: 30,
      });
      setNewCodes(res.codes);
      loadCodes();
    } catch (e: any) { setError(e.message); }
    setGenerating(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Usuarios y Acceso" showBack />

      <View style={{ flexDirection: 'row', gap: 0, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {(['users', 'codes'] as Tab[]).map(t => (
          <TouchableOpacity key={t} onPress={() => setTab(t)} style={{
            flex: 1, padding: 14, alignItems: 'center',
            borderBottomWidth: 2, borderBottomColor: tab === t ? colors.accent : 'transparent',
          }}>
            <Text style={{ color: tab === t ? colors.accent : colors.textMuted, fontWeight: '700', fontSize: 13 }}>
              {t === 'users' ? 'Usuarios' : 'Códigos de acceso'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {error ? <View style={{ padding: 16 }}><ErrorCard message={error} /></View> : null}

      {tab === 'users' ? (
        loading
          ? <ActivityIndicator color={colors.accent} style={{ marginTop: 40 }} />
          : (
            <FlatList
              data={users} keyExtractor={u => u.id}
              contentContainerStyle={{ padding: 16, gap: 8 }}
              renderItem={({ item: u }) => (
                <View style={{ backgroundColor: colors.bgCard, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 14 }]}>{u.nombre} {u.apellido}</Text>
                    <Text style={[typography.caption, { fontSize: 11 }]}>{u.email}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
                      <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.accent + '22' }}>
                        <Text style={{ fontSize: 10, color: colors.accent, fontWeight: '700' }}>{u.role}</Text>
                      </View>
                      {u.grade ? (
                        <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: colors.bgCardElevated }}>
                          <Text style={{ fontSize: 9, color: colors.textMuted }} numberOfLines={2}>
                            {gradeFullSecundariaLine(u.grade, lt)}{u.group_name ? ` · ${u.group_name}` : ''}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <TouchableOpacity onPress={() => toggleUser(u.id, u.is_active)} style={{
                    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8,
                    backgroundColor: u.is_active ? '#10B981' + '22' : colors.danger + '22',
                    borderWidth: 1, borderColor: u.is_active ? '#10B981' : colors.danger,
                  }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: u.is_active ? '#10B981' : colors.danger }}>
                      {u.is_active ? 'Activo' : 'Inactivo'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            />
          )
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {/* Generate codes form */}
          <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 20 }}>
            <Text style={[typography.bodyBold, { marginBottom: 12 }]}>Generar nuevos códigos</Text>

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Rol</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
              {ROLES.map(r => (
                <TouchableOpacity key={r} onPress={() => setCodeRole(r)} style={{
                  flex: 1, padding: 8, borderRadius: 8, alignItems: 'center',
                  backgroundColor: codeRole === r ? colors.accent + '22' : colors.bgCardElevated,
                  borderWidth: 1, borderColor: codeRole === r ? colors.accent : colors.border,
                }}>
                  <Text style={{ color: codeRole === r ? colors.accent : colors.textMuted, fontSize: 11, fontWeight: '700' }}>{r}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {codeRole === 'estudiante' && (
              <>
                <Text style={[typography.captionBold, { marginBottom: 4 }]}>Grado — Secundaria</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                  {SEC_GRADES.map(g => (
                    <TouchableOpacity key={g} onPress={() => setCodeGrade(g)} style={{
                      flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 8, alignItems: 'center',
                      backgroundColor: codeGrade === g ? colors.accent + '22' : colors.bgCardElevated,
                      borderWidth: 1, borderColor: codeGrade === g ? colors.accent : colors.border,
                    }}>
                      <Text style={{ color: codeGrade === g ? colors.accent : colors.textMuted, fontWeight: '700', fontSize: 10, textAlign: 'center' }} numberOfLines={2}>
                        {gradeFullSecundariaLine(g, lt)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={[typography.captionBold, { marginBottom: 4 }]}>Grado — Preparatoria</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
                  {PREP_GRADES.map(g => (
                    <TouchableOpacity key={g} onPress={() => setCodeGrade(g)} style={{
                      flex: 1, paddingVertical: 8, paddingHorizontal: 4, borderRadius: 8, alignItems: 'center',
                      backgroundColor: codeGrade === g ? '#4F46E5' + '22' : colors.bgCardElevated,
                      borderWidth: 1, borderColor: codeGrade === g ? '#4F46E5' : colors.border,
                    }}>
                      <Text style={{ color: codeGrade === g ? '#4F46E5' : colors.textMuted, fontWeight: '700', fontSize: 10, textAlign: 'center' }} numberOfLines={2}>
                        {gradeFullSecundariaLine(g, lt)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={[typography.captionBold, { marginBottom: 6 }]}>Grupo (opcional)</Text>
                <TextInput value={codeGroup} onChangeText={setCodeGroup} placeholder="Ej. A, B, C"
                  placeholderTextColor={colors.textMuted} style={[input, { marginBottom: 12 }]} />
              </>
            )}

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Cantidad de códigos</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              <TouchableOpacity onPress={() => setCodeCount(c => Math.max(1, c - 1))} style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.textPrimary, fontSize: 20 }}>−</Text>
              </TouchableOpacity>
              <Text style={[typography.statMD, { minWidth: 32, textAlign: 'center' }]}>{codeCount}</Text>
              <TouchableOpacity onPress={() => setCodeCount(c => Math.min(50, c + 1))} style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: colors.bgCardElevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.textPrimary, fontSize: 20 }}>+</Text>
              </TouchableOpacity>
            </View>

            <PrimaryButton label={generating ? 'Generando...' : `Generar ${codeCount} código(s)`} onPress={generateCodes} disabled={generating} />

            {newCodes.length > 0 && (
              <View style={{ marginTop: 14, backgroundColor: '#10B981' + '15', borderRadius: 8, padding: 12, borderWidth: 1, borderColor: '#10B981' + '40' }}>
                <Text style={[typography.captionBold, { color: '#10B981', marginBottom: 8 }]}>Códigos generados (válidos 30 días)</Text>
                {newCodes.map(c => (
                  <Text key={c} style={[typography.bodyBold, { fontSize: 16, letterSpacing: 2, marginBottom: 4, color: colors.textPrimary }]}>{c}</Text>
                ))}
              </View>
            )}
          </View>

          {/* Existing codes */}
          <Text style={[typography.bodyBold, { marginBottom: 10 }]}>Códigos existentes</Text>
          {loading
            ? <ActivityIndicator color={colors.accent} />
            : codes.map(c => (
              <View key={c.code} style={{ backgroundColor: colors.bgCard, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View>
                  <Text style={[typography.bodyBold, { fontSize: 15, letterSpacing: 1 }]}>{c.code}</Text>
                  <Text style={[typography.caption, { fontSize: 11 }]}>
                    {c.role}{c.grade ? ` · ${gradeFullSecundariaLine(c.grade, lt)}` : ''}{c.group_name ? ` · ${c.group_name}` : ''} · expira {formatDate(c.expires_at)}
                  </Text>
                </View>
                <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: c.used_by ? colors.border : '#10B981' + '22', borderWidth: 1, borderColor: c.used_by ? colors.border : '#10B981' }}>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: c.used_by ? colors.textMuted : '#10B981' }}>
                    {c.used_by ? 'Usado' : 'Disponible'}
                  </Text>
                </View>
              </View>
            ))}
        </ScrollView>
      )}
    </View>
  );
}
