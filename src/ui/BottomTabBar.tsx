import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from './theme';

export type TabName = 'home' | 'courses' | 'league' | 'history' | 'cloud';

type Props = {
  activeTab: TabName | 'round';
  finishedCount: number;
  signedIn: boolean;
  disabled: boolean;
  onSelect: (tab: TabName) => void;
};

export function BottomTabBar({
  activeTab,
  finishedCount,
  signedIn,
  disabled,
  onSelect,
}: Props) {
  const { colors } = useTheme();

  const items: { key: TabName; label: string; icon: string }[] = [
    { key: 'home', label: 'Home', icon: '⌂' },
    { key: 'courses', label: 'Courses', icon: '⛳' },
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
      {items.map((item) => {
        const active = activeTab === item.key;
        const color = active ? colors.primary : colors.muted;
        return (
          <Pressable
            key={item.key}
            accessibilityRole="tab"
            accessibilityLabel={
              item.key === 'cloud'
                ? 'Shared courses & sign-in'
                : item.key === 'history'
                  ? `Round history (${finishedCount})`
                  : item.label
            }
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
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
                style={[styles.label, { color, fontWeight: active ? '800' : '600' }]}
              >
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
    paddingHorizontal: 6,
    paddingVertical: 8,
    gap: 4,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  pill: {
    width: '100%',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 12,
  },
  icon: { fontSize: 13 },
  label: { fontSize: 11 },
  dim: { opacity: 0.45 },
});
