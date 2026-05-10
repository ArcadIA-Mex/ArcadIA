import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useLang } from '@/providers/LanguageProvider';
import { colors } from '@/constants/theme';

export function LangToggle({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const { lang, toggle } = useLang();
  const pad = size === 'md' ? { px: 14, py: 7, fs: 13 } : { px: 9, py: 4, fs: 10 };
  return (
    <TouchableOpacity onPress={toggle} style={{ flexDirection: 'row', borderRadius: 999, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
      {(['es', 'en'] as const).map((l) => (
        <View key={l} style={{ paddingHorizontal: pad.px, paddingVertical: pad.py, backgroundColor: lang === l ? colors.accent : 'transparent' }}>
          <Text style={{ fontSize: pad.fs, fontWeight: '800', color: lang === l ? '#000' : colors.textMuted, textTransform: 'uppercase' }}>{l}</Text>
        </View>
      ))}
    </TouchableOpacity>
  );
}
