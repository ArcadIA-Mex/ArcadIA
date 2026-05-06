import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, LoadingCard, PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const PRESETS = [
  'Aprendizajes esperados',
  'Causas y consecuencias',
  'Relaciones entre conceptos',
  'Ideas principales vs secundarias',
];

export default function Analiza() {
  const [preset, setPreset] = useState<string>(PRESETS[0]);
  const [loading, setLoading] = useState<boolean>(false);
  const [done, setDone] = useState<boolean>(false);

  const run = () => {
    setLoading(true);
    setDone(false);
    setTimeout(() => {
      setLoading(false);
      setDone(true);
    }, 800);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Analiza" showBack subtitle="Alineado a SEP · Sin subir archivos" onBack={() => router.replace('/(student)/agentes')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.agentName}>Aprendizajes esperados, causas y relaciones</Text>
        <Text style={[typography.body, { marginTop: 6, marginBottom: 16 }]}>
          Identifica aprendizajes esperados, causas, efectos y relaciones entre conceptos.
        </Text>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
          {PRESETS.map((t) => (
            <Chip key={t} label={t} active={preset === t} onPress={() => setPreset(t)} />
          ))}
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          <Chip label="Materia: Biología" />
          <Chip label="Unidad 2" />
        </View>

        <PrimaryButton label="Analizar recurso" icon="search-outline" onPress={run} />

        <View style={{ height: 20 }} />
        {loading ? <LoadingCard /> : null}

        {done ? (
          <>
            <View
              style={{
                backgroundColor: colors.bgCardCream,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 12,
              }}
            >
              <Image
                source={{ uri: 'https://images.unsplash.com/photo-1530026405186-ed1f139313f8?w=600' }}
                style={{ height: 130, borderRadius: 10, marginBottom: 12 }}
                contentFit="cover"
              />
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 8 }]}>Aprendizajes esperados</Text>
              {[
                'Identifica las características de los seres vivos.',
                'Describe los procesos de nutrición, relación y reproducción.',
                'Explica la importancia de la biodiversidad.',
              ].map((t, i) => (
                <View key={`ae-${i}`} style={{ flexDirection: 'row', gap: 10, marginBottom: 6 }}>
                  <Text style={{ color: colors.accent, fontSize: 15 }}>•</Text>
                  <Text style={[typography.bodyWhite, { flex: 1, fontSize: 14 }]}>{t}</Text>
                </View>
              ))}
            </View>

            <View
              style={{
                backgroundColor: colors.bgCardWarm,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 12,
              }}
            >
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 10 }]}>Mapa de relaciones</Text>
              {[
                { t: 'Célula', level: 0 },
                { t: 'Nutrición', level: 1 },
                { t: 'Fotosíntesis', level: 2 },
                { t: 'Respiración', level: 2 },
                { t: 'Reproducción', level: 1 },
              ].map((n, i) => (
                <View key={`rel-${i}`} style={{ flexDirection: 'row', marginBottom: 6, paddingLeft: n.level * 18 }}>
                  <Text style={{ color: colors.accent, marginRight: 8 }}>
                    {n.level === 0 ? '◆' : n.level === 1 ? '▸' : '·'}
                  </Text>
                  <Text style={[typography.bodyWhite, { fontSize: 14 }]}>{n.t}</Text>
                </View>
              ))}
            </View>

            <View
              style={{
                backgroundColor: colors.bgCardWarm,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginBottom: 16,
              }}
            >
              <Text style={[typography.bodyBold, { fontSize: 16, marginBottom: 8 }]}>Conceptos clave</Text>
              <Text style={[typography.bodyWhite, { fontSize: 14 }]}>
                Célula (p. 12) · Organismo (p. 15) · Ecosistema (p. 20) · Adaptación (p. 25) · Evolución (p. 30)
              </Text>
            </View>

            <CitationBadge bloque={1} unidad={2} pagina={42} />
            <Text style={[typography.caption, { marginTop: 6, marginBottom: 16 }]}>
              Solo contenidos aprobados por SEP/CONALITEG.
            </Text>

            <PrimaryButton label="Guardar análisis" icon="bookmark-outline" />
            <View style={{ height: 8 }} />
            <SecondaryButton label="Añadir al plan de estudio" icon="calendar-outline" />
          </>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
