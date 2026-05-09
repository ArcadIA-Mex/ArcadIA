import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, PrimaryButton, ProgressBar, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

export default function TareaDetail() {
  const params = useLocalSearchParams<{ id: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Tarea" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>Ensayo: Revolución Mexicana</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
          <Chip label="Historia" />
          <Chip label="2° B" />
          <Chip label="Vence mañana" />
        </View>

        <Text style={[typography.bodyWhite, { fontSize: 14, marginTop: 14, lineHeight: 22 }]}>
          Analiza las causas sociales, políticas y económicas de la Revolución Mexicana en 500 palabras, citando al menos 2
          fuentes SEP.
        </Text>

        <View style={{ height: 18 }} />
        <SectionHeader title="Progreso del grupo" />
        <View style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={typography.bodyBold}>Entregadas</Text>
            <Text style={{ color: colors.accent, fontWeight: '800' }}>18/28</Text>
          </View>
          <ProgressBar pct={(18 / 28) * 100} />
        </View>

        <View style={{ height: 16 }} />
        <PrimaryButton label="Ver entregas" icon="eye-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Enviar recordatorio" icon="notifications-outline" />
      </ScrollView>
    </View>
  );
}
