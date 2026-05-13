import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { Chip, DisclaimerBar, PrimaryButton, SecondaryButton } from '@/components/ui';
import { localizeCatalogText } from '@/constants/catalog';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

interface Task {
  id: string;
  title: string;
  subject: string;
  dueInDays: number;
  aiActions: string[];
}

const TASKS: Task[] = [
  {
    id: 't1',
    title: 'Ensayo: Causas de la Revolución Mexicana',
    subject: 'Historia',
    dueInDays: 1,
    aiActions: ['Ayúdame a entender la consigna en 3 pasos.', 'Genera un esquema (títulos y viñetas)', 'Propón 3 checkpoints para repartir el trabajo.'],
  },
  {
    id: 't2',
    title: 'Problemas de álgebra · Capítulo 5',
    subject: 'Matemáticas',
    dueInDays: 3,
    aiActions: ['Explica el método paso a paso', 'Genera 3 ejemplos resueltos', 'Crea un checklist de puntos'],
  },
  {
    id: 't3',
    title: 'Práctica de laboratorio: Células',
    subject: 'Biología',
    dueInDays: 5,
    aiActions: ['Resumen del protocolo', 'Puntos a observar', 'Preguntas de análisis'],
  },
];

const SUBJECTS = ['Todas', 'Matemáticas', 'Historia', 'Biología', 'Español'];

export default function Progreso() {
  const router = useRouter();
  const { lang, t } = useLang();
  const [tab, setTab] = useState<'Semana' | 'Mes'>('Semana');
  const [subject, setSubject] = useState<string>('Todas');
  const [today] = useState<Date>(new Date());

  const daysInMonth = useMemo(() => {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const days: (number | null)[] = [];
    for (let i = 0; i < first.getDay(); i++) days.push(null);
    for (let d = 1; d <= last.getDate(); d++) days.push(d);
    return days;
  }, [today]);

  const monthLabel = today.toLocaleString('es-ES', { month: 'long', year: 'numeric' });
  const filtered = subject === 'Todas' ? TASKS : TASKS.filter((t) => t.subject === subject);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title={t('tabs.progress')} />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <View style={{ flexDirection: 'row', gap: 8, padding: 16 }}>
          {(['Semana', 'Mes'] as const).map((tabLabel) => <Chip key={tabLabel} label={tabLabel === 'Semana' ? t('student.weekTab') : t('student.monthTab')} active={tab === tabLabel} onPress={() => setTab(tabLabel)} />)}
        </View>

        <View
          style={{
            marginHorizontal: 16,
            backgroundColor: colors.bgCard,
            borderRadius: 14,
            padding: 16,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <TouchableOpacity><Ionicons name="chevron-back" size={18} color={colors.textSecondary} /></TouchableOpacity>
            <Text style={[typography.bodyBold, { textTransform: 'capitalize' }]}>{monthLabel}</Text>
            <TouchableOpacity><Ionicons name="chevron-forward" size={18} color={colors.textSecondary} /></TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', marginBottom: 6 }}>
            {['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((d, i) => (
              <Text key={`${d}-${i}`} style={[typography.caption, { flex: 1, textAlign: 'center', fontWeight: '700' }]}>{d}</Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
            {daysInMonth.map((d, i) => {
              const isToday = d === today.getDate();
              const hasActivity = d != null && d % 3 === 0;
              return (
                <View key={i} style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 6 }}>
                  {d == null ? (
                    <View style={{ width: 28, height: 28 }} />
                  ) : (
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: isToday ? colors.accent : 'transparent',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: isToday ? colors.textInverse : colors.textPrimary, fontSize: 12, fontWeight: isToday ? '800' : '500' }}>
                        {d}
                      </Text>
                    </View>
                  )}
                  {hasActivity ? <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accent, marginTop: 2 }} /> : null}
                </View>
              );
            })}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {SUBJECTS.map((s) => <Chip key={s} label={s === 'Todas' ? t('student.allSubjects') : localizeCatalogText(s, lang)} active={subject === s} onPress={() => setSubject(s)} />)}
          </ScrollView>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 20 }}>
          <Text style={[typography.sectionHead]}>{t('student.pendingThisWeek')}</Text>
          <View style={{ gap: 12 }}>
            {filtered.map((task) => (
              <TouchableOpacity
                key={task.id}
                onPress={() => router.push(`/(student)/progreso/tarea/${task.id}` as never)}
                style={{ backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border }}
              >
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.accentBg, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="document-outline" size={18} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={typography.bodyBold} numberOfLines={2}>{localizeCatalogText(task.title, lang)}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 4, alignItems: 'center' }}>
                      <Text style={typography.caption}>{localizeCatalogText(task.subject, lang)}</Text>
                      <Text style={{ color: task.dueInDays <= 1 ? colors.danger : colors.textMuted, fontSize: 12, fontWeight: '700' }}>
                        · {t('student.dueInDays').replace('{count}', String(task.dueInDays)).replace('{unit}', task.dueInDays === 1 ? t('student.daySingular') : t('student.dayPlural'))}
                      </Text>
                    </View>
                  </View>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginTop: 12 }}>
                  {task.aiActions.map((action) => <Chip key={action} label={localizeCatalogText(action, lang)} />)}
                </ScrollView>
                <View style={{ height: 10 }} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <PrimaryButton label={t('student.markAsDone')} style={{ flex: 1, height: 42 }} />
                </View>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={{ paddingHorizontal: 16, marginTop: 24 }}>
          <Text style={[typography.sectionHead]}>{t('student.completedThisWeek')}</Text>
          {['Lectura de Biología U1', 'Ejercicios de álgebra básicos'].map((item) => (
            <View key={item} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Ionicons name="checkmark-circle" size={18} color={colors.accent} />
              <Text style={[typography.body, { flex: 1 }]}>{localizeCatalogText(item, lang)}</Text>
              <Text style={typography.caption}>{t('student.yesterday')}</Text>
            </View>
          ))}
        </View>
        <View style={{ paddingHorizontal: 16, marginTop: 16 }}>
          <SecondaryButton label={t('student.fullHistory')} icon="time-outline" onPress={() => router.push('/(student)/progreso/historial')} />
        </View>
      </ScrollView>
      <DisclaimerBar />
    </View>
  );
}
