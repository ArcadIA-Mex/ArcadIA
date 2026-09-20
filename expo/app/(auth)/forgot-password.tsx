import { useRouter } from 'expo-router';
import { CheckCircle, ChevronLeft } from 'lucide-react-native';
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { surface, ink, line, accent, input, type } from '@/constants/theme';

export default function Forgot() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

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
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/welcome'))}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <ChevronLeft size={16} color={ink[500]} strokeWidth={1.75} />
          <Text style={{ fontSize: 14, color: ink[500] }}>Atrás</Text>
        </TouchableOpacity>
        <Text style={{ fontSize: 16, fontWeight: '700', color: ink[900] }}>
          Arcad<Text style={{ color: accent.default }}>IA</Text>
        </Text>
        <View style={{ width: 60 }} />
      </View>

      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingVertical: 32 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 400, paddingHorizontal: 24 }}>
          {!sent ? (
            <>
              <Text style={[type.pageTitle, { marginBottom: 8 }]}>Recuperar contraseña</Text>
              <Text style={[type.body, { marginBottom: 24 }]}>
                Ingresa tu correo y te enviaremos un enlace para restablecer tu contraseña.
              </Text>
              <Text style={{ fontSize: 13, fontWeight: '500', color: ink[500], marginBottom: 6 }}>Correo electrónico</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="tu@correo.com"
                placeholderTextColor={ink[300]}
                autoCapitalize="none"
                keyboardType="email-address"
                style={input}
              />
              <View style={{ height: 24 }} />
              <TouchableOpacity
                onPress={() => setSent(true)}
                disabled={!email}
                style={{
                  backgroundColor: accent.default,
                  borderRadius: 6,
                  height: 34,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: !email ? 0.5 : 1,
                }}
              >
                <Text style={{ color: '#ffffff', fontWeight: '600', fontSize: 14 }}>Enviar enlace de recuperación</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={{ backgroundColor: surface.card, padding: 28, borderRadius: 6, borderWidth: 1, borderColor: line.default, alignItems: 'center' }}>
              <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: accent.wash, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <CheckCircle size={28} color={accent.default} strokeWidth={1.75} />
              </View>
              <Text style={{ fontSize: 16, fontWeight: '600', color: ink[900], textAlign: 'center' }}>Revisa tu correo</Text>
              <Text style={[type.body, { textAlign: 'center', marginTop: 8 }]}>
                Enviamos un enlace a {email} para restablecer tu contraseña.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
