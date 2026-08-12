import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, input, typography } from '@/constants/theme';
import { teacher, type SetLimitsData } from '@/lib/api';
import { useLang } from '@/providers/LanguageProvider';
import { gradeFullSecundariaLine } from '@/constants/spanishText';

const GRADES = [6, 7, 8, 10, 11, 12] as const;

export default function Limites() {
  const { t: lt } = useLang();
  const [grade, setGrade] = useState<number>(7);
  const [groupName, setGroupName] = useState('');
  const [dailyLimit, setDailyLimit] = useState(10);
  // Must match the server default (prompt_limits.busca_daily_limit). It read 3
  // here, so a failed limits fetch silently displayed a limit that was never real.
  const [buscaLimit, setBuscaLimit] = useState(10);
  const [isEnabled, setIsEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const rows = await teacher.limits({ grade, group: groupName || undefined });
        const row = rows.find(r => r.grade === grade) ?? rows[0];
        if (row) {
          setDailyLimit(row.daily_limit);
          setBuscaLimit(row.busca_daily_limit);
          setIsEnabled(row.is_enabled === 1);
        }
      } catch {}
    };
    load();
  }, [grade, groupName]);

  const save = async () => {
    setLoading(true); setSaved(false);
    const data: SetLimitsData = {
      grade, groupName: groupName.trim() || undefined,
      dailyLimit, buscaDailyLimit: buscaLimit, isEnabled,
    };
    try {
      await teacher.setLimits(data);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {}
    setLoading(false);
  };

  const Step = ({ value, onChange, min, max }: { value: number; onChange: (n: number) => void; min: number; max: number }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <TouchableOpacity onPress={() => onChange(Math.max(min, value - 1))}
        style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '700' }}>−</Text>
      </TouchableOpacity>
      <Text style={[typography.statMD, { minWidth: 32, textAlign: 'center' }]}>{value}</Text>
      <TouchableOpacity onPress={() => onChange(Math.min(max, value + 1))}
        style={{ width: 36, height: 36, borderRadius: 8, backgroundColor: colors.bgCard, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '700' }}>+</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={[typography.screenTitle, { marginBottom: 4 }]}>Límites de prompts</Text>
        <Text style={[typography.caption, { marginBottom: 20 }]}>Configura cuántas consultas pueden hacer tus alumnos por día.</Text>

        <Text style={[typography.captionBold, { marginBottom: 8 }]}>Grado</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
          {GRADES.map(g => (
            <TouchableOpacity key={g} onPress={() => setGrade(g)} style={{
              flex: 1, paddingVertical: 10, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
              backgroundColor: grade === g ? colors.accent + '22' : colors.bgCard,
              borderWidth: 1, borderColor: grade === g ? colors.accent : colors.border,
              minHeight: 56,
            }}>
              <Text style={{ color: grade === g ? colors.accent : colors.textMuted, fontWeight: '800', fontSize: 10, textAlign: 'center' }} numberOfLines={3}>{gradeFullSecundariaLine(g, lt)}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[typography.captionBold, { marginBottom: 6 }]}>Grupo (opcional)</Text>
        <TextInput value={groupName} onChangeText={setGroupName} placeholder="Ej. A, B, C"
          placeholderTextColor={colors.textMuted} style={[input, { marginBottom: 20 }]} />

        <View style={{ backgroundColor: colors.bgCard, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Text style={typography.bodyBold}>Habilitar IA</Text>
              <Text style={typography.caption}>Activa o desactiva todos los agentes</Text>
            </View>
            <Switch value={isEnabled} onValueChange={setIsEnabled} trackColor={{ true: colors.accent, false: colors.border }} />
          </View>

          <View>
            <Text style={[typography.bodyBold, { marginBottom: 4 }]}>Límite diario — agentes</Text>
            <Text style={[typography.caption, { marginBottom: 10 }]}>Explica, ResumIA, Destaca, Planifica</Text>
            <Step value={dailyLimit} onChange={setDailyLimit} min={1} max={30} />
          </View>

          <View>
            <Text style={[typography.bodyBold, { marginBottom: 4 }]}>Límite diario — Busca Rápida</Text>
            <Text style={[typography.caption, { marginBottom: 10 }]}>Búsquedas rápidas durante clase</Text>
            <Step value={buscaLimit} onChange={setBuscaLimit} min={1} max={10} />
          </View>
        </View>

        <TouchableOpacity onPress={save} disabled={loading} style={{
          marginTop: 24, padding: 16, borderRadius: 12, alignItems: 'center',
          backgroundColor: saved ? '#10B981' : colors.accent,
          opacity: loading ? 0.6 : 1,
        }}>
          {loading
            ? <ActivityIndicator color="#000" />
            : <Text style={{ color: '#000', fontWeight: '800', fontSize: 16 }}>
                {saved ? '¡Guardado!' : 'Guardar cambios'}
              </Text>}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}
