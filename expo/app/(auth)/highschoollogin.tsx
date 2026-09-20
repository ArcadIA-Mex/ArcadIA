import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { surface, ink, line, accent, type } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';
import { useSchoolType } from '@/providers/SchoolTypeProvider';

export default function HighSchoolLogin() {
  const router = useRouter();
  const { t } = useLang();
  const { setSchoolType } = useSchoolType();

  useEffect(() => { setSchoolType('preparatoria'); }, []);

  return (
    <View style={{ flex: 1, backgroundColor: surface.page }}>
      {/* Header */}
      <View style={{
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 24,
        borderBottomWidth: 1,
        borderBottomColor: line.default,
      }}>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
        <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 3, backgroundColor: accent.wash }}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: accent.text, letterSpacing: 0.7 }}>PREPARATORIA</Text>
        </View>
      </View>

      {/* Content */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 }}>
        <View style={{ width: '100%', maxWidth: 400, alignItems: 'center' }}>
          <Text style={[type.pageTitle, { textAlign: 'center', marginBottom: 8 }]}>
            Domina tu preparatoria con IA
          </Text>
          <Text style={[type.body, { textAlign: 'center', marginBottom: 32 }]}>
            Cálculo, Física, Química y más — apoyo inteligente para cada materia
          </Text>

          <TouchableOpacity
            onPress={() => router.push('/(auth)/signup')}
            style={{
              backgroundColor: accent.default,
              borderRadius: 6,
              height: 34,
              paddingHorizontal: 12,
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              marginBottom: 12,
            }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>{t('welcome.start')}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push('/(auth)/login')}
            style={{
              backgroundColor: surface.raised,
              borderRadius: 6,
              height: 34,
              paddingHorizontal: 12,
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              borderWidth: 1,
              borderColor: line.default,
            }}
          >
            <Text style={{ color: ink[900], fontWeight: '600', fontSize: 14 }}>{t('welcome.haveAccount')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
