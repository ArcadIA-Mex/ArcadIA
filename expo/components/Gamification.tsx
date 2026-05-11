/**
 * Gamification UI primitives: XP bar with level title, streak pill, daily challenge card.
 * These are visual-only components — XP is derived from the existing prompt counter.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, Text, View, ViewStyle } from 'react-native';
import { brand, getLevelInfo, xpFromPrompts } from '@/constants/brand';
import { colors } from '@/constants/theme';
import { ArcadIcon } from '@/components/ArcadIcon';

export function XpBar({ promptsUsed, style }: { promptsUsed: number; style?: ViewStyle }) {
  const xp = xpFromPrompts(promptsUsed);
  const info = getLevelInfo(xp);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: info.progressPct,
      duration: 800,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [info.progressPct, anim]);

  const widthInterp = anim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={[{ paddingHorizontal: 4 }, style]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
          Nivel {info.level} · <Text style={{ color: brand.mint }}>{info.title}</Text>
        </Text>
        <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textMuted }}>
          {xp} {info.max === Infinity ? 'XP' : `/ ${info.max + 1} XP`}
        </Text>
      </View>
      <View
        style={{
          height: 12,
          backgroundColor: colors.border,
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <Animated.View
          style={{
            height: '100%',
            width: widthInterp,
            backgroundColor: brand.mint,
            borderRadius: 999,
          }}
        />
      </View>
    </View>
  );
}

export function StreakPill({ days, onPress }: { days: number; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: '#3A2A0F',
        borderWidth: 1,
        borderColor: brand.lumi,
      }}
    >
      <ArcadIcon name="flame" size={20} />
      <Text style={{ color: brand.lumi, fontWeight: '800', fontSize: 13 }}>{days}</Text>
    </Pressable>
  );
}

export function DailyChallengeCard({
  onAccept,
  prompt = 'Resume una unidad de Ciencias',
}: {
  onAccept?: () => void;
  prompt?: string;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        backgroundColor: colors.bgCardElevated,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: brand.mint + '55',
        padding: 16,
      }}
    >
      <ArcadIcon name="target" size={56} />
      <View style={{ flex: 1 }}>
        <Text
          style={{
            fontSize: 11,
            fontWeight: '800',
            color: colors.textMuted,
            letterSpacing: 1.2,
            textTransform: 'uppercase',
          }}
        >
          Reto del día
        </Text>
        <Text
          style={{ fontSize: 14, fontWeight: '700', color: colors.textPrimary, marginTop: 4 }}
          numberOfLines={2}
        >
          {prompt}
        </Text>
        <Pressable
          onPress={onAccept}
          style={{
            marginTop: 8,
            alignSelf: 'flex-start',
            paddingHorizontal: 14,
            paddingVertical: 7,
            borderRadius: 999,
            backgroundColor: brand.mint,
          }}
        >
          <Text style={{ color: '#062017', fontWeight: '800', fontSize: 12 }}>Aceptar reto</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Floating "+10 XP" notification that rises and fades on mount. */
export function XpGainToast({ amount = 10 }: { amount?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [v]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, -40] });
  const opacity = v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 0] });
  return (
    <Animated.View
      style={{
        position: 'absolute',
        alignSelf: 'center',
        transform: [{ translateY }],
        opacity,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: brand.mint,
      }}
    >
      <Text style={{ color: '#062017', fontWeight: '900', fontSize: 13 }}>+{amount} XP</Text>
    </Animated.View>
  );
}
