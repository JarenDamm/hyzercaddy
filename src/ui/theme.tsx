import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setHeight(event.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return height;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type ThemeColors = {
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  heroBg: string;
  heroBorder: string;
  heroText: string;
  heroMuted: string;
  text: string;
  muted: string;
  primary: string;
  primaryText: string;
  secondaryBg: string;
  secondaryText: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  accentSoftText: string;
  danger: string;
  dangerSoft: string;
  birdieBg: string;
  birdieText: string;
  birdieBorder: string;
  parBg: string;
  parText: string;
  parBorder: string;
  bogeyBg: string;
  bogeyText: string;
  bogeyBorder: string;
  scrim: string;
  tabBg: string;
};

export const lightPalette: ThemeColors = {
  isDark: false,
  bg: '#F3F6F4',
  surface: '#FFFFFF',
  surfaceAlt: '#EAF0EC',
  border: '#DBE3DE',
  heroBg: '#133A2D',
  heroBorder: '#1E5240',
  heroText: '#FFFFFF',
  heroMuted: '#C5DBD0',
  text: '#13241D',
  muted: '#556960',
  primary: '#164233',
  primaryText: '#FFFFFF',
  secondaryBg: '#E6EFEA',
  secondaryText: '#143A2C',
  accent: '#F5C451',
  accentText: '#1A1303',
  accentSoft: '#FDF5DF',
  accentSoftText: '#754D07',
  danger: '#B42D20',
  dangerSoft: '#FDECE9',
  birdieBg: '#DCFCE7',
  birdieText: '#166534',
  birdieBorder: '#86EFAC',
  parBg: '#E7EFEA',
  parText: '#143A2C',
  parBorder: '#C6D8CE',
  bogeyBg: '#FEF3C7',
  bogeyText: '#92400E',
  bogeyBorder: '#FCD34D',
  scrim: 'rgba(11, 24, 19, 0.72)',
  tabBg: '#FFFFFF',
};

export const darkPalette: ThemeColors = {
  isDark: true,
  bg: '#0B1210',
  surface: '#131E1A',
  surfaceAlt: '#1B2A24',
  border: '#24362F',
  heroBg: '#122920',
  heroBorder: '#24523E',
  heroText: '#F2F7F4',
  heroMuted: '#A1C0B0',
  text: '#EEF4F0',
  muted: '#8DA599',
  primary: '#2BB673',
  primaryText: '#061A10',
  secondaryBg: '#1C2C26',
  secondaryText: '#D5E8DE',
  accent: '#F5C451',
  accentText: '#1A1303',
  accentSoft: '#2A2210',
  accentSoftText: '#F7D174',
  danger: '#F27261',
  dangerSoft: '#2F1715',
  birdieBg: '#103727',
  birdieText: '#4ADE80',
  birdieBorder: '#1E6648',
  parBg: '#1C2B25',
  parText: '#E6EFEA',
  parBorder: '#2E453C',
  bogeyBg: '#332114',
  bogeyText: '#FDBA74',
  bogeyBorder: '#5E391F',
  scrim: 'rgba(3, 8, 6, 0.82)',
  tabBg: '#101A16',
};

type ThemeContextValue = {
  colors: ThemeColors;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  cyclePreference: () => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  colors: lightPalette,
  preference: 'system',
  setPreference: () => undefined,
  cyclePreference: () => undefined,
});

