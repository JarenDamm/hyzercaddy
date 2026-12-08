import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  applyScorecardPreset,
  createDefaultScorecardLayoutPrefs,
  detectScorecardPreset,
  moveScorecardSection,
  SCORECARD_LAYOUT_PRESETS,
  SCORECARD_SECTION_META,
  type CollapsibleSectionVisibility,
  type ScorecardLayoutPrefs,
  type ScorecardSectionId,
} from '../scorecardLayout';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  visible: boolean;
  prefs: ScorecardLayoutPrefs;
  locked?: boolean;
  onChange: (next: ScorecardLayoutPrefs) => void;
  onClose: () => void;
};

const COLLAPSIBLE_OPTIONS: { value: CollapsibleSectionVisibility; label: string }[] = [
  { value: 'show', label: 'Show' },
  { value: 'collapsed', label: 'Collapsed' },
  { value: 'hide', label: 'Hide' },
];

export function ScorecardLayoutModal({ visible, prefs, locked = false, onChange, onClose }: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const activePreset = detectScorecardPreset(prefs);

  function update(patch: Partial<ScorecardLayoutPrefs>) {
    onChange({ ...prefs, ...patch });
  }

  function renderSectionControls(sectionId: ScorecardSectionId) {
    if (sectionId === 'target') {
      return (
        <View style={shared.wrapRow}>
          <Chip
            label={prefs.compactTarget ? 'Compact 1-row bar ✓' : 'Compact 1-row bar'}
            accessibilityLabel="Toggle compact hole target bar"
            selected={prefs.compactTarget}
            disabled={locked}
            onPress={() => update({ compactTarget: !prefs.compactTarget })}
          />
        </View>
      );
    }
    if (sectionId === 'scores') {
      return (
        <View style={shared.wrapRow}>
          <Chip
            label={prefs.showTeeOrder ? 'Tee Order bar ✓' : 'Tee Order bar'}
            accessibilityLabel="Toggle tee order honors bar"
            selected={prefs.showTeeOrder}
            disabled={locked}
            onPress={() => update({ showTeeOrder: !prefs.showTeeOrder })}
          />
        </View>
      );
    }
    if (sectionId === 'sideGames') {
      return (
        <View style={shared.wrapRow}>
          {(['show', 'hide'] as const).map((mode) => (
            <Chip
              key={mode}
              label={mode === 'show' ? 'Show' : 'Hide'}
              accessibilityLabel={`Side Games: ${mode === 'show' ? 'Show' : 'Hide'}`}
              selected={prefs.sideGames === mode}
              disabled={locked}
              onPress={() => update({ sideGames: mode })}
            />
          ))}
        </View>
      );
    }
    if (sectionId === 'caddyBook') {
      return (
        <View style={shared.wrapRow}>
          {COLLAPSIBLE_OPTIONS.map((opt) => (
            <Chip
              key={opt.value}
              label={opt.label}
              accessibilityLabel={`My Caddy Book: ${opt.label}`}
              selected={prefs.caddyBook === opt.value}
              disabled={locked}
              onPress={() => update({ caddyBook: opt.value })}
            />
          ))}
        </View>
      );
    }
    return (
      <View style={shared.wrapRow}>
        {COLLAPSIBLE_OPTIONS.map((opt) => (
          <Chip
            key={opt.value}
            label={opt.label}
            accessibilityLabel={`Hole Rules & OB: ${opt.label}`}
            selected={prefs.holeRules === opt.value}
            disabled={locked}
            onPress={() => update({ holeRules: opt.value })}
          />
        ))}
      </View>
    );
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.scrim }]}>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>SCORECARD LAYOUT</Text>
              <Text style={shared.sectionTitle}>Customize scoring screen</Text>
            </View>
            <Action label="Done" compact onPress={onClose} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <Text style={shared.caption}>Quick presets</Text>
            <View style={shared.wrapRow}>
              {SCORECARD_LAYOUT_PRESETS.map((preset) => (
                <Chip
                  key={preset.id}
                  label={preset.label}
                  accessibilityLabel={`Layout preset ${preset.label}`}
                  selected={activePreset === preset.id}
                  disabled={locked}
                  onPress={() => onChange(applyScorecardPreset(preset.id))}
                />
              ))}
            </View>
            {activePreset && (
              <Text style={shared.caption}>
                {SCORECARD_LAYOUT_PRESETS.find((p) => p.id === activePreset)?.summary}
              </Text>
            )}

            <View style={[styles.divider, { borderTopColor: colors.border }]} />
            <Text style={[styles.subHeading, { color: colors.text }]}>
              Card order &amp; visibility
            </Text>
            <Text style={shared.caption}>
              Use ↑ / ↓ to move cards up or down. Put Scorecard at the top for fastest scoring.
            </Text>

            {prefs.order.map((sectionId, idx) => {
              const meta = SCORECARD_SECTION_META[sectionId];
              const isFirst = idx === 0;
              const isLast = idx === prefs.order.length - 1;
              return (
                <View
                  key={sectionId}
                  style={[
                    styles.sectionRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <View style={shared.rowBetween}>
                    <View style={shared.flex}>
                      <Text style={[styles.sectionTitle, { color: colors.text }]}>
                        {idx + 1}. {meta.label}
                      </Text>
                      <Text style={shared.caption}>{meta.description}</Text>
                    </View>
                    <View style={styles.moveGroup}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${meta.label} up`}
                        accessibilityState={{ disabled: locked || isFirst }}
                        disabled={locked || isFirst}
                        onPress={() => onChange(moveScorecardSection(prefs, sectionId, -1))}
                        style={({ pressed }) => [
                          styles.moveBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                          (locked || isFirst || pressed) && shared.dim,
                        ]}
                      >
                        <Text style={[styles.moveText, { color: colors.text }]}>↑</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Move ${meta.label} down`}
                        accessibilityState={{ disabled: locked || isLast }}
                        disabled={locked || isLast}
                        onPress={() => onChange(moveScorecardSection(prefs, sectionId, 1))}
                        style={({ pressed }) => [
                          styles.moveBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                          (locked || isLast || pressed) && shared.dim,
                        ]}
                      >
                        <Text style={[styles.moveText, { color: colors.text }]}>↓</Text>
                      </Pressable>
                    </View>
                  </View>
                  {renderSectionControls(sectionId)}
                </View>
              );
            })}

            <Action
              label="Reset to default (Score First)"
              variant="ghost"
              compact
              disabled={locked}
              onPress={() => onChange(createDefaultScorecardLayoutPrefs())}
            />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 16,
    gap: 12,
    maxHeight: '88%',
  },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: 10, paddingBottom: 8 },
  divider: { borderTopWidth: 1, marginTop: 2, paddingTop: 2 },
  subHeading: { fontSize: 14, fontWeight: '800' },
  sectionRow: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: '800' },
  moveGroup: { flexDirection: 'row', gap: 6 },
  moveBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moveText: { fontSize: 15, fontWeight: '800' },
});
