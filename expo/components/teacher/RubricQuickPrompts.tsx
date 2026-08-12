import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { colors, radius, typography } from '@/constants/theme';
import { RUBRIC_QUICK_PROMPTS } from '@/constants/rubricTemplates';

/**
 * Tap-to-fill rubric templates shown above the rubric textarea in every
 * "Calificar con IA" screen. Each chip is a full, ready-to-use rubric — it
 * replaces the box rather than appending, since these are whole paragraphs,
 * not short fragments meant to be combined like the question-generation chips.
 */
export function RubricQuickPrompts({ onPick }: { onPick: (text: string) => void }) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={[typography.caption, { marginBottom: 6, fontSize: 11 }]}>
        Plantillas rápidas — toca una para empezar, luego edítala:
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {RUBRIC_QUICK_PROMPTS.map((tpl) => (
            <TouchableOpacity
              key={tpl.label}
              onPress={() => onPick(tpl.text)}
              style={{
                paddingHorizontal: 10, paddingVertical: 5,
                borderRadius: radius.full, borderWidth: 1,
                borderColor: colors.accent, backgroundColor: colors.bg,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: colors.accent }}>{tpl.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
