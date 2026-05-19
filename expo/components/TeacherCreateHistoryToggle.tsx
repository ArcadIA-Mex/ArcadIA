import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { colors } from '@/constants/theme';

export type TeacherWorkMode = 'create' | 'history';

type Props = {
  mode: TeacherWorkMode;
  onChange: (mode: TeacherWorkMode) => void;
  createLabel?: string;
  historyLabel?: string;
};

export function TeacherCreateHistoryToggle({
  mode,
  onChange,
  createLabel = 'Crear',
  historyLabel = 'Historial',
}: Props) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {([
        { id: 'create' as const, label: createLabel },
        { id: 'history' as const, label: historyLabel },
      ]).map(({ id, label }) => {
        const active = mode === id;
        return (
          <TouchableOpacity
            key={id}
            onPress={() => onChange(id)}
            style={{
              flex: 1,
              paddingVertical: 10,
              borderRadius: 10,
              alignItems: 'center',
              backgroundColor: active ? colors.accent : colors.bgCardElevated,
              borderWidth: 1,
              borderColor: active ? colors.accent : colors.border,
            }}
          >
            <Text style={{ fontWeight: '700', fontSize: 13, color: active ? '#000' : colors.textSecondary }}>
              {label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
