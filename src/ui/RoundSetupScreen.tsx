import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Course } from '../course';
import { inspectLayoutAgainstCourse, type PredefinedLayout } from '../layout';
import type { RoundMode } from '../round';
import { Action, Chip, colors, sharedStyles } from './theme';

type Selection =
  | { kind: 'random' }
  | { kind: 'fixed' }
  | { kind: 'layout'; layout: PredefinedLayout };

type Props = {
  course: Course;
  layouts: PredefinedLayout[];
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
  hasActiveRound,
  busy,
  locked,
  onStartMode,
  onStartLayout,
  onRepairLayout,
  onCancel,
}: Props) {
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
      <View style={sharedStyles.hero}>
        <Text style={sharedStyles.heroTag}>START ROUND</Text>
        <Text style={sharedStyles.heroTitle}>{course.name}</Text>
        <Text style={sharedStyles.heroBody}>
          {course.holes.length} holes · Ready offline
        </Text>
      </View>

      {hasActiveRound && (
        <View style={sharedStyles.noteBox}>
          <Text style={sharedStyles.noteTitle}>ACTIVE ROUND IN PROGRESS</Text>
          <Text style={sharedStyles.noteText}>
            Starting a new round keeps your previous round saved; finish it first if you want it in Round History.
          </Text>
        </View>
      )}

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Round mode &amp; layouts</Text>
        <Text style={sharedStyles.caption}>
          Randomize draws an equal-odds tee and available basket per hole, or pick a saved personal layout.
        </Text>
        <View style={sharedStyles.wrapRow}>
          <Chip
            label="Randomize each hole"
            selected={selection.kind === 'random'}
            disabled={locked}
            onPress={() => setSelection({ kind: 'random' })}
          />
          <Chip
            label="Fixed layout"
            selected={selection.kind === 'fixed'}
            disabled={locked}
            onPress={() => setSelection({ kind: 'fixed' })}
          />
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

        {selection.kind === 'layout' && selectedLayoutInspection && !selectedLayoutInspection.canStart && (
          <View style={sharedStyles.errorBox}>
            <Text style={sharedStyles.error}>
              {selectedLayoutInspection.isEmpty
                ? 'This layout has no holes and cannot start a round.'
                : 'This layout references removed course tees, baskets, or holes and must be repaired first.'}
            </Text>
            <Action
              label="Repair layout"
              variant="amber"
              disabled={locked}
              onPress={() => onRepairLayout(selection.layout)}
            />
          </View>
        )}
      </View>

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Who’s playing?</Text>
        <Text style={sharedStyles.body}>Add names. No accounts needed.</Text>
        {names.map((name, index) => (
          <View style={styles.nameRow} key={index}>
            <TextInput
              accessibilityLabel={`Player ${index + 1} name`}
              placeholder={`Player ${index + 1}`}
              placeholderTextColor={colors.muted}
              value={name}
              editable={!locked}
              autoCapitalize="words"
              style={sharedStyles.input}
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
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            )}
          </View>
        ))}
        <Action
          label="Add player"
          variant="secondary"
          disabled={locked}
          onPress={() => setNames((current) => [...current, ''])}
        />
        {!!formError && (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {formError}
          </Text>
        )}
        <Action
          label={startLabel}
          disabled={locked || (selection.kind === 'layout' && !selectedLayoutInspection?.canStart)}
          onPress={handleStart}
        />
        <Action label="Back to courses" variant="secondary" disabled={locked} onPress={onCancel} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  remove: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' },
  removeText: { color: colors.muted, fontSize: 27 },
});
