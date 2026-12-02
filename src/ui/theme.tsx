import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

export const colors = {
  forest: '#173E32',
  leaf: '#38654E',
  sage: '#E2EADB',
  cream: '#F4F2E9',
  white: '#FFFFFF',
  ink: '#233B32',
  muted: '#56665E',
  line: '#D6DDD3',
  amber: '#F6CA79',
  amberSoft: '#FDF3DC',
  amberInk: '#6E4A08',
  danger: '#9D2D20',
  dangerSoft: '#FDEBE5',
};

export function Action({
  label,
  onPress,
  disabled = false,
  variant = 'primary',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'amber' | 'danger';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        sharedStyles.button,
        variant === 'secondary' && sharedStyles.secondary,
        variant === 'amber' && sharedStyles.amberButton,
        variant === 'danger' && sharedStyles.dangerButton,
        (disabled || pressed) && sharedStyles.dim,
      ]}
    >
      <Text
        style={[
          sharedStyles.buttonText,
          variant === 'secondary' && sharedStyles.secondaryText,
          variant === 'amber' && sharedStyles.amberButtonText,
          variant === 'danger' && sharedStyles.dangerButtonText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected = false,
  disabled = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        sharedStyles.chip,
        selected && sharedStyles.chipSelected,
        (disabled || pressed) && sharedStyles.dim,
      ]}
    >
      <Text style={[sharedStyles.chipText, selected && sharedStyles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

export const sharedStyles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream },
  flex: { flex: 1 },
  page: { padding: 20, gap: 16, maxWidth: 680, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center', padding: 28, gap: 20 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 4,
  },
  brand: { fontSize: 23, fontWeight: '800', color: colors.forest },
  brandDot: { color: colors.leaf },
  badge: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.forest,
    backgroundColor: colors.sage,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 20,
    letterSpacing: 1,
    overflow: 'hidden',
  },
  eyebrow: { fontSize: 11, fontWeight: '800', color: colors.leaf, letterSpacing: 1.5 },
  title: { fontSize: 30, fontWeight: '800', color: colors.forest, letterSpacing: -0.8, lineHeight: 36 },
  body: { fontSize: 15, color: colors.muted, lineHeight: 22 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  hero: { backgroundColor: colors.forest, borderRadius: 22, padding: 22, gap: 10 },
  heroTag: { fontSize: 10, color: colors.amber, fontWeight: '800', letterSpacing: 1.2 },
  heroTitle: { fontSize: 24, color: colors.white, fontWeight: '700' },
  heroBody: { color: '#DFE8DE', fontSize: 14, lineHeight: 21 },
  heroRule: { height: 1, backgroundColor: '#4E6A5B', marginVertical: 4 },
  card: { backgroundColor: colors.white, borderRadius: 20, padding: 18, gap: 12 },
  sectionTitle: { color: colors.ink, fontSize: 19, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    minHeight: 48,
    paddingVertical: 13,
    paddingHorizontal: 16,
    backgroundColor: colors.forest,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  secondary: { backgroundColor: '#E9EEE5' },
  secondaryText: { color: colors.forest },
  amberButton: { backgroundColor: colors.amber },
  amberButtonText: { color: colors.forest },
  dangerButton: { backgroundColor: colors.dangerSoft },
  dangerButtonText: { color: colors.danger },
  dim: { opacity: 0.45 },
  input: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: colors.ink,
    fontSize: 16,
    backgroundColor: colors.white,
  },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipSelected: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  chipText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  chipTextSelected: { color: colors.white },
  errorBox: { gap: 10, padding: 14, borderRadius: 14, backgroundColor: colors.dangerSoft },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  noteBox: { padding: 12, borderRadius: 12, backgroundColor: colors.amberSoft, gap: 4 },
  noteTitle: { fontSize: 11, fontWeight: '800', color: colors.amberInk, letterSpacing: 1 },
  noteText: { fontSize: 14, color: colors.amberInk, lineHeight: 20 },
  footer: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    marginVertical: 12,
  },
});
