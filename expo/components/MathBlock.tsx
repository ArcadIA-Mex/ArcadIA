import React from 'react';
import { ScrollView, Text, View } from 'react-native';

// Native fallback — styled card with monospace text
export function MathBlock({ latex, accent = '#0B9E8A' }: { latex: string; accent?: string }) {
  return (
    <View style={{
      backgroundColor: '#0F172A',
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 16,
      marginVertical: 6,
      borderLeftWidth: 3,
      borderLeftColor: accent,
    }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: accent }} />
        <Text style={{ fontSize: 10, fontWeight: '700', color: accent, letterSpacing: 1.2 }}>
          FÓRMULA
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <Text style={{ fontFamily: 'monospace', fontSize: 15, color: '#F8FAFC', lineHeight: 24 }}>
          {latex}
        </Text>
      </ScrollView>
    </View>
  );
}

export function MathInline({ latex }: { latex: string }) {
  return (
    <Text style={{ fontFamily: 'monospace', fontSize: 13, color: '#1E40AF' }}>
      {latex}
    </Text>
  );
}
