import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, ErrorCard, LoadingCard, PrimaryButton, SecondaryButton, SectionHeader } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

const PRESETS = ['Resumir bloque', 'Ideas clave', 'Antes del examen'];
const SUBJECTS = ['Biología', 'Historia', 'Matemáticas', 'Español', 'Química'];
const UNITS = ['Unidad 1', 'Unidad 2', 'Unidad 3'];

const RESULT_BULLETS: Record<string, string[]> = {
  'Resumir bloque': [
    'Los seres vivos comparten estructura celular y funciones básicas.',
    'La célula es la unidad fundamental de la vida y la herencia.',
    'La fotosíntesis convierte energía luminosa en química.',
    'La respiración celular libera energía útil para el organismo.',
    'La biodiversidad sostiene los ecosistemas del planeta.',
  ],
  'Ideas clave': [
    'Célula procariota vs. eucariota: núcleo definido.',
    'ADN almacena información hereditaria en forma de genes.',
    'Mitosis mantiene el número cromosómico.',
    'Meiosis produce variabilidad genética.',
    'Ecosistema: comunidad más su medio físico.',
  ],
  'Antes del examen': [
    'Repasa definición y partes de la célula.',
    'Compara respiración y fotosíntesis en tabla.',
    'Memoriza las 3 leyes de Mendel con ejemplos.',
    'Distingue adaptación y evolución.',
    'Practica 10 preguntas tipo opción múltiple.',
  ],
};

export default function ResumIA() {
  const [preset, setPreset] = useState<string | null>(null);
  const [subject, setSubject] = useState<string>('Biología');
  const [unit, setUnit] = useState<string>('Unidad 2');
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<string[] | null>(null);
  const [error, setError] = useState<string>('');

  const run = () => {
    if (!preset) return;
    setError('');
    setLoading(true);
    setResult(null);
    setTimeout(() => {
      setLoading(false);
      setResult(RESULT_BULLETS[preset] ?? RESULT_BULLETS['Resumir bloque']);
    }, 900);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="ArcadIA" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View
          style={{
            backgroundColor: colors.bgCard,
            borderRadius: 12,
            padding: 12,
            borderWidth: 1,
            borderColor: colors.border,
            marginBottom: 16,
            gap: 6,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
            <Text style={typography.citation}>Alineado a SEP · Sin subir archivos</Text>
          </View>
          <Text style={typography.caption}>La IA no entrega tareas; te guía paso a paso.</Text>
        </View>

        <Text style={typography.agentName}>Resume — Resúmenes claros con citas</Text>
        <Text style={[typography.body, { marginTop: 6, marginBottom: 16 }]}>
          Obtén 3–5 viñetas (≤12 palabras) alineadas a SEP/UNAM.
        </Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
          {PRESETS.map((p) => (
            <Chip key={p} label={p} active={preset === p} onPress={() => setPreset(p)} />
          ))}
        </ScrollView>

        <Text style={[typography.caption, { marginTop: 14, fontStyle: 'italic' }]}>
          Siempre con citas {'{fuente, bloque, unidad, página}'}.
        </Text>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
          {SUBJECTS.map((s) => <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />)}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {UNITS.map((u) => <Chip key={u} label={u} active={unit === u} onPress={() => setUnit(u)} />)}
        </View>

        <View style={{ height: 20 }} />
        <PrimaryButton label="Generar resumen" disabled={!preset} onPress={run} icon="sparkles" />

        <View style={{ height: 20 }} />
        {loading ? <LoadingCard /> : null}
        {error ? <ErrorCard message={error} onRetry={run} /> : null}

        {result ? (
          <View
            style={{
              backgroundColor: colors.bgCardElevated,
              borderRadius: 14,
              padding: 18,
              borderWidth: 1,
              borderColor: colors.border,
            }}
          >
            <SectionHeader title="Resumen" />
            {result.map((b, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 12, marginBottom: 10 }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 9 }} />
                <Text style={[typography.bodyWhite, { flex: 1 }]}>{b}</Text>
              </View>
            ))}
            <View style={{ height: 8 }} />
            <CitationBadge bloque={1} unidad={2} pagina={42} />
            <Text style={[typography.caption, { marginTop: 6 }]}>Solo recursos aprobados SEP/UNAM.</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <SecondaryButton label="Guardar" icon="bookmark-outline" style={{ flex: 1, height: 44 }} />
              <SecondaryButton label="Compartir" icon="share-outline" style={{ flex: 1, height: 44 }} />
            </View>
            <View style={{ height: 8 }} />
            <PrimaryButton label="Añadir al plan" icon="calendar-outline" style={{ height: 44 }} />
          </View>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