export function ThemeProvider({
  preference,
  setPreference,
  children,
}: {
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const value = useMemo<ThemeContextValue>(() => {
    const resolvedDark =
      preference === 'dark' || (preference === 'system' && systemScheme === 'dark');
    const cyclePreference = () => {
      const next: ThemePreference =
        preference === 'system' ? 'dark' : preference === 'dark' ? 'light' : 'system';
      setPreference(next);
    };
    return {
      colors: resolvedDark ? darkPalette : lightPalette,
      preference,
      setPreference,
      cyclePreference,
    };
  }, [preference, setPreference, systemScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export function Action({
  label,
  accessibilityLabel,
  onPress,
  disabled = false,
  variant = 'primary',
  compact = false,
}: {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'amber' | 'danger' | 'ghost';
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'secondary'
        ? colors.secondaryBg
        : variant === 'amber'
          ? colors.accent
          : variant === 'danger'
            ? colors.dangerSoft
            : 'transparent';
  const textColor =
    variant === 'primary'
      ? colors.primaryText
      : variant === 'secondary'
        ? colors.secondaryText
        : variant === 'amber'
          ? colors.accentText
          : variant === 'danger'
            ? colors.danger
            : colors.muted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        compact && styles.buttonCompact,
        { backgroundColor: bg },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.border },
        (disabled || pressed) && styles.dim,
      ]}
    >
      <Text style={[styles.buttonText, compact && styles.buttonTextCompact, { color: textColor }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  accessibilityLabel,
  selected = false,
  disabled = false,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surfaceAlt,
          borderColor: selected ? colors.primary : colors.border,
        },
        (disabled || pressed) && styles.dim,
      ]}
    >
      <Text
        style={[
          styles.chipText,
          { color: selected ? colors.primaryText : colors.text },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  disabled = false,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  disabled?: boolean;
  onChange: (next: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segmentTrack, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="button"
            accessibilityLabel={opt.label}
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(opt.value)}
            style={[
              styles.segmentItem,
              active && {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentText,
                { color: active ? colors.text : colors.muted, fontWeight: active ? '700' : '600' },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function scoreTone(colors: ThemeColors, score: number, par: number) {
  if (score < par) {
    return { bg: colors.birdieBg, text: colors.birdieText, border: colors.birdieBorder };
  }
  if (score > par) {
    return { bg: colors.bogeyBg, text: colors.bogeyText, border: colors.bogeyBorder };
  }
  return { bg: colors.parBg, text: colors.parText, border: colors.parBorder };
}

export function relativeTone(colors: ThemeColors, relative: number) {
  if (relative < 0) return { bg: colors.birdieBg, text: colors.birdieText };
  if (relative > 0) return { bg: colors.bogeyBg, text: colors.bogeyText };
  return { bg: colors.parBg, text: colors.parText };
}

export function makeSharedStyles(colors: ThemeColors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    flex: { flex: 1 },
    page: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 28, gap: 14, maxWidth: 680, width: '100%', alignSelf: 'center' },
    center: { flex: 1, justifyContent: 'center', padding: 28, gap: 18 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingTop: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.bg,
    },
    brand: { fontSize: 20, fontWeight: '800', color: colors.text, letterSpacing: -0.4 },
    brandDot: { color: colors.primary },
    eyebrow: { fontSize: 11, fontWeight: '800', color: colors.primary, letterSpacing: 1.2 },
    title: { fontSize: 26, fontWeight: '800', color: colors.text, letterSpacing: -0.6, lineHeight: 32 },
    body: { fontSize: 14, color: colors.muted, lineHeight: 20 },
    caption: { color: colors.muted, fontSize: 12, lineHeight: 17 },
    hero: {
      backgroundColor: colors.heroBg,
      borderWidth: 1,
      borderColor: colors.heroBorder,
      borderRadius: 20,
      padding: 18,
      gap: 10,
    },
    heroTag: { fontSize: 10, color: colors.accent, fontWeight: '800', letterSpacing: 1.2 },
    heroTitle: { fontSize: 22, color: colors.heroText, fontWeight: '800', letterSpacing: -0.4 },
    heroBody: { color: colors.heroMuted, fontSize: 13, lineHeight: 19 },
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 18,
      padding: 16,
      gap: 11,
    },
    sectionTitle: { color: colors.text, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
    rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    input: {
      flex: 1,
      minHeight: 46,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      paddingHorizontal: 13,
      paddingVertical: 10,
      color: colors.text,
      fontSize: 15,
      backgroundColor: colors.surfaceAlt,
    },
    errorBox: {
      gap: 10,
      padding: 14,
      borderRadius: 14,
      backgroundColor: colors.dangerSoft,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    error: { color: colors.danger, fontSize: 13, lineHeight: 19, fontWeight: '600' },
    noteBox: {
      padding: 12,
      borderRadius: 14,
      backgroundColor: colors.accentSoft,
      gap: 3,
    },
    noteTitle: { fontSize: 10, fontWeight: '800', color: colors.accentSoftText, letterSpacing: 1 },
    noteText: { fontSize: 13, color: colors.accentSoftText, lineHeight: 19 },
    dim: { opacity: 0.45 },
  });
}

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 15,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: {
    minHeight: 38,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  buttonText: { fontWeight: '700', fontSize: 14, textAlign: 'center' },
  buttonTextCompact: { fontSize: 13 },
  chip: {
    minHeight: 38,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '700' },
  segmentTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  segmentText: { fontSize: 13 },
  dim: { opacity: 0.42 },
});
