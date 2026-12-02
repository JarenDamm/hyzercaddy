import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Course } from '../course';
import type { RoundMode } from '../round';
import { Action, Chip, colors, sharedStyles } from './theme';

type Props = {
  course: Course;
  hasActiveRound: boolean;
  busy: boolean;
  locked: boolean;
  onStart: (names: string[], mode: RoundMode) => void;
  onCancel: () => void;
};

export function RoundSetupScreen({
  course,
  hasActiveRound,
  busy,
  locked,
  onStart,
  onCancel,
}: Props) {
  const [mode, setMode] = useState<RoundMode>('random');
  const [names, setNames] = useState(['']);
  const [formError, setFormError] = useState('');

  function handleStart() {
    if (!names.length || names.some((n) => !n.trim())) {
      setFormError('Enter a name for every player.');
      return;
    }
    setFormError('');
    onStart(names, mode);
  }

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
        <Text style={sharedStyles.sectionTitle}>Round mode</Text>
        <Text style={sharedStyles.caption}>
          Randomize draws an equal-odds tee and available basket on each hole as you reach it.
        </Text>
        <View style={sharedStyles.wrapRow}>
          <Chip
            label="Randomize each hole"
            selected={mode === 'random'}
            disabled={locked}
            onPress={() => setMode('random')}
          />
          <Chip
            label="Fixed layout"
            selected={mode === 'fixed'}
            disabled={locked}
            onPress={() => setMode('fixed')}
          />
        </View>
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
          label={busy ? 'Saving round…' : mode === 'random' ? 'Start randomized round' : 'Start fixed round'}
          disabled={locked}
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
