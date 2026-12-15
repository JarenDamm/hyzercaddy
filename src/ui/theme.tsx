import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';

export type KeyboardMetrics = {
  height: number;
  screenY: number;
};

export function useKeyboardMetrics(): KeyboardMetrics {
  const [metrics, setMetrics] = useState<KeyboardMetrics>({ height: 0, screenY: 0 });
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, (event) => {
      setMetrics({
        height: event.endCoordinates?.height ?? 0,
        screenY: event.endCoordinates?.screenY ?? 0,
      });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setMetrics({ height: 0, screenY: 0 });
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  return metrics;
}

export function useKeyboardHeight(): number {
  return useKeyboardMetrics().height;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type ColorThemeId = 'forest' | 'ocean' | 'sunset' | 'violet' | 'canyon' | 'mono';

export type ColorThemeDefinition = {
  id: ColorThemeId;
  name: string;
  swatch: string;
  accent: string;
  light: ThemeColors;
  dark: ThemeColors;
};

export function parseColorTheme(raw: string | null): ColorThemeId {
  return raw === 'forest' ||
    raw === 'ocean' ||
    raw === 'sunset' ||
    raw === 'violet' ||
    raw === 'canyon' ||
    raw === 'mono'
    ? raw
    : 'forest';
}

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

export const COLOR_THEMES: ColorThemeDefinition[] = [
  {
    id: 'forest',
    name: 'Forest',
    swatch: '#2BB673',
    accent: '#F5C451',
    light: lightPalette,
    dark: darkPalette,
  },
  {
    id: 'ocean',
    name: 'Ocean',
    swatch: '#3B82F6',
    accent: '#F5C451',
    light: {
      ...lightPalette,
      bg: '#F2F5FA',
      surfaceAlt: '#E6EEF9',
      border: '#D4DFEE',
      heroBg: '#122C59',
      heroBorder: '#1E4484',
      heroMuted: '#BDD2F5',
      text: '#0F1C33',
      muted: '#52637F',
      primary: '#1D4ED8',
      primaryText: '#FFFFFF',
      secondaryBg: '#E3ECFB',
      secondaryText: '#1E3A8A',
      parBg: '#E6EEF9',
      parText: '#1E3A8A',
      parBorder: '#C3D6F3',
    },
    dark: {
      ...darkPalette,
      bg: '#0A0F1A',
      surface: '#11192B',
      surfaceAlt: '#18233A',
      border: '#243352',
      heroBg: '#102447',
      heroBorder: '#234680',
      heroMuted: '#9FBCE8',
      text: '#EEF3FC',
      muted: '#8DA0BF',
      primary: '#3B82F6',
      primaryText: '#FFFFFF',
      secondaryBg: '#1A2942',
      secondaryText: '#DBEAFE',
      parBg: '#18253C',
      parText: '#E2ECFC',
      parBorder: '#293D61',
      tabBg: '#0D1422',
    },
  },
  {
    id: 'sunset',
    name: 'Ember',
    swatch: '#F97316',
    accent: '#F5C451',
    light: {
      ...lightPalette,
      bg: '#FAF5F2',
      surfaceAlt: '#F5EAE3',
      border: '#E8D8CE',
      heroBg: '#4A1F10',
      heroBorder: '#73311A',
      heroMuted: '#F3C8B5',
      text: '#26140D',
      muted: '#73584C',
      primary: '#C2410C',
      primaryText: '#FFFFFF',
      secondaryBg: '#FBECE3',
      secondaryText: '#7C2D12',
      parBg: '#F4EAE4',
      parText: '#5C2B17',
      parBorder: '#E5CFC2',
    },
    dark: {
      ...darkPalette,
      bg: '#120D0B',
      surface: '#1D1512',
      surfaceAlt: '#291E19',
      border: '#3C2C24',
      heroBg: '#3A1D12',
      heroBorder: '#6B321C',
      heroMuted: '#E4B39D',
      text: '#F7EFEA',
      muted: '#AE9488',
      primary: '#F97316',
      primaryText: '#1A0B03',
      secondaryBg: '#2C1F19',
      secondaryText: '#FFEDD5',
      parBg: '#271E19',
      parText: '#F2E6DF',
      parBorder: '#433229',
      tabBg: '#17100D',
    },
  },
  {
    id: 'violet',
    name: 'Dusk',
    swatch: '#8B5CF6',
    accent: '#F5C451',
    light: {
      ...lightPalette,
      bg: '#F6F4FA',
      surfaceAlt: '#EEE9F8',
      border: '#DFD7F0',
      heroBg: '#2B1D54',
      heroBorder: '#452E82',
      heroMuted: '#C9BDF0',
      text: '#1A1330',
      muted: '#645A7F',
      primary: '#6D28D9',
      primaryText: '#FFFFFF',
      secondaryBg: '#EDE6FC',
      secondaryText: '#4C1D95',
      parBg: '#ECE8F7',
      parText: '#3B256B',
      parBorder: '#D4C8EE',
    },
    dark: {
      ...darkPalette,
      bg: '#0E0B16',
      surface: '#171324',
      surfaceAlt: '#221C34',
      border: '#322A4D',
      heroBg: '#231847',
      heroBorder: '#402C7A',
      heroMuted: '#BCB0E3',
      text: '#F2EFFA',
      muted: '#9D93B8',
      primary: '#8B5CF6',
      primaryText: '#FFFFFF',
      secondaryBg: '#241D3A',
      secondaryText: '#EDE9FE',
      parBg: '#211C33',
      parText: '#EAE5F7',
      parBorder: '#372E54',
      tabBg: '#120E1C',
    },
  },
  {
    id: 'canyon',
    name: 'Teal',
    swatch: '#06B6D4',
    accent: '#F59E0B',
    light: {
      ...lightPalette,
      bg: '#F2F7F8',
      surfaceAlt: '#E4F1F4',
      border: '#CFE2E7',
      heroBg: '#0E3A45',
      heroBorder: '#185868',
      heroMuted: '#B3D9E2',
      text: '#0E242A',
      muted: '#4D6A73',
      primary: '#0E7490',
      primaryText: '#FFFFFF',
      secondaryBg: '#E0F2F6',
      secondaryText: '#155E75',
      parBg: '#E5F1F4',
      parText: '#164E63',
      parBorder: '#C0DCE3',
    },
    dark: {
      ...darkPalette,
      bg: '#091316',
      surface: '#101F24',
      surfaceAlt: '#182D34',
      border: '#233F49',
      heroBg: '#0F2E36',
      heroBorder: '#1D5260',
      heroMuted: '#99C7D4',
      text: '#ECF6F8',
      muted: '#86A7B2',
      primary: '#06B6D4',
      primaryText: '#04181D',
      secondaryBg: '#162E35',
      secondaryText: '#CFFAFE',
      parBg: '#162B32',
      parText: '#E2F2F5',
      parBorder: '#284853',
      tabBg: '#0C181C',
    },
  },
  {
    id: 'mono',
    name: 'Carbon',
    swatch: '#52525B',
    accent: '#F5C451',
    light: {
      ...lightPalette,
      bg: '#F4F4F5',
      surfaceAlt: '#E8E8EC',
      border: '#D4D4DC',
      heroBg: '#18181B',
      heroBorder: '#32323A',
      heroMuted: '#BDBDC6',
      text: '#111113',
      muted: '#5D5D66',
      primary: '#18181B',
      primaryText: '#FFFFFF',
      secondaryBg: '#E4E4E7',
      secondaryText: '#18181B',
      parBg: '#E7E7EB',
      parText: '#27272A',
      parBorder: '#CFCFD7',
    },
    dark: {
      ...darkPalette,
      bg: '#09090B',
      surface: '#141417',
      surfaceAlt: '#1E1E22',
      border: '#2E2E34',
      heroBg: '#1B1B20',
      heroBorder: '#383842',
      heroMuted: '#A8A8B3',
      text: '#F4F4F5',
      muted: '#94949F',
      primary: '#F4F4F5',
      primaryText: '#09090B',
      secondaryBg: '#242429',
      secondaryText: '#E4E4E7',
      parBg: '#1F1F24',
      parText: '#E4E4E7',
      parBorder: '#34343D',
      tabBg: '#0E0E11',
    },
  },
];

type ThemeContextValue = {
  colors: ThemeColors;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  cyclePreference: () => void;
  colorTheme: ColorThemeId;
  setColorTheme: (id: ColorThemeId) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  colors: lightPalette,
  preference: 'system',
  setPreference: () => undefined,
  cyclePreference: () => undefined,
  colorTheme: 'forest',
  setColorTheme: () => undefined,
});

export function ThemeProvider({
  preference,
  setPreference,
  colorTheme = 'forest',
  setColorTheme = () => undefined,
  children,
}: {
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  colorTheme?: ColorThemeId;
  setColorTheme?: (id: ColorThemeId) => void;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const value = useMemo<ThemeContextValue>(() => {
    const resolvedDark =
      preference === 'dark' || (preference === 'system' && systemScheme === 'dark');
    const selectedTheme =
      COLOR_THEMES.find((t) => t.id === colorTheme) ?? COLOR_THEMES[0]!;
    const cyclePreference = () => {
      const next: ThemePreference =
        preference === 'system' ? 'dark' : preference === 'dark' ? 'light' : 'system';
      setPreference(next);
    };
    return {
      colors: resolvedDark ? selectedTheme.dark : selectedTheme.light,
      preference,
      setPreference,
      cyclePreference,
      colorTheme,
      setColorTheme,
    };
  }, [preference, setPreference, colorTheme, setColorTheme, systemScheme]);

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
              adjustsFontSizeToFit
              minimumFontScale={0.78}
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
    flex: { flex: 1, minWidth: 0 },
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
    rowBetween: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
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
    maxWidth: '100%',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonCompact: {
    minHeight: 38,
    paddingVertical: 8,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  buttonText: { fontWeight: '700', fontSize: 14, textAlign: 'center', flexShrink: 1 },
  buttonTextCompact: { fontSize: 13 },
  chip: {
    minHeight: 38,
    maxWidth: '100%',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  segmentTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  segmentItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  segmentText: { fontSize: 13 },
  dim: { opacity: 0.42 },
});
