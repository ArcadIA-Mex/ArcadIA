import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { SectionHeader, StatusDot } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

interface Student {
  id: string;
  name: string;
  status: 'active' | 'inactive' | 'disconnected';
  statusLabel: string;
}

const STUDENTS: Student[] = [
  { id: '1', name: 'Aguirre, Sofía', status: 'active', statusLabel: 'Activa' },
  { id: '2', name: 'Bermúdez, Luis', status: 'active', statusLabel: 'Activo' },
  { id: '3', name: 'Castro, Mariana', status: 'inactive', statusLabel: 'Inactiva (5 min)' },
  { id: '4', name: 'Domínguez, Pablo', status: 'active', statusLabel: 'Activo' },
  { id: '5', name: 'Estrada, Paula', status: 'disconnected', statusLabel: 'Desconectada' },
  { id: '6', name: 'Figueroa, Diego', status: 'active', statusLabel: 'Activo' },
  { id: '7', name: 'García, Isabella', status: 'active', statusLabel: 'Activa' },
  { id: '8', name: 'Hernández, Carlos', status: 'inactive', statusLabel: 'Inactivo (3 min)' },
];

export default function Sesion() {
  const params = useLocalSearchParams<{ id: string }>();
  const [now, setNow] = useState<string>(new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }));

  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })), 30000);
    return () => clearInterval(t);
  }, []);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Sesión en vivo · 2° B" showBack subtitle={`${STUDENTS.length} estudiantes · ${now}`} rightLabel="Exportar" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
          {[
            { l: 'Interacciones 7d', v: '75', d: '+12%' },
            { l: 'Engagement', v: '76%', d: '' },
            { l: 'Necesitan ayuda', v: '4', d: '' },
            { l: 'Tiempo sesión', v: '35 min', d: '' },
          ].map((k) => (
            <View key={k.l} style={{ width: '47.5%', backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
              <Text style={typography.caption}>{k.l}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 4 }}>
                <Text style={[typography.bodyBold, { fontSize: 22 }]}>{k.v}</Text>
                {k.d ? <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{k.d}</Text> : null}
              </View>
            </View>
          ))}
        </View>

        <SectionHeader title="Estudiantes en línea" />
        <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
          {STUDENTS.map((s, i) => (
            <View
              key={s.id}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingVertical: 14,
                paddingHorizontal: 14,
                borderBottomWidth: i < STUDENTS.length - 1 ? 1 : 0,
                borderBottomColor: colors.border,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <StatusDot status={s.status} />
                <Text style={typography.bodyWhite}>{s.name}</Text>
              </View>
              <Text style={{ color: s.status === 'active' ? colors.accent : s.status === 'inactive' ? colors.warning : colors.textMuted, fontSize: 12, fontWeight: '700' }}>
                {s.statusLabel}
              </Text>
            </View>
          ))}
        </View>

        <View style={{ height: 18 }} />
        <SectionHeader title="Actividad en tiempo real" />
        <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 6 }}>
          {[
            '[12:05] Isabella → prompt a Resume',
            '[12:04] Carlos → completó quiz U2',
            '[12:02] Ana → descargó ficha',
            '[11:58] Pablo → plan de estudio creado',
            '[11:55] Sofía → abrió recurso U1 p.42',
          ].map((a) => (
            <Text key={a} style={{ color: colors.textSecondary, fontSize: 12, fontFamily: 'monospace' }}>{a}</Text>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
