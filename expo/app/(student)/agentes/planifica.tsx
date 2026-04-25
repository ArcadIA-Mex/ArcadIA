import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { TopBar } from '@/components/TopBar';
import { Chip, CitationBadge, DisclaimerBar, LoadingCard, PrimaryButton, SecondaryButton } from '@/components/ui';
import { colors, typography } from '@/constants/theme';

interface Session {
  id: string;
  title: string;
  objetivo: string;
  actividad: string;
  repaso: string;
  check: string;
  done: boolean;
  image: string;
}

const INITIAL: Session[] = [
  { id: 's1', title: 'Sesión 1', objetivo: 'Comprender la estructura celular.', actividad: 'Leer pp. 12–18 y hacer mapa mental.', repaso: 'Explicarlo en voz alta en 3 minutos.', check: 'Nombrar 5 organelos clave.', done: false, image: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=600' },
  { id: 's2', title: 'Sesión 2', objetivo: 'Diferenciar procariota vs. eucariota.', actividad: 'Completar tabla comparativa.', repaso: 'Quiz rápido de 5 preguntas.', check: 'Acertar 4/5 preguntas.', done: false, image: 'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?w=600' },
  { id: 's3', title: 'Sesión 3', objetivo: 'Aplicar conceptos a un caso real.', actividad: 'Ensayo corto sobre respiración celular.', repaso: 'Compartir con compañero.', check: 'Recibir retroalimentación.', done: false, image: 'https://images.unsplash.com/photo-1513258496099-48168024aec0?w=600' },
];

export default function Planifica() {
  const [subject, setSubject] = useState<string>('Biología');
  const [topic, setTopic] = useState<string>('La célula');
  const [numSessions, setNumSessions] = useState<number>(3);
  const [generated, setGenerated] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [sessions, setSessions] = useState<Session[]>(INITIAL);

  const run = () => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setGenerated(true);
      setSessions(INITIAL.slice(0, numSessions));
    }, 900);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Planifica" showBack subtitle="Plan de estudio guiado" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={typography.screenTitle}>Organiza tu estudio</Text>
        <Text style={[typography.body, { marginTop: 4, marginBottom: 16 }]}>
          Objetivos, actividades y repaso en 2–3 sesiones.
        </Text>

        {!generated ? (
          <>
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Materia</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {['Biología', 'Matemáticas', 'Historia', 'Español'].map((s) => (
                <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
              ))}
            </View>

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Tema / Unidad</Text>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
              {['La célula', 'Evolución', 'Ecosistemas', 'Genética'].map((t) => (
                <Chip key={t} label={t} active={topic === t} onPress={() => setTopic(t)} />
              ))}
            </View>

            <Text style={[typography.captionBold, { marginBottom: 6 }]}>¿Cuántas sesiones necesitas?</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {[1, 2, 3].map((n) => (
                <Chip key={n} label={`${n}`} active={numSessions === n} onPress={() => setNumSessions(n)} />
              ))}
            </View>

            <View style={{ height: 12 }} />
            <PrimaryButton label="Crear plan de estudio" icon="calendar-outline" onPress={run} />
          </>
        ) : null}

        {loading ? <View style={{ marginTop: 16 }}><LoadingCard lines={4} /></View> : null}

        {generated && !loading ? (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 4 }}>
              {sessions.map((s) => (
                <View
                  key={s.id}
                  style={{
                    width: 290,
                    backgroundColor: colors.bgCard,
                    borderRadius: 16,
                    padding: 16,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Image source={{ uri: s.image }} style={{ height: 140, borderRadius: 10, marginBottom: 12 }} contentFit="cover" />
                  <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '800', marginBottom: 6 }}>{s.title}</Text>
                  <Text style={typography.captionBold}>Objetivo</Text>
                  <Text style={[typography.bodyWhite, { fontSize: 14, marginBottom: 8 }]}>{s.objetivo}</Text>
                  <Text style={typography.captionBold}>Actividad</Text>
                  <Text style={[typography.bodyWhite, { fontSize: 14, marginBottom: 8 }]}>{s.actividad}</Text>
                  <Text style={typography.captionBold}>Repaso</Text>
                  <Text style={[typography.bodyWhite, { fontSize: 14, marginBottom: 8 }]}>{s.repaso}</Text>
                  <Text style={typography.captionBold}>Check</Text>
                  <Text style={{ color: colors.accent, fontSize: 14, fontWeight: '700', marginBottom: 14 }}>{s.check}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={s.done ? colors.accent : colors.textMuted} />
                    <Text style={typography.body}>{s.done ? 'Completada' : 'Pendiente'}</Text>
                  </View>
                </View>
              ))}
            </ScrollView>

            <View
              style={{
                backgroundColor: colors.bgCardElevated,
                borderRadius: 14,
                padding: 16,
                borderWidth: 1,
                borderColor: colors.border,
                marginTop: 18,
              }}
            >
              <Text style={[typography.bodyBold, { marginBottom: 8 }]}>Sugerencias rápidas</Text>
              {[
                '1. Estudia en bloques de 30 min con 5 min de descanso.',
                '2. Relaciona cada concepto con un ejemplo real.',
                '3. Al final de cada sesión, autoevalúate sin ver notas.',
              ].map((t) => (
                <Text key={t} style={[typography.bodyWhite, { fontSize: 14, marginBottom: 6 }]}>{t}</Text>
              ))}
            </View>

            <View style={{ marginTop: 14 }}>
              <CitationBadge bloque={1} unidad={2} pagina={12} />
            </View>

            <View style={{ height: 16 }} />
            <PrimaryButton label="Guardar plan" icon="bookmark-outline" />
            <View style={{ height: 8 }} />
            <SecondaryButton label="Agregar al calendario" icon="calendar-outline" />
          </>
        ) : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
