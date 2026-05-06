import React, { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { TopBar } from '@/components/TopBar';
import { colors, typography } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={[typography.captionBold, { marginBottom: 10, letterSpacing: 1, textTransform: 'uppercase' }]}>{title}</Text>
      <View style={{ backgroundColor: colors.bgCard, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}

function Row({ label, value, toggle, onToggle }: { label: string; value?: string; toggle?: boolean; onToggle?: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={[typography.bodyWhite, { fontSize: 14, flex: 1 }]}>{label}</Text>
      {toggle != null ? (
        <Switch
          value={toggle}
          onValueChange={onToggle}
          trackColor={{ false: colors.border, true: colors.accent }}
          thumbColor="#FFFFFF"
        />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {value ? <Text style={typography.caption}>{value}</Text> : null}
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      )}
    </View>
  );
}

export default function Configuracion() {
  const router = useRouter();
  const { user } = useAuth();
  const [reminder, setReminder] = useState<boolean>(true);
  const [results, setResults] = useState<boolean>(true);
  const [messages, setMessages] = useState<boolean>(true);
  const [motivation, setMotivation] = useState<boolean>(false);
  const [shareProgress, setShareProgress] = useState<boolean>(true);
  const [anonymous, setAnonymous] = useState<boolean>(true);

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <TopBar title="Configuración" showBack onBack={() => router.replace('/(student)/perfil')} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Section title="Cuenta">
          <Row label="Nombre completo" value={user ? `${user.nombre} ${user.apellido}` : '—'} />
          <Row label="Correo electrónico" value={user?.email ?? '—'} />
          <Row label="Contraseña" value="Cambiar" />
          <Row label="Grado escolar" value={user?.grade ? `${user.grade}° ${user.schoolName ?? ''}` : '—'} />
        </Section>

        <Section title="Notificaciones">
          <Row label="Recordatorio diario de estudio" toggle={reminder} onToggle={setReminder} />
          <Row label="Resultados de exámenes" toggle={results} onToggle={setResults} />
          <Row label="Mensajes del docente" toggle={messages} onToggle={setMessages} />
          <Row label="Motivación diaria (Inspira)" toggle={motivation} onToggle={setMotivation} />
        </Section>

        <Section title="Privacidad">
          <Row label="Compartir progreso con docente" toggle={shareProgress} onToggle={setShareProgress} />
          <Row label="Datos anónimos para analítica" toggle={anonymous} onToggle={setAnonymous} />
          <Row label="Exportar mis datos" value="" />
          <Row label="Eliminar mi cuenta" value="" />
        </Section>

        <Section title="Apariencia">
          <Row label="Modo oscuro" value="Activo" />
          <Row label="Tamaño de texto" value="Normal" />
        </Section>

        <Section title="Acerca de">
          <Row label="Versión" value="1.0.0" />
          <Row label="Términos de uso" value="" />
          <Row label="Política de privacidad" value="" />
        </Section>
      </ScrollView>
    </View>
  );
}
