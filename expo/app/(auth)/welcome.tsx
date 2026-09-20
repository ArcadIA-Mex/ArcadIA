import { useRouter } from 'expo-router';
import { BookOpen, GraduationCap, ArrowRight } from 'lucide-react-native';
import React from 'react';
import { Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { surface, ink, line, accent, type } from '@/constants/theme';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

export default function Welcome() {
  const router = useRouter();
  const { setSchoolType } = useSchoolType();
  const { width } = useWindowDimensions();
  const isWide = width >= 700;

  const go = async (type: 'secundaria' | 'preparatoria') => {
    await setSchoolType(type);
    if (type === 'preparatoria') {
      router.replace('/(auth)/highschoollogin');
    } else {
      router.replace('/(auth)/middleschoollogin');
    }
  };

  const cards = [
    { key: 'secundaria' as const, title: 'Secundaria', grades: '1° · 2° · 3°', Icon: BookOpen, onPress: () => go('secundaria'), testID: 'select-secundaria' },
    { key: 'preparatoria' as const, title: 'Preparatoria', grades: '4° · 5° · 6°', Icon: GraduationCap, onPress: () => go('preparatoria'), testID: 'select-preparatoria' },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: surface.page }}>
      {/* Header */}
      <View style={{ height: 56, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 1, borderBottomColor: line.default }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
      </View>

      {/* Content */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <View style={{ marginBottom: 32, alignItems: 'center' }}>
          <Text style={[type.pageTitle, { textAlign: 'center' }]}>Elige tu nivel</Text>
          <Text style={[type.body, { textAlign: 'center', marginTop: 8 }]}>
            Educación uno a uno con Inteligencia Artificial
          </Text>
        </View>

        <View style={{ flexDirection: isWide ? 'row' : 'column', gap: 16, maxWidth: 760, width: '100%' }}>
          {cards.map(({ key, title, grades, Icon, onPress, testID }) => (
            <TouchableOpacity
              key={key}
              testID={testID}
              onPress={onPress}
              style={{
                flex: isWide ? 1 : undefined,
                backgroundColor: surface.card,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: line.default,
                padding: 24,
                gap: 12,
              }}
            >
              <View style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: accent.wash, alignItems: 'center', justifyContent: 'center' }}>
                <Icon size={20} color={accent.default} strokeWidth={1.75} />
              </View>
              <Text style={{ fontSize: 16, fontWeight: '600', color: ink[900] }}>{title}</Text>
              <Text style={{ fontSize: 14, color: ink[500] }}>{grades}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                <Text style={{ fontSize: 14, fontWeight: '600', color: accent.default }}>Continuar</Text>
                <ArrowRight size={14} color={accent.default} strokeWidth={1.75} />
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={{ marginTop: 32, fontSize: 13, color: ink[300] }}>
          Puedes cambiar esto más tarde desde tu perfil
        </Text>
      </View>
    </View>
  );
}
