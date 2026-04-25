import { useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

export default function Recurso() {
  const params = useLocalSearchParams<{ id: string }>();
  const [tab, setTab] = useState<'recurso' | 'ia'>('recurso');

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Biología · U2" showBack rightIcon="ellipsis-horizontal" />
      <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
        <View style={{ alignSelf: 'flex-start' }}>
          <Chip label="Secundaria · 2°" icon="school-outline" />
        </View>
      </View>

      <View style={{ flexDirection: 'row', marginTop: 14, paddingHorizontal: 16 }}>
        {(['recurso', 'ia'] as const).map((t) => {
          const active = tab === t;
          return (
            <TouchableOpacity
              key={t}
              onPress={() => setTab(t)}
              style={{ flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: active ? colors.accent : 'transparent' }}
            >
              <Text style={{ color: active ? colors.textPrimary : colors.textMuted, fontWeight: active ? '800' : '500' }}>
                {t === 'recurso' ? 'Recurso' : 'Agente IA'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {tab === 'recurso' ? (
          <>
            <Image
              source={{ uri: 'https://images.unsplash.com/photo-1576086213369-97a306d36557?w=900' }}
              style={{ width: '100%', height: 200, borderRadius: 14, marginBottom: 14 }}
              contentFit="cover"
            />
            <Text style={[typography.agentName, { marginBottom: 10 }]}>La célula: estructura y función</Text>

            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
              <Chip label="Bloque 1" />
              <Chip label="Unidad 2" />
              <Chip label="Página 42" />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
              <Ionicons name="time-outline" size={14} color={colors.textMuted} />
              <Text style={typography.caption}>Lectura estimada: 12 min</Text>
            </View>

            <Text style={[typography.bodyWhite, { lineHeight: 22, marginBottom: 16 }]}>
              La célula es la unidad estructural, funcional y de origen de todos los seres vivos. Se clasifica en procariota y
              eucariota según la presencia de un núcleo definido. Cada célula mantiene funciones de nutrición, relación y reproducción
              a través de sus distintas organelas y de la información contenida en el ADN.
            </Text>

            <Text style={[typography.sectionHead]}>Conceptos clave</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
              {['Membrana', 'Citoplasma', 'Núcleo', 'Ribosoma', 'Mitocondria'].map((c) => <Chip key={c} label={c} />)}
            </View>

            <Text style={[typography.sectionHead]}>Preguntas de repaso</Text>
            <View style={{ backgroundColor: colors.bgCard, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.border, gap: 10, marginBottom: 20 }}>
              {['¿Cuál es la función de la membrana celular?', '¿Qué tipos de célula existen?', '¿Qué hay dentro del núcleo?'].map((q, i) => (
                <Text key={i} style={[typography.bodyWhite, { fontSize: 14 }]}>{i + 1}. {q}</Text>
              ))}
            </View>

            <PrimaryButton label="Enviar dudas al docente" icon="paper-plane-outline" />
            <View style={{ height: 8 }} />
            <SecondaryButton label="Agregar al plan de estudio" icon="calendar-outline" />
          </>
        ) : (
          <>
            <Text style={[typography.caption, { marginBottom: 10 }]}>
              La IA no entrega tareas; te guía paso a paso. Alineado a SEP · Bloque 1 / Unidad 2
            </Text>

            <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border, marginBottom: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Ionicons name="document-text-outline" size={22} color={colors.accent} />
                <Text style={[typography.bodyBold, { fontSize: 16 }]}>Resume</Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <Chip label="Resume en 5 viñetas" />
                <Chip label="Incluye fechas clave" />
                <Chip label="Cita la página" />
              </View>
              <View style={{ backgroundColor: colors.bgCardElevated, padding: 12, borderRadius: 10, gap: 6, marginBottom: 8 }}>
                {['Célula: unidad de la vida.', 'Membrana regula el paso de sustancias.', 'Núcleo contiene ADN.', 'Mitocondria produce energía.', 'Ribosoma sintetiza proteínas.'].map((b, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
                    <Text style={{ color: colors.accent }}>•</Text>
                    <Text style={[typography.bodyWhite, { fontSize: 13, flex: 1 }]}>{b}</Text>
                  </View>
                ))}
              </View>
              <CitationBadge bloque={1} unidad={2} pagina={42} />
            </View>

            <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Ionicons name="bookmark-outline" size={22} color={colors.accent} />
                <Text style={[typography.bodyBold, { fontSize: 16 }]}>Destaca</Text>
              </View>
              <Text style={[typography.body, { fontSize: 13, marginBottom: 10 }]}>
                Resalta 5 oraciones esenciales para el examen y explica por qué.
              </Text>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <Chip label="Resaltar oraciones" />
                <Chip label="Marcar definiciones" />
                <Chip label="Marcar fechas" />
              </View>
              <CitationBadge bloque={1} unidad={2} pagina={42} />
            </View>
          </>
        )}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
