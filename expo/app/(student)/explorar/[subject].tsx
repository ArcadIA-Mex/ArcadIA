import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { TopBar } from '@/components/TopBar';
import { ProgressBar } from '@/components/ui';
import { SUBJECTS_BY_LEVEL } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';

export default function SubjectDetail() {
  const router = useRouter();
  const params = useLocalSearchParams<{ subject: string }>();
  const subjectName = decodeURIComponent(params.subject ?? '');
  const [selectedUnit, setSelectedUnit] = useState<number>(1);

  const subject = useMemo(() => {
    for (const levelKey of Object.keys(SUBJECTS_BY_LEVEL) as (keyof typeof SUBJECTS_BY_LEVEL)[]) {
      const found = SUBJECTS_BY_LEVEL[levelKey].find((s) => s.name === subjectName);
      if (found) return found;
    }
    return null;
  }, [subjectName]);

  const units = Array.from({ length: subject?.units ?? 5 }).map((_, i) => ({
    num: i + 1,
    title: `Unidad ${i + 1}: ${['Introducción', 'Conceptos básicos', 'Aplicaciones', 'Casos de estudio', 'Repaso integral', 'Proyecto final'][i % 6]}`,
    resources: Math.floor(Math.random() * 8) + 4,
    progress: [100, 60, 30, 0, 0, 0][i] ?? 0,
  }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={subjectName} showBack />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <LinearGradient
          colors={[colors.accentBg, colors.bgCard]}
          style={{ margin: 16, borderRadius: 20, padding: 22, alignItems: 'center', borderWidth: 1, borderColor: colors.border }}
        >
          <Text style={{ fontSize: 52 }}>{subject?.emoji ?? '📘'}</Text>
          <Text style={[typography.screenTitle, { marginTop: 8 }]}>{subjectName}</Text>
          <Text style={[typography.caption, { marginTop: 4 }]}>
            {subject?.units ?? 5} unidades · {subject?.resources ?? 30} recursos · SEP/UNAM
          </Text>
        </LinearGradient>

        <View style={{ paddingHorizontal: 16 }}>
          <Text style={[typography.sectionHead, { marginTop: 4 }]}>Unidades</Text>
          <View style={{ gap: 10 }}>
            {units.map((u) => {
              const active = selectedUnit === u.num;
              return (
                <TouchableOpacity
                  key={u.num}
                  onPress={() => {
                    setSelectedUnit(u.num);
                    router.push(`/(student)/explorar/recurso/${u.num}` as never);
                  }}
                  style={{
                    backgroundColor: active ? colors.accentBg : colors.bgCard,
                    borderRadius: 12,
                    padding: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    borderWidth: 1,
                    borderColor: active ? colors.accent : colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 10,
                      backgroundColor: colors.accent,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text style={{ color: colors.textInverse, fontWeight: '900' }}>{u.num}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[typography.bodyBold, { fontSize: 14 }]} numberOfLines={1}>{u.title}</Text>
                    <Text style={[typography.caption, { marginTop: 3 }]}>{u.resources} recursos · {u.progress}% completo</Text>
                    <View style={{ marginTop: 6 }}>
                      <ProgressBar pct={u.progress} height={4} />
                    </View>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
