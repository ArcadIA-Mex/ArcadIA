import React, { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { CitationBadge, DisclaimerBar } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const PRESETS = [
  '¿Qué es la fotosíntesis?',
  '¿Cómo funciona la célula?',
  'Explica la evolución',
  '¿Qué son los ecosistemas?',
  'Resume el tema anterior',
  'Dame un ejemplo',
];

interface Msg {
  role: 'user' | 'agent';
  text: string;
  citation?: { b: number; u: number; p: number };
}

const ANSWERS: Record<string, string> = {
  '¿Qué es la fotosíntesis?': 'La fotosíntesis es el proceso mediante el cual las plantas convierten luz solar, agua y CO₂ en glucosa y oxígeno. Ocurre en los cloroplastos, gracias a la clorofila.',
  '¿Cómo funciona la célula?': 'La célula mantiene su vida mediante membrana, citoplasma y núcleo. Coordina intercambios de materia y energía, y contiene información genética en el ADN.',
  'Explica la evolución': 'La evolución describe el cambio de las especies a lo largo del tiempo. Darwin propuso la selección natural como mecanismo principal.',
  '¿Qué son los ecosistemas?': 'Un ecosistema es la comunidad de organismos que interactúan entre sí y con su entorno físico, intercambiando materia y energía.',
  'Resume el tema anterior': 'La célula es la unidad de la vida; se clasifica en procariota y eucariota; cumple funciones de nutrición, relación y reproducción.',
  'Dame un ejemplo': 'Ejemplo: en un bosque templado, los árboles (productores), los venados (consumidores) y los hongos (descomponedores) forman un ecosistema.',
};

export default function Explica() {
  const [messages, setMessages] = useState<Msg[]>([
    { role: 'agent', text: '¡Hola! Elige una pregunta predefinida para comenzar. Todas mis respuestas se basan en recursos SEP verificados.', citation: { b: 1, u: 2, p: 1 } },
  ]);

  const send = (p: string) => {
    const answer = ANSWERS[p] ?? 'Consulta disponible solo en el currículo SEP.';
    setMessages((prev) => [
      ...prev,
      { role: 'user', text: p },
      { role: 'agent', text: answer, citation: { b: 1, u: 2, p: 34 } },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Explica" showBack rightIcon="information-circle-outline" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 24 }}>
        <View
          style={{
            backgroundColor: colors.bgCard,
            borderRadius: 12,
            padding: 14,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 14,
          }}
        >
          <Text style={[typography.captionBold, { marginBottom: 4 }]}>Materia activa</Text>
          <Text style={typography.bodyBold}>Biología · Unidad 2 — La célula</Text>
          <TouchableOpacity style={{ marginTop: 8 }}>
            <Text style={typography.link}>Cambiar recurso</Text>
          </TouchableOpacity>
        </View>

        <View style={{ gap: 10 }}>
          {messages.map((m, i) => (
            <View
              key={i}
              style={{
                alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                backgroundColor: m.role === 'user' ? colors.bgCardElevated : colors.bgCard,
                maxWidth: '85%',
                padding: 12,
                borderRadius: 14,
                borderTopRightRadius: m.role === 'user' ? 4 : 14,
                borderTopLeftRadius: m.role === 'agent' ? 4 : 14,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={[typography.bodyWhite, { fontSize: 14 }]}>{m.text}</Text>
              {m.role === 'agent' && m.citation ? (
                <View style={{ marginTop: 6 }}>
                  <CitationBadge bloque={m.citation.b} unidad={m.citation.u} pagina={m.citation.p} />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>

      <View
        style={{
          padding: 12,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.bg,
          gap: 8,
        }}
      >
        <Text style={[typography.captionBold, { marginBottom: 4 }]}>Preguntas sugeridas</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PRESETS.map((p) => (
            <TouchableOpacity
              key={p}
              onPress={() => send(p)}
              style={{
                backgroundColor: colors.bgCardElevated,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 999,
                paddingHorizontal: 12,
                paddingVertical: 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Ionicons name="sparkles" size={12} color={colors.accent} />
              <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>{p}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <DisclaimerBar />
    </View>
  );
}
