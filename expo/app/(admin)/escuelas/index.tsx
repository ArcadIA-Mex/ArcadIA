import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { Chip, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

export default function Escuelas() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Mi escuela" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View style={{ backgroundColor: colors.bgCard, padding: 18, borderRadius: 14, borderWidth: 1, borderColor: colors.border }}>
          <Text style={typography.agentName}>Colegio San Patricio</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>Ciudad de México · CDMX</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
            <Chip label="1,247 alumnos" />
            <Chip label="6 docentes" />
            <Chip label="Plan Pro" />
          </View>
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Códigos de acceso" />
        <View style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 12 }}>
          <Row label="Código estudiantes" value="ARC-STU-4729" />
          <Row label="Código docentes" value="ARC-DOC-1138" />
        </View>

        <View style={{ height: 22 }} />
        <SectionHeader title="Plan y facturación" />
        <View style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 10 }}>
          <Row label="Plan actual" value="Pro · Anual" />
          <Row label="Renovación" value="15 jun 2026" />
          <Row label="Costo por alumno" value="$45 MXN" />
        </View>
      </ScrollView>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={typography.caption}>{label}</Text>
      <Text style={typography.bodyBold}>{value}</Text>
    </View>
  );
}
