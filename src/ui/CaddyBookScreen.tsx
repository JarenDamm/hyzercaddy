import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  formatFlightNumbers,
  getExactCaddyEntry,
  type CaddyBook,
  type Disc,
} from '../caddy';
import { comboKey, resolveCombinationPar, type Course } from '../course';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  course: Course;
  bag: Disc[];
  caddyBook: CaddyBook;
  locked: boolean;
  onSaveEntry: (
    courseId: string,
    holeId: string,
    targetKey: string,
    discIds: string[],
    note: string,
  ) => void;
  onGoToBag: () => void;
  onBack: () => void;
};

export function CaddyBookScreen({
  course,
  bag,
  caddyBook,
  locked,
  onSaveEntry,
  onGoToBag,
  onBack,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [holeIdx, setHoleIdx] = useState(0);
  const activeIdx = Math.min(holeIdx, Math.max(0, course.holes.length - 1));
  const hole = course.holes[activeIdx];

  const combos = useMemo(() => {
    if (!hole) return [];
    const list: { key: string; label: string; par: number }[] = [];
    for (const tee of hole.tees) {
      for (const basket of hole.baskets) {
        list.push({
          key: comboKey(tee.id, basket.id),
          label: `${tee.label} → ${basket.label}`,
          par: resolveCombinationPar(hole, tee.id, basket.id),
        });
      }
    }
    return list;
  }, [hole]);

  const [selectedTargetByHole, setSelectedTargetByHole] = useState<Record<string, string>>({});

  if (!hole) return null;

  const defaultTargetKey = combos[0]?.key ?? 'default';
  const targetKey = selectedTargetByHole[hole.id] ?? defaultTargetKey;
  const activeCombo = combos.find((c) => c.key === targetKey) ?? null;

  const entry = getExactCaddyEntry(caddyBook, course.id, hole.id, targetKey);
  const selectedDiscIds = entry?.discIds ?? [];
  const currentNote = entry?.note ?? '';

  function selectTarget(nextKey: string) {
    setSelectedTargetByHole((curr) => ({ ...curr, [hole!.id]: nextKey }));
  }

  function toggleDisc(discId: string) {
    const exists = selectedDiscIds.includes(discId);
    const nextIds = exists
      ? selectedDiscIds.filter((id) => id !== discId)
      : [...selectedDiscIds, discId];
    onSaveEntry(course.id, hole!.id, targetKey, nextIds, currentNote);
  }

  const holeEntries = caddyBook[course.id]?.[hole.id] ?? {};

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>MY CADDY BOOK · PRIVATE ON THIS DEVICE</Text>
        <Text style={shared.heroTitle}>{course.name}</Text>
        <Text style={shared.heroBody}>
          Pick discs from your bag and save personal shot notes for any Tee → Basket combo.
        </Text>
      </View>

      {/* Hole Strip */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <Text style={shared.sectionTitle}>
            Hole {hole.number}
            {hole.label.trim() ? ` · ${hole.label.trim()}` : ''}
          </Text>
          <Text style={shared.caption}>
            Par {activeCombo ? activeCombo.par : hole.defaultPar}
          </Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.holeStrip}
        >
          {course.holes.map((item, idx) => {
            const active = idx === activeIdx;
            const entries = caddyBook[course.id]?.[item.id];
            const hasSaved =
              entries !== undefined &&
              Object.values(entries).some((e) => e.discIds.length > 0 || e.note.trim().length > 0);
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Caddy hole ${item.number}${hasSaved ? ', has notes' : ''}`}
                accessibilityState={{ selected: active }}
                onPress={() => setHoleIdx(idx)}
                style={[
                  styles.holeTab,
                  {
                    backgroundColor: active
                      ? colors.primary
                      : hasSaved
                        ? colors.birdieBg
                        : colors.surfaceAlt,
                    borderColor: active
                      ? colors.primary
                      : hasSaved
                        ? colors.birdieBorder
                        : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.holeTabText,
                    {
                      color: active
                        ? colors.primaryText
                        : hasSaved
                          ? colors.birdieText
                          : colors.text,
                    },
                  ]}
                >
                  {item.number}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Course OB / Play Procedure Reference */}
        {(!!hole.obNotes.trim() || !!hole.playProcedure.trim()) && (
          <View style={shared.noteBox}>
            {!!hole.obNotes.trim() && (
              <>
                <Text style={[shared.noteTitle, { color: colors.danger }]}>COURSE OB</Text>
                <Text style={shared.noteText}>{hole.obNotes}</Text>
              </>
            )}
            {!!hole.playProcedure.trim() && (
              <>
                <Text style={shared.noteTitle}>PLAY PROCEDURE</Text>
                <Text style={shared.noteText}>{hole.playProcedure}</Text>
              </>
            )}
          </View>
        )}
      </View>

      {/* Tee -> Basket Combo Picker & Gameplan */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Tee → Basket combo</Text>
        <Text style={shared.caption}>
          Save a specific plan per combo, or set a Hole default fallback used whenever no combo
          plan exists.
        </Text>
        <View style={shared.wrapRow}>
          {combos.map((combo) => {
            const hasPlan = Boolean(
              holeEntries[combo.key] &&
                (holeEntries[combo.key]!.discIds.length > 0 ||
                  holeEntries[combo.key]!.note.trim().length > 0),
            );
            return (
              <Chip
                key={combo.key}
                label={`${combo.label}${hasPlan ? ' ✓' : ''}`}
                accessibilityLabel={`Caddy combo ${combo.label}`}
                selected={targetKey === combo.key}
                disabled={locked}
                onPress={() => selectTarget(combo.key)}
              />
            );
          })}
          <Chip
            label={`Hole default${holeEntries.default ? ' ✓' : ''}`}
            accessibilityLabel="Caddy combo Hole default"
            selected={targetKey === 'default'}
            disabled={locked}
            onPress={() => selectTarget('default')}
          />
        </View>

        <Text style={[styles.subLabel, { color: colors.text }]}>Discs from My Bag</Text>
        {bag.length === 0 ? (
          <View style={styles.emptyBagBox}>
            <Text style={shared.caption}>
              Add discs to My Bag on the Home tab so you can tag them here.
            </Text>
            <Action
              label="Go to My Bag"
              variant="secondary"
              compact
              disabled={locked}
              onPress={onGoToBag}
            />
          </View>
        ) : (
          <View style={shared.wrapRow}>
            {bag.map((disc) => {
              const selected = selectedDiscIds.includes(disc.id);
              const flights = formatFlightNumbers(disc);
              return (
                <Pressable
                  key={disc.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Select disc ${disc.name} for hole ${hole.number}`}
                  accessibilityState={{ selected, disabled: locked }}
                  disabled={locked}
                  onPress={() => toggleDisc(disc.id)}
                  style={[
                    styles.discChip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surfaceAlt,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.discDot,
                      { backgroundColor: disc.color, borderColor: colors.border },
                    ]}
                  />
                  <Text
                    style={[
                      styles.discChipText,
                      { color: selected ? colors.primaryText : colors.text },
                    ]}
                  >
                    {disc.name}
                    {flights ? ` (${flights})` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <Text style={[styles.subLabel, { color: colors.text }]}>Personal shot note</Text>
        <TextInput
          accessibilityLabel={`Personal caddy note for hole ${hole.number}`}
          placeholder="e.g. Hyzer flip Destroyer right of the pine, play for par on wind"
          placeholderTextColor={colors.muted}
          value={currentNote}
          editable={!locked}
          multiline
          style={[shared.input, styles.noteInput]}
          onChangeText={(note) =>
            onSaveEntry(course.id, hole.id, targetKey, selectedDiscIds, note)
          }
        />
        <Text style={shared.caption}>
          Saved automatically on this device for {activeCombo ? activeCombo.label : 'Hole default'}.
        </Text>
      </View>

      <View style={shared.row}>
        <View style={shared.flex}>
          <Action
            label="Prev hole"
            variant="secondary"
            compact
            disabled={locked || activeIdx === 0}
            onPress={() => setHoleIdx(Math.max(0, activeIdx - 1))}
          />
        </View>
        <View style={shared.flex}>
          <Action
            label="Next hole"
            variant="secondary"
            compact
            disabled={locked || activeIdx >= course.holes.length - 1}
            onPress={() => setHoleIdx(Math.min(course.holes.length - 1, activeIdx + 1))}
          />
        </View>
      </View>

      <Action label="Back to courses" variant="ghost" compact disabled={locked} onPress={onBack} />
    </>
  );
}

const styles = StyleSheet.create({
  holeStrip: { gap: 8, paddingVertical: 4 },
  holeTab: {
    minWidth: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeTabText: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subLabel: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  emptyBagBox: { gap: 8 },
  discChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  discDot: { width: 12, height: 12, borderRadius: 999, borderWidth: 1 },
  discChipText: { fontSize: 13, fontWeight: '700' },
  noteInput: { minHeight: 74, textAlignVertical: 'top' },
});
