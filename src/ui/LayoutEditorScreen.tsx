import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { resolveCombinationPar, type Course } from '../course';
import {
  createLayoutFromCourse,
  inspectLayoutAgainstCourse,
  type LayoutHoleEntry,
  type PredefinedLayout,
} from '../layout';
import { Action, Chip, colors, sharedStyles } from './theme';

type Props = {
  course: Course;
  initialLayout: PredefinedLayout;
  isNew: boolean;
  newId: () => string;
  busy: boolean;
  locked: boolean;
  onSaveLayout: (layout: PredefinedLayout) => void;
  onDeleteLayout?: (layoutId: string) => void;
  onBack: () => void;
};

export function LayoutEditorScreen({
  course,
  initialLayout,
  isNew,
  newId,
  busy,
  locked,
  onSaveLayout,
  onDeleteLayout,
  onBack,
}: Props) {
  const [layout, setLayout] = useState<PredefinedLayout>(initialLayout);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const inspection = inspectLayoutAgainstCourse(layout, course);
  const holeMap = new Map(course.holes.map((hole) => [hole.id, hole]));
  const includedHoleIds = new Set(layout.holes.map((entry) => entry.holeId));
  const excludedHoles = course.holes.filter((hole) => !includedHoleIds.has(hole.id));

  function updateLayout(updater: (current: PredefinedLayout) => PredefinedLayout) {
    setLayout((current) => ({
      ...updater(current),
      updatedAt: new Date().toISOString(),
    }));
  }

  function updateEntry(entryId: string, patch: Partial<Pick<LayoutHoleEntry, 'teeId' | 'basketId'>>) {
    updateLayout((current) => ({
      ...current,
      holes: current.holes.map((entry) =>
        entry.id === entryId ? { ...entry, ...patch } : entry,
      ),
    }));
  }

  function removeEntry(entryId: string) {
    updateLayout((current) => ({
      ...current,
      holes: current.holes.filter((entry) => entry.id !== entryId),
    }));
  }

  function addCourseHole(holeId: string) {
    const hole = holeMap.get(holeId);
    if (!hole || !hole.tees.length || !hole.baskets.length) return;
    updateLayout((current) => ({
      ...current,
      holes: [
        ...current.holes,
        {
          id: newId(),
          holeId: hole.id,
          teeId: hole.tees[0]!.id,
          basketId: hole.baskets[0]!.id,
        },
      ],
    }));
  }

  function applyPreset(preset: 'first' | 'last') {
    const fresh = createLayoutFromCourse(course, layout.name, preset, newId);
    setLayout((current) => ({
      ...current,
      holes: fresh.holes,
      updatedAt: new Date().toISOString(),
    }));
  }

  return (
    <>
      <View style={sharedStyles.hero}>
        <Text style={sharedStyles.heroTag}>
          {inspection.needsRepair
            ? 'REPAIR PERSONAL LAYOUT'
            : isNew
              ? 'NEW PERSONAL LAYOUT'
              : 'EDIT PERSONAL LAYOUT'}
        </Text>
        <Text style={sharedStyles.heroTitle}>{layout.name.trim() || 'Untitled layout'}</Text>
        <Text style={sharedStyles.heroBody}>
          {course.name} · {layout.holes.length} {layout.holes.length === 1 ? 'hole' : 'holes'}
        </Text>
      </View>

      {inspection.needsRepair && (
        <View style={sharedStyles.errorBox} accessibilityLiveRegion="polite">
          <Text style={sharedStyles.error}>
            This layout references {inspection.brokenEntries.length} removed{' '}
            {inspection.brokenEntries.length === 1 ? 'item' : 'items'} from {course.name}. Select a
            replacement tee/basket or remove affected holes before starting a round.
          </Text>
        </View>
      )}

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Layout name</Text>
        <TextInput
          accessibilityLabel="Layout name"
          placeholder="e.g. Shorts to Shorts, Quick 9"
          placeholderTextColor={colors.muted}
          value={layout.name}
          editable={!locked}
          style={sharedStyles.input}
          onChangeText={(name) => updateLayout((current) => ({ ...current, name }))}
        />
        <View style={sharedStyles.wrapRow}>
          <Chip
            label="All first tees & baskets"
            disabled={locked}
            onPress={() => applyPreset('first')}
          />
          <Chip
            label="All last tees & baskets"
            disabled={locked}
            onPress={() => applyPreset('last')}
          />
        </View>
      </View>

      {layout.holes.length === 0 ? (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>No holes in this layout</Text>
          <Text style={sharedStyles.body}>
            An empty layout cannot start a round. Add holes below or choose a quick preset above.
          </Text>
        </View>
      ) : (
        layout.holes.map((entry, idx) => {
          const hole = holeMap.get(entry.holeId);
          const broken = inspection.brokenEntries.find((b) => b.entryId === entry.id);

          if (!hole) {
            return (
              <View key={entry.id} style={[sharedStyles.card, styles.brokenCard]}>
                <Text style={sharedStyles.error}>
                  Entry {idx + 1}: This hole was removed from {course.name}.
                </Text>
                <Action
                  label={`Remove missing hole ${idx + 1}`}
                  variant="danger"
                  disabled={locked}
                  onPress={() => removeEntry(entry.id)}
                />
              </View>
            );
          }

          const resolvedPar =
            !broken?.missingTee && !broken?.missingBasket
              ? resolveCombinationPar(hole, entry.teeId, entry.basketId)
              : hole.defaultPar;

          return (
            <View key={entry.id} style={[sharedStyles.card, broken && styles.brokenCard]}>
              <View style={sharedStyles.rowBetween}>
                <View style={sharedStyles.flex}>
                  <Text style={sharedStyles.eyebrow}>
                    HOLE {hole.number}
                    {broken ? ' · NEEDS REPAIR' : ''}
                  </Text>
                  <Text style={styles.holeTitle}>{hole.label.trim() || `Hole ${hole.number}`}</Text>
                </View>
                <Text style={styles.parChip}>Par {resolvedPar}</Text>
              </View>

              {broken?.missingTee && (
                <Text style={sharedStyles.error}>
                  Previous tee was removed. Pick a replacement tee below.
                </Text>
              )}
              <Text style={styles.subLabel}>Tee</Text>
              <View style={sharedStyles.wrapRow}>
                {hole.tees.map((tee) => (
                  <Chip
                    key={tee.id}
                    label={`Hole ${hole.number} Tee ${tee.label}`}
                    selected={entry.teeId === tee.id}
                    disabled={locked}
                    onPress={() => updateEntry(entry.id, { teeId: tee.id })}
                  />
                ))}
              </View>

              {broken?.missingBasket && (
                <Text style={sharedStyles.error}>
                  Previous basket position was removed. Pick a replacement basket below.
                </Text>
              )}
              <Text style={styles.subLabel}>Basket position</Text>
              <View style={sharedStyles.wrapRow}>
                {hole.baskets.map((basket) => (
                  <Chip
                    key={basket.id}
                    label={`Hole ${hole.number} Basket ${basket.label}`}
                    selected={entry.basketId === basket.id}
                    disabled={locked}
                    onPress={() => updateEntry(entry.id, { basketId: basket.id })}
                  />
                ))}
              </View>

              <Action
                label={`Remove Hole ${hole.number} from layout`}
                variant="secondary"
                disabled={locked}
                onPress={() => removeEntry(entry.id)}
              />
            </View>
          );
        })
      )}

      {excludedHoles.length > 0 && (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Add holes back</Text>
          <View style={sharedStyles.wrapRow}>
            {excludedHoles.map((hole) => (
              <Chip
                key={hole.id}
                label={`+ Hole ${hole.number}`}
                disabled={locked}
                onPress={() => addCourseHole(hole.id)}
              />
            ))}
          </View>
        </View>
      )}

      <View style={sharedStyles.card}>
        {!inspection.canStart && (
          <Text style={sharedStyles.caption}>
            {inspection.missingName ? 'Enter a layout name. ' : ''}
            {inspection.isEmpty ? 'Add at least one hole. ' : ''}
            {inspection.needsRepair ? 'Repair all highlighted holes before starting a round.' : ''}
          </Text>
        )}
        <Action
          label={busy ? 'Saving…' : 'Save layout'}
          disabled={locked || inspection.missingName}
          onPress={() => onSaveLayout(layout)}
        />
        <Action label="Back to home" variant="secondary" disabled={locked} onPress={onBack} />
        {!isNew && onDeleteLayout && !confirmDelete && (
          <Action
            label="Delete layout"
            variant="danger"
            disabled={locked}
            onPress={() => setConfirmDelete(true)}
          />
        )}
        {confirmDelete && onDeleteLayout && (
          <View style={sharedStyles.errorBox}>
            <Text style={sharedStyles.error}>
              Delete “{layout.name || 'Untitled layout'}”? Existing saved rounds keep their own snapshots.
            </Text>
            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label="Confirm delete layout"
                  variant="danger"
                  disabled={locked}
                  onPress={() => onDeleteLayout(layout.id)}
                />
              </View>
              <View style={sharedStyles.flex}>
                <Action
                  label="Cancel"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => setConfirmDelete(false)}
                />
              </View>
            </View>
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  brokenCard: { borderWidth: 1.5, borderColor: colors.danger },
  holeTitle: { fontSize: 18, fontWeight: '700', color: colors.forest },
  parChip: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.forest,
    backgroundColor: colors.amber,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    overflow: 'hidden',
  },
  subLabel: { fontSize: 13, fontWeight: '700', color: colors.muted },
});
