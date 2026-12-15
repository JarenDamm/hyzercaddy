import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  isCombinationPlayable,
  playableCombinationsForHole,
  resolveCombinationPar,
  type Course,
} from '../course';
import {
  createLayoutFromCourse,
  inspectLayoutAgainstCourse,
  type LayoutHoleEntry,
  type PredefinedLayout,
} from '../layout';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  course: Course;
  initialLayout: PredefinedLayout;
  isNew: boolean;
  newId: () => string;
  rng?: () => number;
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
  rng = Math.random,
  busy,
  locked,
  onSaveLayout,
  onDeleteLayout,
  onBack,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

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
    const firstPlayable = playableCombinationsForHole(hole)[0];
    if (!firstPlayable) return;
    updateLayout((current) => ({
      ...current,
      holes: [
        ...current.holes,
        {
          id: newId(),
          holeId: hole.id,
          teeId: firstPlayable.tee.id,
          basketId: firstPlayable.basket.id,
        },
      ],
    }));
  }

  function applyPreset(preset: 'first' | 'last' | 'random') {
    const fresh = createLayoutFromCourse(course, layout.name, preset, newId, new Date(), rng);
    setLayout((current) => ({
      ...current,
      holes: fresh.holes,
      updatedAt: new Date().toISOString(),
    }));
  }

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>
          {inspection.needsRepair
            ? 'REPAIR PERSONAL LAYOUT'
            : isNew
              ? 'NEW PERSONAL LAYOUT'
              : 'EDIT PERSONAL LAYOUT'}
        </Text>
        <Text style={shared.heroTitle}>{layout.name.trim() || 'Untitled layout'}</Text>
        <Text style={shared.heroBody}>
          {course.name} · {layout.holes.length} {layout.holes.length === 1 ? 'hole' : 'holes'}
        </Text>
      </View>

      {inspection.needsRepair && (
        <View style={shared.errorBox} accessibilityLiveRegion="polite">
          <Text style={shared.error}>
            This layout references {inspection.brokenEntries.length} removed{' '}
            {inspection.brokenEntries.length === 1 ? 'item' : 'items'} from {course.name}. Select a
            replacement tee/basket or remove affected holes before starting a round.
          </Text>
        </View>
      )}

      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Layout name</Text>
        <TextInput
          accessibilityLabel="Layout name"
          placeholder="e.g. Shorts to Shorts, Quick 9"
          placeholderTextColor={colors.muted}
          value={layout.name}
          editable={!locked}
          style={shared.input}
          onChangeText={(name) => updateLayout((current) => ({ ...current, name }))}
        />
        <View style={shared.wrapRow}>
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
          <Chip
            label="Randomize all"
            accessibilityLabel="Randomize all layout holes"
            disabled={locked}
            onPress={() => applyPreset('random')}
          />
        </View>
      </View>

      {layout.holes.length === 0 ? (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No holes in this layout</Text>
          <Text style={shared.body}>
            An empty layout cannot start a round. Add holes below or choose a quick preset above.
          </Text>
        </View>
      ) : (
        layout.holes.map((entry, idx) => {
          const hole = holeMap.get(entry.holeId);
          const broken = inspection.brokenEntries.find((b) => b.entryId === entry.id);

          if (!hole) {
            return (
              <View key={entry.id} style={[shared.card, { borderColor: colors.danger }]}>
                <Text style={shared.error}>
                  Entry {idx + 1}: This hole was removed from {course.name}.
                </Text>
                <Action
                  label={`Remove missing hole ${idx + 1}`}
                  variant="danger"
                  compact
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
            <View
              key={entry.id}
              style={[shared.card, broken && { borderColor: colors.danger }]}
            >
              <View style={shared.rowBetween}>
                <View style={shared.flex}>
                  <Text style={shared.eyebrow}>
                    HOLE {hole.number}
                    {broken ? ' · NEEDS REPAIR' : ''}
                  </Text>
                  <Text style={[styles.holeTitle, { color: colors.text }]}>
                    {hole.label.trim() || `Hole ${hole.number}`}
                  </Text>
                </View>
                <View style={[styles.parChip, { backgroundColor: colors.accent }]}>
                  <Text style={[styles.parChipText, { color: colors.accentText }]}>
                    Par {resolvedPar}
                  </Text>
                </View>
              </View>

              {broken?.unplayableCombination && (
                <Text style={shared.error}>
                  This tee → basket combination is marked unplayable on the course. Pick a playable
                  combo below.
                </Text>
              )}
              {broken?.missingTee && (
                <Text style={shared.error}>Previous tee was removed. Pick a replacement below.</Text>
              )}
              <Text style={[styles.subLabel, { color: colors.muted }]}>Tee</Text>
              <View style={shared.wrapRow}>
                {hole.tees.map((tee) => {
                  const playableBaskets = hole.baskets.filter((b) =>
                    isCombinationPlayable(hole, tee.id, b.id),
                  );
                  const teeDisabled = locked || playableBaskets.length === 0;
                  return (
                    <Chip
                      key={tee.id}
                      label={`Hole ${hole.number} Tee ${tee.label}${playableBaskets.length === 0 ? ' (unplayable)' : ''}`}
                      selected={entry.teeId === tee.id}
                      disabled={teeDisabled}
                      onPress={() => {
                        const nextBasketId = isCombinationPlayable(hole, tee.id, entry.basketId)
                          ? entry.basketId
                          : playableBaskets[0]?.id ?? entry.basketId;
                        updateEntry(entry.id, { teeId: tee.id, basketId: nextBasketId });
                      }}
                    />
                  );
                })}
              </View>

              {broken?.missingBasket && (
                <Text style={shared.error}>
                  Previous basket position was removed. Pick a replacement below.
                </Text>
              )}
              <Text style={[styles.subLabel, { color: colors.muted }]}>Basket position</Text>
              <View style={shared.wrapRow}>
                {hole.baskets.map((basket) => {
                  const playable = isCombinationPlayable(hole, entry.teeId, basket.id);
                  return (
                    <Chip
                      key={basket.id}
                      label={`Hole ${hole.number} Basket ${basket.label}${!playable ? ' (unplayable)' : ''}`}
                      selected={entry.basketId === basket.id}
                      disabled={locked || !playable}
                      onPress={() => updateEntry(entry.id, { basketId: basket.id })}
                    />
                  );
                })}
              </View>

              <Action
                label={`Remove Hole ${hole.number} from layout`}
                variant="ghost"
                compact
                disabled={locked}
                onPress={() => removeEntry(entry.id)}
              />
            </View>
          );
        })
      )}

      {excludedHoles.length > 0 && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Add holes back</Text>
          <View style={shared.wrapRow}>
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

      <View style={shared.card}>
        {!inspection.canStart && (
          <Text style={shared.caption}>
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
        <Action label="Back to home" variant="ghost" compact disabled={locked} onPress={onBack} />
        {!isNew && onDeleteLayout && !confirmDelete && (
          <Action
            label="Delete layout"
            variant="danger"
            compact
            disabled={locked}
            onPress={() => setConfirmDelete(true)}
          />
        )}
        {confirmDelete && onDeleteLayout && (
          <View style={shared.errorBox}>
            <Text style={shared.error}>
              Delete “{layout.name || 'Untitled layout'}”? Existing saved rounds keep their snapshots.
            </Text>
            <View style={shared.row}>
              <View style={shared.flex}>
                <Action
                  label="Confirm delete layout"
                  variant="danger"
                  compact
                  disabled={locked}
                  onPress={() => onDeleteLayout(layout.id)}
                />
              </View>
              <View style={shared.flex}>
                <Action
                  label="Cancel"
                  variant="secondary"
                  compact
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
  holeTitle: { fontSize: 17, fontWeight: '700' },
  parChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9 },
  parChipText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subLabel: { fontSize: 12, fontWeight: '700' },
});
