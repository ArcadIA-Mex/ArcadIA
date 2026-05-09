import { useRouter } from 'expo-router';
import { Settings } from 'lucide-react-native';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';
import { useLang } from '@/providers/LanguageProvider';

interface Props {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  onBack?: () => void;
  rightIcon?: string;
  rightAction?: () => void;
  rightLabel?: string;
}

export function TopBar({ title, subtitle, showBack, onBack, rightIcon, rightAction, rightLabel }: Props) {
  const router = useRouter();
  const { lang, toggle } = useLang();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    }
  };

  const LangPill = (
    <TouchableOpacity onPress={toggle} style={{
      flexDirection: 'row',
      borderRadius: 999,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: 'hidden',
    }}>
      {(['es', 'en'] as const).map((l) => (
        <View key={l} style={{
          paddingHorizontal: 9,
          paddingVertical: 4,
          backgroundColor: lang === l ? colors.accent : 'transparent',
        }}>
          <Text style={{
            fontSize: 10,
            fontWeight: '800',
            color: lang === l ? '#FFFFFF' : colors.textMuted,
            textTransform: 'uppercase',
          }}>{l}</Text>
        </View>
      ))}
    </TouchableOpacity>
  );

  const right = rightIcon ? (
    <TouchableOpacity onPress={rightAction} style={{ padding: 4 }} testID="topbar-right">
      <Settings size={22} color={colors.textSecondary} strokeWidth={2} />
    </TouchableOpacity>
  ) : rightLabel ? (
    <TouchableOpacity onPress={rightAction} testID="topbar-right-label">
      <Text style={[typography.link]}>{rightLabel}</Text>
    </TouchableOpacity>
  ) : (
    LangPill
  );

  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bg }}>
      <View style={{
        height: 56,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: colors.bg,
      }}>
        {showBack ? (
          <TouchableOpacity onPress={handleBack} style={{ marginRight: 12, padding: 4 }} testID="topbar-back">
            <Text style={{ fontSize: 24, color: colors.textPrimary }}>‹</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={typography.appTitle} numberOfLines={1}>{title}</Text>
          {subtitle ? <Text style={typography.caption} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
    </SafeAreaView>
  );
}
