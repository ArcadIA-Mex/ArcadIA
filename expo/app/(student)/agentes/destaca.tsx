import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

interface Highlight {
  sentence: string;
  explanation: string;
  bloque: number;
  unidad: number;
  pagina: number;
  thumbnail: string;
}

const HIGHLIGHTS: Highlight[] = [
  { sentence: 'La fotosíntesis transforma luz en energía química.', explanation: 'Base de la cadena trófica en ecosistemas terrestres.', bloque: 1, unidad: 2, pagina: 34, thumbnail: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?w=300' },
  { sentence: 'La célula es la unidad estructural de la vida.', explanation: 'Explica organización biológica desde procariotas.', bloque: 1, unidad: 2, pagina: 12, thumbnail: 'https://images.unsplash.com/photo-1576086213369-97a306d36557?w=300' },
  { sentence: 'La evolución ocurre por selección natural.', explanation: 'Concepto clave para entender biodiversidad.', bloque: 2, unidad: 1, pagina: 56, thumbnail: 'https://images.unsplash.com/photo-1564349683136-77e08dba1ef7?w=300' },
  { sentence: 'El agua es esencial para procesos metabólicos.', explanation: 'Solvente universal; sostén de reacciones.', bloque: 2, unidad: 3, pagina: 78, thumbnail: 'https://images.unsplash.com/photo-1505672678657-cc7037095e60?w=300' },
  { sentence: 'El ADN almacena la información hereditaria.', explanation: 'Molécula central en genética y reproducción.', bloque: 3, unidad: 1, pagina: 90, thumbnail: 'https://images.unsplash.com/photo-1532187863486-abf9dbad1b69?w=300' },
];

const TABS = ['Top 5 oraciones', '¿Por qué importa?', 'Definiciones'];

export default function Destaca() {
  const [view, setView] = useState<'input' | 'results'>('input');
  const [tab, setTab] = useState<string>(TABS[0]);

  if (view === 'input') {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        <TopBar title="ArcadIA" showBack />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <Text style={typography.screenTitle}>Destaca</Text>
          <Text style={[typography.body, { marginTop: 6, marginBottom: 16 }]}>
            Resalta 5 oraciones esenciales para el examen y explica por qué (1 frase). Marca definiciones y fechas clave.
          </Text>

          <View
            style={{
              backgroundColor: '#F5EDD8',
              borderRadius: 14,
              padding: 18,
              height: 260,
              marginBottom: 16,
              borderWidth: 1,
              borderColor: '#D8C9A3',
            }}
          >
            <View style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 10, padding: 14, gap: 10, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8 }}>
              <Text style={{ color: '#9CA89C', fontSize: 10, fontWeight: '700', letterSpacing: 1 }}>PDF · BLOQUE 1</Text>
              {[0.9, 0.7, 0.85, 0.6, 0.8].map((w, i) => (
                <View key={i} style={{ height: 8, backgroundColor: i === 1 || i === 3 ? '#FFF3A3' : '#E5E5E5', borderRadius: 4, width: `${w * 100}%` }} />
              ))}
              <View style={{ height: 8, backgroundColor: '#E5E5E5', borderRadius: 4, width: '65%' }} />
              <View style={{ height: 8, backgroundColor: '#E5E5E5', borderRadius: 4, width: '78%' }} />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
            {['Explicar', 'Resumir', 'Analizar', 'Destacar', 'Evaluar', 'Planificar'].map((a) => (
              <Chip key={a} label={a} active={a === 'Destacar'} />
            ))}
          </View>

          <PrimaryButton label="Destacar oraciones clave" icon="bookmark" onPress={() => setView('results')} />
          <Text style={[typography.tagline, { marginTop: 14 }]}>La IA guía tu aprendizaje; tú realizas el trabajo.</Text>
        </ScrollView>
        <DisclaimerBar />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Destaca" showBack subtitle="Alineado a SEP · Sin subir archivos" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>Oraciones, definiciones y fechas clave</Text>
        <Text style={[typography.body, { marginTop: 4, marginBottom: 14 }]}>
          Selecciona 5 oraciones clave y justifica por qué.
        </Text>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {TABS.map((t) => <Chip key={t} label={t} active={tab === t} onPress={() => setTab(t)} />)}
        </View>

        <View style={{ gap: 12 }}>
          {HIGHLIGHTS.map((h, i) => (
            <View
              key={i}
              style={{
                flexDirection: 'row',
                gap: 12,
                backgroundColor: colors.bgCard,
                padding: 14,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={[typography.caption, { marginBottom: 4 }]}>Oración {i + 1}</Text>
                <Text style={typography.bodyBold}>{h.sentence}</Text>
                <Text style={[typography.body, { marginTop: 6, fontSize: 13 }]}>Por qué: {h.explanation}</Text>
                <View
                  style={{
                    marginTop: 10,
                    alignSelf: 'flex-start',
                    backgroundColor: colors.accentBg,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text style={{ color: colors.accent, fontSize: 11, fontWeight: '700' }}>
                    Bloque {h.bloque} · U{h.unidad} · p.{h.pagina}
                  </Text>
                </View>
              </View>
              <Image source={{ uri: h.thumbnail }} style={{ width: 68, height: 68, borderRadius: 10 }} contentFit="cover" />
            </View>
          ))}
        </View>

        <View style={{ marginTop: 18, gap: 10 }}>
          <CitationBadge bloque={1} unidad={2} pagina={34} />
          <Text style={typography.caption}>Citas verificables; recursos SEP/UNAM únicamente.</Text>
        </View>

        <View style={{ height: 16 }} />
        <PrimaryButton label="Guardar destacados" icon="bookmark-outline" />
        <View style={{ height: 8 }} />
        <SecondaryButton label="Exportar como PDF" icon="document-outline" />
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
