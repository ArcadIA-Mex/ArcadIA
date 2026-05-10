import React, { useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { DisclaimerBar, ErrorCard, PrimaryButton } from '@/components/ui';
import { MarkdownText } from '@/components/MarkdownText';
import { colors, input, typography } from '@/constants/theme';
import { student } from '@/lib/api';

const TIPOS = [
  { key: 'resumen',      label: 'Resumen general' },
  { key: 'ideas_clave',  label: 'Ideas clave' },
  { key: 'antes_examen', label: 'Antes del examen' },
] as const;

type TipoKey = typeof TIPOS[number]['key'];

export default function Resumia() {
  const [tipo, setTipo] = useState<TipoKey>('resumen');
  const [prompt, setPrompt] = useState('');
  const [result, setResult] = useState('');
  const [fuentes, setFuentes] = useState<Array<{ libro: string; materia: string; pagina: number | null }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async () => {
    if (!prompt.trim() || loading) return;
    setError(''); setResult(''); setLoading(true);
    try {
      const res = await student.agent('resumia', prompt.trim(), { tipo });
      setResult(res.respuesta);
      setFuentes(res.fuentes ?? []);
    } catch (e: any) {
      setError(e.message ?? 'Error al generar el resumen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="ResumIA" subtitle="Resúmenes del libro" showBack />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {error ? <View style={{ marginBottom: 12 }}><ErrorCard message={error} /></View> : null}

        <Text style={[typography.captionBold, { marginBottom: 8 }]}>Tipo de resumen</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
          {TIPOS.map(t => (
            <TouchableOpacity key={t.key} onPress={() => setTipo(t.key)} style={{
              flex: 1, padding: 10, borderRadius: 10, alignItems: 'center',
              backgroundColor: tipo === t.key ? colors.accent + '22' : colors.bgCard,
              borderWidth: 1, borderColor: tipo === t.key ? colors.accent : colors.border,
            }}>
              <Text style={{ color: tipo === t.key ? colors.accent : colors.textMuted, fontWeight: '700', fontSize: 12, textAlign: 'center' }}>
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>¿Qué quieres resumir?</Text>
        <TextInput
          value={prompt} onChangeText={setPrompt}
          placeholder="Ej. La unidad de fracciones, El renacimiento, Lenguaje..."
          placeholderTextColor={colors.textMuted}
          style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
          multiline maxLength={400}
        />

        <View style={{ marginTop: 16 }}>
          <PrimaryButton label={loading ? 'Generando...' : 'Generar resumen'} onPress={run} disabled={loading || !prompt.trim()} />
        </View>

        {loading
          ? <View style={{ alignItems: 'center', marginTop: 32 }}><ActivityIndicator size="large" color={colors.accent} /></View>
          : result
            ? (
              <View style={{ marginTop: 20, backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border }}>
                <MarkdownText content={result} fontSize={14} />
                {fuentes.length > 0 && (
                  <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
                    <Text style={[typography.caption, { fontSize: 11 }]}>Fuente: {fuentes[0].libro}</Text>
                  </View>
                )}
              </View>
            )
            : null}
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
