import React from 'react';
import { FlatList, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';

const HISTORY = [
  { t: 'Completaste "Ensayo Revolución"', time: 'Hoy 10:32', icon: 'checkmark-circle' as const },
  { t: 'Examen Biología · 85/100', time: 'Ayer 16:00', icon: 'trophy' as const },
  { t: 'Plan de estudio creado', time: 'Ayer 09:14', icon: 'calendar' as const },
  { t: 'Resumen de Historia U2', time: 'Hace 2 días', icon: 'document-text' as const },
  { t: 'Fichas guardadas · Célula', time: 'Hace 3 días', icon: 'bookmark' as const },
];

export default function Historial() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Historial completo" showBack />
      <FlatList
        data={HISTORY}
        keyExtractor={(_, i) => String(i)}
        contentContainerStyle={{ padding: 16 }}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => (
          <View style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: colors.bgCard, borderRadius: 12, borderWidth: 1, borderColor: colors.border }}>
            <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={item.icon} size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={typography.bodyBold}>{item.t}</Text>
              <Text style={[typography.caption, { marginTop: 2 }]}>{item.time}</Text>
            </View>
          </View>
        )}
      />
    </View>
  );
}
