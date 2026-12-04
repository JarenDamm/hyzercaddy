import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme';

export type TabName = 'home' | 'round' | 'league' | 'history' | 'cloud';

type Props = {
  activeTab: TabName;
  hasActiveRound: boolean;
  finishedCount: number;
  signedIn: boolean;
  disabled: boolean;
  onSelect: (tab: TabName) => void;
};

export function BottomTabBar({
  activeTab,
  hasActiveRound,
  finishedCount,
  signedIn,
  disabled,
  onSelect,
}: Props) {
  const { colors } = useTheme();

  const items: { key: TabName; label: string; icon: string; badge?: string; hidden?: boolean }[] = [
    { key: 'home', label: 'Courses', icon: '⛳' },
    {
      key: 'round',
      label: 'Round',
      icon: '●',
      hidden: !hasActiveRound,
    },
    { key: 'league', label: 'League', icon: '⚑' },
    {
      key: 'history',
      label: finishedCount > 0 ? `History (${finishedCount})` : 'History',
      icon: '◷',
    },
    {
      key: 'cloud',
      label: signedIn ? 'Cloud ●' : 'Cloud',
      icon: '☁',
    },
  ];

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: colors.tabBg, borderTopColor: colors.border },
      ]}
    >
      {items
        .filter((item) => !item.hidden)
        .map((item) => {
          const active = activeTab === item.key;
          const color = active ? colors.primary : colors.muted;
          return (
            <Pressable
              key={item.key}
              accessibilityRole="tab"
              accessibilityLabel={item.key === 'cloud' ? 'Shared courses & sign-in' : item.key === 'history' ? `Round history (${finishedCount})` : item.label}
              accessibilityState={{ selected: active, disabled }}
              disabled={disabled}
              onPress={() => onSelect(item.key)}
              style={({ pressed }) => [styles.tab, (disabled || pressed) && styles.dim]}
            >
              <View
                style={[
                  styles.pill,
                  active && { backgroundColor: colors.secondaryBg },
                ]}
              >
                <Text style={[styles.icon, { color }]}>{item.icon}</Text>
                <Text style={[styles.label, { color, fontWeight: active ? '800' : '600' }]}>
                  {item.label}
                </Text>
              </View>
            </Pressable>
          );
        })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  pill: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 12,
    minWidth: 54,
  },
  icon: { fontSize: 13 },
  label: { fontSize: 11 },
  dim: { opacity: 0.45 },
});
