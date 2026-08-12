import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { View } from 'react-native';

type AgentBadgeProps = {
  icon: string;
  color: string;
  backgroundColor: string;
  size: number;
  containerSize: number;
};

export function AgentBadge({ icon, color, backgroundColor, size, containerSize }: AgentBadgeProps) {
  return (
    <View
      style={{
        width: containerSize,
        height: containerSize,
        borderRadius: containerSize / 2,
        backgroundColor,
        borderWidth: 1,
        borderColor: color + '33',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={size} color={color} />
    </View>
  );
}

