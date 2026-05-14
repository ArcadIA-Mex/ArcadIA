import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { TopBar } from '@/components/TopBar';
import { PrimaryButton } from '@/components/ui';
import { colors, input, typography } from '@/constants/theme';

export default function Forgot() {
  const [email, setEmail] = useState<string>('');
  const [sent, setSent] = useState<boolean>(false);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Recuperar contraseña" showBack />
      <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', paddingVertical: 20 }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 460, paddingHorizontal: 20 }}>
        {!sent ? (
          <>
            <Text style={[typography.body, { marginBottom: 24 }]}>
              Ingresa tu correo y te enviaremos un enlace para restablecer tu contraseña.
            </Text>
            <Text style={[typography.captionBold, { marginBottom: 6 }]}>Correo electrónico</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={input}
            />
            <View style={{ height: 24 }} />
            <PrimaryButton label="Enviar enlace de recuperación" onPress={() => setSent(true)} disabled={!email} />
          </>
        ) : (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.bgCard,
              padding: 28,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.accent,
              marginTop: 20,
            }}
          >
            <View
              style={{
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: colors.accentBg,
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 16,
              }}
            >
              <Ionicons name="checkmark-circle" size={40} color={colors.accent} />
            </View>
            <Text style={[typography.agentName, { textAlign: 'center' }]}>Revisa tu correo</Text>
            <Text style={[typography.body, { textAlign: 'center', marginTop: 8 }]}>
              Enviamos un enlace a {email} para restablecer tu contraseña.
            </Text>
          </View>
        )}
        </View>
      </ScrollView>
    </View>
  );
}
