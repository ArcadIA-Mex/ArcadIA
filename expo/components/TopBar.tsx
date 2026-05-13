import { useRouter } from 'expo-router';
import { Settings } from 'lucide-react-native';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';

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

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    }
  };

  const right = rightIcon ? (
    <TouchableOpacity onPress={rightAction} style={{ padding: 4 }} testID="topbar-right">
      <Settings size={22} color={colors.textSecondary} strokeWidth={2} />
    </TouchableOpacity>
  ) : rightLabel ? (
    <TouchableOpacity onPress={rightAction} testID="topbar-right-label">
      <Text style={[typography.link]}>{rightLabel}</Text>
    </TouchableOpacity>
  ) : (
    <View style={{ width: 32 }} />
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
