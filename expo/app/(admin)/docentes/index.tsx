import { Plus, Trash2, UserCheck, UserX } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, Text, TextInput,
  TouchableOpacity, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TopBar } from '@/components/TopBar';
import { ErrorCard } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';
import { admin, type AdminUser } from '@/lib/api';

export default function AdminDocentes() {
  const [teachers, setTeachers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const users = await admin.users('docente');
      setTeachers(users);
    } catch {
      setError('No se pudieron cargar los docentes.');
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const handleCreate = async () => {
    if (!nombre.trim() || !apellido.trim() || !email.trim() || !password.trim()) {
      setError('Completa todos los campos.');
      return;
    }
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await admin.createUser({ nombre: nombre.trim(), apellido: apellido.trim(), email: email.trim().toLowerCase(), password, role: 'docente' });
      setNombre(''); setApellido(''); setEmail(''); setPassword('');
      setShowForm(false);
      await load();
    } catch (e: any) {
      setError(e.message ?? 'Error al crear docente.');
    }
    setSaving(false);
  };

  const handleToggle = (t: AdminUser) => {
    const action = t.is_active ? 'desactivar' : 'activar';
    Alert.alert(
      `${t.is_active ? 'Desactivar' : 'Activar'} docente`,
      `¿Deseas ${action} a Prof. ${t.apellido}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: t.is_active ? 'Desactivar' : 'Activar',
          style: t.is_active ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await admin.updateUser(t.id, { is_active: !t.is_active });
              await load();
            } catch { setError('No se pudo actualizar el docente.'); }
          },
        },
      ],
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Docentes" subtitle="Gestiona los docentes de tu escuela" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>

        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        {/* Add teacher button */}
        <TouchableOpacity
          onPress={() => { setShowForm((s) => !s); setError(''); }}
          style={{
            flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
            backgroundColor: showForm ? colors.bgCard : colors.accent,
            borderRadius: 14, height: 50, marginBottom: 16,
            borderWidth: showForm ? 1.5 : 0, borderColor: colors.border,
          }}>
          <Plus size={18} color={showForm ? colors.textMuted : '#fff'} strokeWidth={2.5} />
          <Text style={{ color: showForm ? colors.textMuted : '#fff', fontWeight: '800', fontSize: 14 }}>
            {showForm ? 'Cancelar' : 'Agregar docente'}
          </Text>
        </TouchableOpacity>

        {/* Create form */}
        {showForm && (
          <View style={{
            backgroundColor: colors.bgCard, borderRadius: 16, padding: 16,
            borderWidth: 1, borderColor: colors.border, marginBottom: 20,
          }}>
            <Text style={[typography.bodyBold, { marginBottom: 14, fontSize: 15 }]}>Nuevo docente</Text>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.captionBold, { marginBottom: 6 }]}>Nombre</Text>
                <TextInput
                  value={nombre} onChangeText={setNombre}
                  placeholder="Ej: Laura" placeholderTextColor={colors.textMuted}
                  style={input} autoCapitalize="words"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.captionBold, { marginBottom: 6 }]}>Apellido</Text>
                <TextInput
                  value={apellido} onChangeText={setApellido}
                  placeholder="Ej: García" placeholderTextColor={colors.textMuted}
                  style={input} autoCapitalize="words"
                />
              </View>
            </View>

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Correo electrónico</Text>
            <TextInput
              value={email} onChangeText={setEmail}
              placeholder="docente@escuela.edu" placeholderTextColor={colors.textMuted}
              style={[input, { marginBottom: 12 }]}
              keyboardType="email-address" autoCapitalize="none"
            />

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Contraseña temporal</Text>
            <TextInput
              value={password} onChangeText={setPassword}
              placeholder="Mín. 8 caracteres" placeholderTextColor={colors.textMuted}
              style={[input, { marginBottom: 16 }]}
              secureTextEntry
            />

            <TouchableOpacity onPress={handleCreate} disabled={saving}
              style={{
                backgroundColor: saving ? colors.border : colors.accent,
                borderRadius: 12, height: 46,
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              }}>
              <Plus size={18} color="#fff" strokeWidth={2.5} />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>
                {saving ? 'Creando...' : 'Crear docente'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Teacher list */}
        <Text style={[typography.bodyBold, { fontSize: 15, marginBottom: 12 }]}>
          Docentes registrados {teachers.length > 0 ? `(${teachers.length})` : ''}
        </Text>

        {loading ? (
          <ActivityIndicator color={colors.accent} />
        ) : teachers.length === 0 ? (
          <View style={{ padding: 24, backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, alignItems: 'center' }}>
            <Text style={typography.caption}>No hay docentes registrados aún.</Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {teachers.map((t) => (
              <View key={t.id} style={{
                backgroundColor: colors.bgCard, borderRadius: 14, padding: 14,
                borderWidth: 1, borderColor: t.is_active ? colors.border : '#FCA5A5',
                flexDirection: 'row', alignItems: 'center', gap: 12,
                opacity: t.is_active ? 1 : 0.6,
              }}>
                {/* Avatar */}
                <View style={{
                  width: 44, height: 44, borderRadius: 22,
                  backgroundColor: t.is_active ? colors.accentBg : '#FEE2E2',
                  borderWidth: 1.5, borderColor: t.is_active ? colors.accent : '#EF4444',
                  alignItems: 'center', justifyContent: 'center',
                }}>
                  <Text style={{ color: t.is_active ? colors.accent : '#EF4444', fontWeight: '800', fontSize: 14 }}>
                    {(t.nombre[0] ?? '') + (t.apellido[0] ?? '')}
                  </Text>
                </View>

                {/* Info */}
                <View style={{ flex: 1 }}>
                  <Text style={[typography.bodyBold, { fontSize: 13 }]}>
                    Prof. {t.apellido}, {t.nombre}
                  </Text>
                  <Text style={[typography.caption, { fontSize: 11, marginTop: 2 }]}>{t.email}</Text>
                  {!t.is_active && (
                    <Text style={{ fontSize: 10, color: '#EF4444', fontWeight: '700', marginTop: 2 }}>Inactivo</Text>
                  )}
                </View>

                {/* Toggle */}
                <TouchableOpacity onPress={() => handleToggle(t)}
                  style={{
                    padding: 8, borderRadius: 8,
                    backgroundColor: t.is_active ? '#FEE2E2' : '#D1FAE5',
                  }}>
                  {t.is_active
                    ? <UserX size={16} color="#EF4444" strokeWidth={2} />
                    : <UserCheck size={16} color="#10B981" strokeWidth={2} />}
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
