import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Course } from '../course';
import { inspectLayoutAgainstCourse, type PredefinedLayout } from '../layout';
import type { RoundMode } from '../round';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Selection =
  | { kind: 'random' }
  | { kind: 'fixed' }
  | { kind: 'layout'; layout: PredefinedLayout };

type Props = {
  course: Course;
  layouts: PredefinedLayout[];
  recentPlayers: string[];
  hasActiveRound: boolean;
  busy: boolean;
  locked: boolean;
  onStartMode: (names: string[], mode: RoundMode) => void;
  onStartLayout: (names: string[], layout: PredefinedLayout) => void;
  onRepairLayout: (layout: PredefinedLayout) => void;
  onCancel: () => void;
};

export function RoundSetupScreen({
  course,
  layouts,
  recentPlayers,
  hasActiveRound,
  busy,
  locked,
  onStartMode,
  onStartLayout,
  onRepairLayout,
  onCancel,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [selection, setSelection] = useState<Selection>({ kind: 'random' });
  const [names, setNames] = useState(['']);
  const [formError, setFormError] = useState('');

  const selectedLayoutInspection =
    selection.kind === 'layout' ? inspectLayoutAgainstCourse(selection.layout, course) : null;

  function handleStart() {
    if (!names.length || names.some((n) => !n.trim())) {
      setFormError('Enter a name for every player.');
      return;
    }
    if (selection.kind === 'layout') {
      if (!selectedLayoutInspection?.canStart) {
        setFormError('Repair this layout before starting a round.');
        return;
      }
      setFormError('');
      onStartLayout(names, selection.layout);
      return;
    }
    setFormError('');
    onStartMode(names, selection.kind);
  }

  const startLabel = busy
    ? 'Saving round…'
    : selection.kind === 'random'
      ? 'Start randomized round'
      : selection.kind === 'fixed'
        ? 'Start fixed round'
        : `Start ${selection.layout.name}`;

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>START ROUND</Text>
        <Text style={shared.heroTitle}>{course.name}</Text>
        <Text style={shared.heroBody}>{course.holes.length} holes · Ready offline</Text>
      </View>

      {hasActiveRound && (
        <View style={shared.noteBox}>
          <Text style={shared.noteTitle}>ACTIVE ROUND IN PROGRESS</Text>
          <Text style={shared.noteText}>
            Finish your current round first if you want it saved in Round History.
          </Text>
        </View>
      )}

      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Mode</Text>
        <SegmentedControl<'random' | 'fixed'>
          options={[
            { value: 'random', label: 'Randomize each hole' },
            { value: 'fixed', label: 'Fixed layout' },
          ]}
          value={selection.kind === 'fixed' ? 'fixed' : 'random'}
          disabled={locked}
          onChange={(kind) => setSelection({ kind })}
        />

        {layouts.length > 0 && (
          <>
            <Text style={shared.caption}>Or play a saved personal layout:</Text>
            <View style={shared.wrapRow}>
              {layouts.map((layout) => {
                const inspection = inspectLayoutAgainstCourse(layout, course);
                const selected = selection.kind === 'layout' && selection.layout.id === layout.id;
                return (
                  <Chip
                    key={layout.id}
                    label={inspection.needsRepair ? `${layout.name} (Needs repair)` : layout.name}
                    selected={selected}
                    disabled={locked}
                    onPress={() => setSelection({ kind: 'layout', layout })}
                  />
                );
              })}
            </View>
          </>
        )}

        {selection.kind === 'layout' && selectedLayoutInspection && !selectedLayoutInspection.canStart && (
          <View style={shared.errorBox}>
            <Text style={shared.error}>
              {selectedLayoutInspection.isEmpty
                ? 'This layout has no holes and cannot start a round.'
                : 'This layout references removed course tees, baskets, or holes and must be repaired first.'}
            </Text>
            <Action
              label="Repair layout"
              variant="amber"
              compact
              disabled={locked}
              onPress={() => onRepairLayout(selection.layout)}
            />
          </View>
        )}
      </View>

      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Players</Text>
        {recentPlayers.length > 0 && (
          <View style={styles.recentWrap}>
            <Text style={shared.caption}>Recent crew (tap to add):</Text>
            <View style={shared.wrapRow}>
              {recentPlayers.map((recent) => {
                const lower = recent.toLowerCase();
                const alreadyAdded = names.some((n) => n.trim().toLowerCase() === lower);
                return (
                  <Chip
                    key={recent}
                    label={`Quick add ${recent}`}
                    selected={alreadyAdded}
                    disabled={locked}
                    onPress={() => {
                      setFormError('');
                      setNames((current) => {
                        if (alreadyAdded) {
                          const filtered = current.filter(
                            (n) => n.trim().toLowerCase() !== lower,
                          );
                          return filtered.length ? filtered : [''];
                        }
                        const emptyIdx = current.findIndex((n) => !n.trim());
                        if (emptyIdx >= 0) {
                          return current.map((n, i) => (i === emptyIdx ? recent : n));
                        }
                        return [...current, recent];
                      });
                    }}
                  />
                );
              })}
            </View>
          </View>
        )}
        {names.map((name, index) => (
          <View style={styles.nameRow} key={index}>
            <TextInput
              accessibilityLabel={`Player ${index + 1} name`}
              placeholder={`Player ${index + 1}`}
              placeholderTextColor={colors.muted}
              value={name}
              editable={!locked}
              autoCapitalize="words"
              style={shared.input}
              onChangeText={(value) =>
                setNames((current) => current.map((item, i) => (i === index ? value : item)))
              }
            />
            {names.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove player ${index + 1}`}
                disabled={locked}
                onPress={() => setNames((current) => current.filter((_, i) => i !== index))}
                style={styles.remove}
              >
                <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
              </Pressable>
            )}
          </View>
        ))}
        <Action
          label="Add player"
          variant="secondary"
          compact
          disabled={locked}
          onPress={() => setNames((current) => [...current, ''])}
        />
        {!!formError && (
          <Text accessibilityRole="alert" style={shared.error}>
            {formError}
          </Text>
        )}
        <Action
          label={startLabel}
          disabled={locked || (selection.kind === 'layout' && !selectedLayoutInspection?.canStart)}
          onPress={handleStart}
        />
        <Action label="Back to courses" variant="ghost" compact disabled={locked} onPress={onCancel} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  recentWrap: { gap: 6 },
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  remove: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 25 },
});
