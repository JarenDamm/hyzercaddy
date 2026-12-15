import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  computeCourseScoringSummary,
  computeHoleScoringStats,
  formatAvgRelative,
  formatFlightNumbers,
  getExactCaddyEntry,
  type CaddyBook,
  type Disc,
} from '../caddy';
import {
  comboKey,
  formatDistanceAndElevation,
  isCombinationPlayable,
  resolveCombinationDistance,
  resolveCombinationElevation,
  resolveCombinationPar,
  type Course,
} from '../course';
import { formatRelativePar, formatThrowStatsLine, type Round } from '../round';
import { Action, Chip, makeSharedStyles, relativeTone, scoreTone, useTheme } from './theme';

type Props = {
  course: Course;
  bag: Disc[];
  caddyBook: CaddyBook;
  finishedRounds?: Round[];
  playerDisplayName?: string;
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
  finishedRounds = [],
  playerDisplayName = '',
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
    const list: {
      key: string;
      teeId: string;
      basketId: string;
      label: string;
      par: number;
      meta: string;
    }[] = [];
    for (const tee of hole.tees) {
      for (const basket of hole.baskets) {
        if (!isCombinationPlayable(hole, tee.id, basket.id)) continue;
        const dist = resolveCombinationDistance(hole, tee.id, basket.id);
        const elev = resolveCombinationElevation(hole, tee.id, basket.id);
        list.push({
          key: comboKey(tee.id, basket.id),
          teeId: tee.id,
          basketId: basket.id,
          label: `${tee.label} → ${basket.label}`,
          par: resolveCombinationPar(hole, tee.id, basket.id),
          meta: formatDistanceAndElevation(dist, elev, course.distanceUnit ?? 'ft'),
        });
      }
    }
    return list;
  }, [hole, course.distanceUnit]);

  const [selectedTargetByHole, setSelectedTargetByHole] = useState<Record<string, string>>({});

  const courseSummary = useMemo(
    () => computeCourseScoringSummary(finishedRounds, playerDisplayName, course.id),
    [finishedRounds, playerDisplayName, course.id],
  );

  const defaultTargetKey = combos[0]?.key ?? 'default';
  const targetKey = hole ? selectedTargetByHole[hole.id] ?? defaultTargetKey : 'default';
  const activeCombo = combos.find((c) => c.key === targetKey) ?? null;

  const holeStats = useMemo(() => {
    if (!hole) return null;
    return computeHoleScoringStats(finishedRounds, playerDisplayName, {
      courseId: course.id,
      holeId: hole.id,
      holeNumber: hole.number,
      teeId: activeCombo?.teeId ?? null,
      basketId: activeCombo?.basketId ?? null,
    });
  }, [finishedRounds, playerDisplayName, course.id, hole, activeCombo]);

  if (!hole) return null;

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
          Pick discs from your bag, track personal hole averages, and save shot notes per Tee →
          Basket combo.
        </Text>
      </View>

      {/* Personal Course Analytics Overview */}
      {courseSummary && (
        <View style={shared.card}>
          <Text style={shared.eyebrow}>YOUR COURSE STATS · SINGLES</Text>
          <View style={styles.statGrid}>
            <View
              style={[
                styles.statTile,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.statVal, { color: colors.text }]}>
                {courseSummary.roundsPlayed}
              </Text>
              <Text style={shared.caption}>Rounds</Text>
            </View>
            <View
              style={[
                styles.statTile,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text
                style={[
                  styles.statVal,
                  { color: relativeTone(colors, courseSummary.averageRelative).text },
                ]}
              >
                {formatAvgRelative(courseSummary.averageRelative)}
              </Text>
              <Text style={shared.caption}>Avg +/-</Text>
            </View>
            <View
              style={[
                styles.statTile,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text
                style={[
                  styles.statVal,
                  { color: relativeTone(colors, courseSummary.bestRelative).text },
                ]}
              >
                {formatRelativePar(courseSummary.bestRelative)}
              </Text>
              <Text style={shared.caption}>Best ({courseSummary.bestStrokes})</Text>
            </View>
          </View>
          {(courseSummary.easiestHole || courseSummary.hardestHole) && (
            <View style={shared.wrapRow}>
              {courseSummary.easiestHole && (
                <View
                  style={[
                    styles.calloutPill,
                    { backgroundColor: colors.birdieBg, borderColor: colors.birdieBorder },
                  ]}
                >
                  <Text style={[styles.calloutText, { color: colors.birdieText }]}>
                    Easiest: Hole {courseSummary.easiestHole.holeNumber} (
                    {formatAvgRelative(courseSummary.easiestHole.avgRelative)})
                  </Text>
                </View>
              )}
              {courseSummary.hardestHole &&
                courseSummary.hardestHole.holeNumber !== courseSummary.easiestHole?.holeNumber && (
                  <View
                    style={[
                      styles.calloutPill,
                      { backgroundColor: colors.bogeyBg, borderColor: colors.bogeyBorder },
                    ]}
                  >
                    <Text style={[styles.calloutText, { color: colors.bogeyText }]}>
                      Toughest: Hole {courseSummary.hardestHole.holeNumber} (
                      {formatAvgRelative(courseSummary.hardestHole.avgRelative)})
                    </Text>
                  </View>
                )}
            </View>
          )}
          {courseSummary.throwStats && (
            <View style={shared.wrapRow}>
              {courseSummary.throwStats.fairwayPct !== null && (
                <View
                  style={[
                    styles.calloutPill,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.calloutText, { color: colors.text }]}>
                    FWY {courseSummary.throwStats.fairwayPct}% (
                    {courseSummary.throwStats.fairwayHits}/{courseSummary.throwStats.fairwayAttempts})
                  </Text>
                </View>
              )}
              {courseSummary.throwStats.c1Pct !== null && (
                <View
                  style={[
                    styles.calloutPill,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.calloutText, { color: colors.text }]}>
                    C1 {courseSummary.throwStats.c1Pct}% (
                    {courseSummary.throwStats.c1Makes}/{courseSummary.throwStats.c1Attempts})
                  </Text>
                </View>
              )}
              {courseSummary.throwStats.c2Pct !== null && (
                <View
                  style={[
                    styles.calloutPill,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.calloutText, { color: colors.text }]}>
                    C2 {courseSummary.throwStats.c2Pct}% (
                    {courseSummary.throwStats.c2Makes}/{courseSummary.throwStats.c2Attempts})
                  </Text>
                </View>
              )}
              {courseSummary.throwStats.obTotal > 0 && (
                <View
                  style={[
                    styles.calloutPill,
                    { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                  ]}
                >
                  <Text style={[styles.calloutText, { color: colors.danger }]}>
                    OB {courseSummary.throwStats.obTotal}
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Hole Strip */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <Text style={shared.sectionTitle}>
            Hole {hole.number}
            {hole.label.trim() ? ` · ${hole.label.trim()}` : ''}
          </Text>
          <Text style={shared.caption}>
            Par {activeCombo ? activeCombo.par : hole.defaultPar}
            {activeCombo?.meta
              ? ` · ${activeCombo.meta}`
              : formatDistanceAndElevation(
                    resolveCombinationDistance(hole, null, null),
                    resolveCombinationElevation(hole, null, null),
                    course.distanceUnit ?? 'ft',
                  )
                ? ` · ${formatDistanceAndElevation(
                    resolveCombinationDistance(hole, null, null),
                    resolveCombinationElevation(hole, null, null),
                    course.distanceUnit ?? 'ft',
                  )}`
                : ''}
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

        {/* Hole / Combo Personal Scoring History */}
        {holeStats && (
          <View
            style={[
              styles.holeStatsBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <View style={shared.rowBetween}>
              <Text style={shared.eyebrow}>
                YOUR HOLE {hole.number} HISTORY ·{' '}
                {holeStats.scope === 'combo' && activeCombo
                  ? activeCombo.label.toUpperCase()
                  : 'ALL COMBOS'}
              </Text>
              <Text style={shared.caption}>
                {holeStats.plays} {holeStats.plays === 1 ? 'play' : 'plays'}
              </Text>
            </View>
            <View style={styles.statGrid}>
              <View
                style={[
                  styles.statTile,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.statVal, { color: colors.text }]}>
                  {holeStats.averageStrokes.toFixed(1)}
                </Text>
                <Text style={shared.caption}>
                  Avg ({formatAvgRelative(holeStats.averageRelative)})
                </Text>
              </View>
              <View
                style={[
                  styles.statTile,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text
                  style={[
                    styles.statVal,
                    { color: relativeTone(colors, holeStats.bestRelative).text },
                  ]}
                >
                  {holeStats.bestStrokes}
                </Text>
                <Text style={shared.caption}>Best</Text>
              </View>
              <View
                style={[
                  styles.statTile,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.statVal, { color: colors.birdieText }]}>
                  {holeStats.birdieOrBetterPct}%
                </Text>
                <Text style={shared.caption}>Birdie+</Text>
              </View>
            </View>
            <View style={styles.recentRow}>
              <Text style={shared.caption}>Recent:</Text>
              {holeStats.recentScores.map((r, idx) => {
                const tone = scoreTone(colors, r.strokes, r.par);
                return (
                  <View
                    key={idx}
                    style={[
                      styles.recentPill,
                      { backgroundColor: tone.bg, borderColor: tone.border },
                    ]}
                  >
                    <Text style={[styles.recentPillText, { color: tone.text }]}>{r.strokes}</Text>
                  </View>
                );
              })}
            </View>
            {holeStats.throwStats && (
              <Text style={[shared.caption, { color: colors.primary }]}>
                {formatThrowStatsLine(holeStats.throwStats)}
              </Text>
            )}
          </View>
        )}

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
  statGrid: { flexDirection: 'row', gap: 8 },
  statTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  statVal: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  calloutPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  calloutText: { fontSize: 12, fontWeight: '800' },
  holeStatsBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  recentRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  recentPill: {
    borderWidth: 1,
    borderRadius: 8,
    minWidth: 28,
    height: 26,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentPillText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
