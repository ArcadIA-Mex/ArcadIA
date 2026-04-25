import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, typography } from '@/constants/theme';

interface Props {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  rightAction?: () => void;
  rightLabel?: string;
}

export function TopBar({ title, subtitle, showBack, rightIcon, rightAction, rightLabel }: Props) {
  const router = useRouter();
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: colors.bg }}>
      <View
        style={{
          height: 56,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        {showBack ? (
          <TouchableOpacity
            onPress={() => router.back()}
            style={{ marginRight: 12, padding: 4 }}
            testID="topbar-back"
          >
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={typography.appTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={typography.caption} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {rightIcon ? (
          <TouchableOpacity onPress={rightAction} style={{ padding: 4 }} testID="topbar-right">
            <Ionicons name={rightIcon} size={22} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : rightLabel ? (
          <TouchableOpacity onPress={rightAction} testID="topbar-right-label">
            <Text style={[typography.link]}>{rightLabel}</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>
    </SafeAreaView>
  );
}
