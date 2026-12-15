import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  countCourseRandomLayouts,
  formatCombinationCount,
  formatRandomLayoutCode,
  generateRandomLayoutCode,
  playableCombinationsForHole,
  resolveCombinationPar,
  rollCourseLayoutFromCode,
  type Course,
  type RolledHoleSelection,
} from '../course';
import { inspectLayoutAgainstCourse, type PredefinedLayout } from '../layout';
import {
  drawDoublesTeams,
  formatSoloRuleLabel,
  formatTeamName,
  type DoublesTeamInput,
  type PreRolledHoleInput,
  type RoundFormat,
  type RoundMode,
  type RoundSideGame,
  type SoloRule,
} from '../round';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Selection =
  | { kind: 'random' }
  | { kind: 'preroll' }
  | { kind: 'fixed' }
  | { kind: 'layout'; layout: PredefinedLayout };

type TeamSetupMode = 'randomize' | 'manual';
type SideGameChoice = 'none' | 'skins' | 'match-play';

export type StartRoundPayload = {
  names: string[];
  format: RoundFormat;
  teams?: DoublesTeamInput[];
  startingHole?: number;
  sideGame?: RoundSideGame | null;
  trackStats?: boolean;
  randomLayoutCode?: string;
  preRolledSelections?: PreRolledHoleInput[];
  layoutLocked?: boolean;
};

type Props = {
  course: Course;
  layouts: PredefinedLayout[];
  recentPlayers: string[];
  defaultPlayerName?: string;
  hasActiveRound: boolean;
  busy: boolean;
  locked: boolean;
  rng?: () => number;
  onStartMode: (payload: StartRoundPayload, mode: RoundMode) => void;
  onStartLayout: (payload: StartRoundPayload, layout: PredefinedLayout) => void;
  onSavePreRolledLayout?: (name: string, selections: PreRolledHoleInput[]) => void;
  onRepairLayout: (layout: PredefinedLayout) => void;
  onCancel: () => void;
};

export function RoundSetupScreen({
  course,
  layouts,
  recentPlayers,
  defaultPlayerName = '',
  hasActiveRound,
  busy,
  locked,
  rng = Math.random,
  onStartMode,
  onStartLayout,
  onSavePreRolledLayout,
  onRepairLayout,
  onCancel,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [format, setFormat] = useState<RoundFormat>('singles');
  const [selection, setSelection] = useState<Selection>({ kind: 'random' });
  const [preRollCode, setPreRollCode] = useState<string | null>(null);
  const [preRolled, setPreRolled] = useState<RolledHoleSelection[] | null>(null);
  const [lockPreRoll, setLockPreRoll] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [codeError, setCodeError] = useState('');
  const [savedPreRollNotice, setSavedPreRollNotice] = useState('');
  const [startingHole, setStartingHole] = useState(0);
  const [names, setNames] = useState([defaultPlayerName.trim()]);
  const [teamMode, setTeamMode] = useState<TeamSetupMode>('randomize');
  const [drawnTeams, setDrawnTeams] = useState<DoublesTeamInput[] | null>(null);
  const [manualTeams, setManualTeams] = useState<DoublesTeamInput[]>([{ members: [] }, { members: [] }]);
  const [activeTeamIndex, setActiveTeamIndex] = useState(0);
  const [sideGameChoice, setSideGameChoice] = useState<SideGameChoice>('none');
  const [skinValueText, setSkinValueText] = useState('');
  const [trackStats, setTrackStats] = useState(false);
  const [formError, setFormError] = useState('');

  const selectedLayoutInspection =
    selection.kind === 'layout' ? inspectLayoutAgainstCourse(selection.layout, course) : null;
  const randomLayoutCount = useMemo(() => countCourseRandomLayouts(course.holes), [course.holes]);
  const holeNumbers = useMemo(
    () =>
      selection.kind === 'layout'
        ? selection.layout.holes.map((_, idx) => idx + 1)
        : course.holes.map((h) => h.number),
    [selection, course.holes],
  );
  const effectiveStartingHole = Math.min(startingHole, Math.max(0, holeNumbers.length - 1));

  const roster = useMemo(() => names.map((n) => n.trim()).filter(Boolean), [names]);

  function updateNames(updater: (current: string[]) => string[]) {
    setNames((current) => {
      const next = updater(current);
      setDrawnTeams(null);
      return next;
    });
    setFormError('');
  }

  function handleFormatChange(nextFormat: RoundFormat) {
    setFormat(nextFormat);
    setFormError('');
    if (nextFormat === 'doubles' && names.length < 2) {
      setNames((current) => [...current, '']);
    }
  }

  function rollFreshPreRollLayout(customCode?: string) {
    try {
      setCodeError('');
      setSavedPreRollNotice('');
      const targetCode = customCode ?? generateRandomLayoutCode(rng);
      const rolled = rollCourseLayoutFromCode(course, targetCode);
      setPreRollCode(rolled.code);
      setPreRolled(rolled.selections);
      if (customCode) {
        setLockPreRoll(rolled.locked);
        setCodeInput('');
      }
    } catch (error) {
      setCodeError((error as Error).message);
    }
  }

  function selectCourseMode(next: 'random' | 'preroll' | 'fixed') {
    setSelection({ kind: next });
    setFormError('');
    setCodeError('');
    if (next === 'preroll' && !preRolled) {
      rollFreshPreRollLayout();
    }
  }

  function rerollSinglePreRolledHole(holeIdx: number) {
    if (!preRolled) return;
    const hole = course.holes[holeIdx];
    const current = preRolled[holeIdx];
    if (!hole || !current) return;
    const playable = playableCombinationsForHole(hole);
    if (playable.length <= 1) return;
    const alternatives = playable.filter(
      (c) => !(c.tee.id === current.tee.id && c.basket.id === current.basket.id),
    );
    const pool = alternatives.length > 0 ? alternatives : playable;
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const picked = pool[Math.floor(clamped * pool.length)]!;
    const updated: RolledHoleSelection = {
      ...current,
      tee: { ...picked.tee },
      basket: { ...picked.basket },
      par: resolveCombinationPar(hole, picked.tee.id, picked.basket.id),
    };
    setPreRolled((prev) =>
      prev ? prev.map((item, idx) => (idx === holeIdx ? updated : item)) : prev,
    );
    setPreRollCode(null);
    setSavedPreRollNotice('');
  }

  function handleRandomizeTeams() {
    try {
      setFormError('');
      const teams = drawDoublesTeams(roster, rng);
      setDrawnTeams(teams);
    } catch (error) {
      setFormError((error as Error).message);
    }
  }

  function setSoloRuleForTeam(list: 'drawn' | 'manual', teamIndex: number, rule: SoloRule) {
    if (list === 'drawn') {
      setDrawnTeams((current) =>
        current
          ? current.map((t, idx) => (idx === teamIndex ? { ...t, soloRule: rule } : t))
          : null,
      );
    } else {
      setManualTeams((current) =>
        current.map((t, idx) => (idx === teamIndex ? { ...t, soloRule: rule } : t)),
      );
    }
  }

  // Track roster slots by index so duplicate names still work cleanly in manual team assignment.
  const assignedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const team of manualTeams) {
      for (const m of team.members) {
        counts.set(m, (counts.get(m) ?? 0) + 1);
      }
    }
    return counts;
  }, [manualTeams]);

  const unassignedRoster = useMemo(() => {
    const remaining = new Map(assignedCounts);
    const result: string[] = [];
    for (const player of roster) {
      const used = remaining.get(player) ?? 0;
      if (used > 0) {
        remaining.set(player, used - 1);
      } else {
        result.push(player);
      }
    }
    return result;
  }, [roster, assignedCounts]);

  function assignPlayerToActiveTeam(playerName: string) {
    setFormError('');
    setManualTeams((current) => {
      const targetIdx = Math.min(activeTeamIndex, current.length - 1);
      const target = current[targetIdx];
      if (!target || target.members.length >= 2) {
        // Automatically find the next team with space, or create a new team.
        const openIdx = current.findIndex((t) => t.members.length < 2);
        if (openIdx >= 0) {
          setActiveTeamIndex(openIdx);
          return current.map((t, idx) =>
            idx === openIdx
              ? {
                  ...t,
                  members: [...t.members, playerName],
                  soloRule: t.members.length === 0 ? 'mulligan' : undefined,
                }
              : t,
          );
        }
        setActiveTeamIndex(current.length);
        return [...current, { members: [playerName], soloRule: 'mulligan' }];
      }
      return current.map((t, idx) =>
        idx === targetIdx
          ? {
              ...t,
              members: [...t.members, playerName],
              soloRule: t.members.length === 0 ? 'mulligan' : undefined,
            }
          : t,
      );
    });
  }

  function removeMemberFromManualTeam(teamIndex: number, memberIndex: number) {
    setFormError('');
    setManualTeams((current) =>
      current.map((t, idx) => {
        if (idx !== teamIndex) return t;
        const nextMembers = t.members.filter((_, mIdx) => mIdx !== memberIndex);
        return {
          ...t,
          members: nextMembers,
          soloRule: nextMembers.length === 1 ? t.soloRule ?? 'mulligan' : undefined,
        };
      }),
    );
  }

  function handleStart() {
    if (selection.kind === 'layout' && !selectedLayoutInspection?.canStart) {
      setFormError('Repair this layout before starting a round.');
      return;
    }

    const resolvedSideGame: RoundSideGame | null =
      sideGameChoice === 'match-play'
        ? { type: 'match-play' }
        : sideGameChoice === 'skins'
          ? {
              type: 'skins',
              skinValue:
                Number.isFinite(Number(skinValueText.trim())) && Number(skinValueText.trim()) > 0
                  ? Number(skinValueText.trim())
                  : 0,
            }
          : null;

    let payload: StartRoundPayload;
    if (format === 'singles') {
      if (!names.length || names.some((n) => !n.trim())) {
        setFormError('Enter a name for every player.');
        return;
      }
      if (sideGameChoice === 'match-play' && names.length !== 2) {
        setFormError('Match Play requires exactly 2 players.');
        return;
      }
      if (sideGameChoice === 'skins' && names.length < 2) {
        setFormError('Skins requires at least 2 players.');
        return;
      }
      payload = {
        names,
        format: 'singles',
        startingHole: effectiveStartingHole,
        sideGame: resolvedSideGame,
        trackStats,
      };
    } else {
      if (roster.length < 2) {
        setFormError('Enter at least 2 players for doubles.');
        return;
      }
      if (teamMode === 'randomize') {
        if (!drawnTeams || drawnTeams.length === 0) {
          setFormError('Tap "Randomize teams" to draw teams before starting.');
          return;
        }
        if (sideGameChoice === 'match-play' && drawnTeams.length !== 2) {
          setFormError('Match Play requires exactly 2 doubles teams.');
          return;
        }
        payload = {
          names: roster,
          format: 'doubles',
          teams: drawnTeams,
          startingHole: effectiveStartingHole,
          sideGame: resolvedSideGame,
          trackStats,
        };
      } else {
        if (unassignedRoster.length > 0) {
          setFormError('Assign every player in the roster to a team before starting.');
          return;
        }
        const populated = manualTeams.filter((t) => t.members.length > 0);
        if (populated.length === 0) {
          setFormError('Create at least one team before starting.');
          return;
        }
        if (sideGameChoice === 'match-play' && populated.length !== 2) {
          setFormError('Match Play requires exactly 2 doubles teams.');
          return;
        }
        payload = {
          names: roster,
          format: 'doubles',
          teams: populated,
          startingHole: effectiveStartingHole,
          sideGame: resolvedSideGame,
          trackStats,
        };
      }
    }

    setFormError('');
    if (selection.kind === 'layout') {
      onStartLayout(payload, selection.layout);
    } else if (selection.kind === 'preroll') {
      const activeSelections =
        preRolled ?? rollCourseLayoutFromCode(course, generateRandomLayoutCode(rng)).selections;
      onStartMode(
        {
          ...payload,
          ...(preRollCode ? { randomLayoutCode: preRollCode } : {}),
          ...(lockPreRoll ? { layoutLocked: true } : {}),
          preRolledSelections: activeSelections.map((sel) => ({
            holeId: sel.holeId,
            teeId: sel.tee.id,
            basketId: sel.basket.id,
          })),
        },
        'random',
      );
    } else {
      onStartMode(payload, selection.kind);
    }
  }

  const startLabel = busy
    ? 'Saving round…'
    : selection.kind === 'random'
      ? format === 'doubles'
        ? 'Start doubles randomized round'
        : 'Start randomized round'
      : selection.kind === 'preroll'
        ? format === 'doubles'
          ? 'Start doubles pre-rolled round'
          : 'Start pre-rolled round'
        : selection.kind === 'fixed'
          ? format === 'doubles'
            ? 'Start doubles fixed round'
            : 'Start fixed round'
          : `Start ${selection.layout.name}`;

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>START ROUND</Text>
        <Text style={shared.heroTitle}>{course.name}</Text>
        <Text style={shared.heroBody}>
          {course.holes.length} holes · {formatCombinationCount(randomLayoutCount)}{' '}
          {randomLayoutCount === 1n ? 'possible layout' : 'possible random layouts'}
        </Text>
      </View>

      {hasActiveRound && (
        <View style={shared.noteBox}>
          <Text style={shared.noteTitle}>ACTIVE ROUND IN PROGRESS</Text>
          <Text style={shared.noteText}>
            Finish your current round first if you want it saved in Round History.
          </Text>
        </View>
      )}

      {/* Format & Mode Card */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Format</Text>
        <SegmentedControl<RoundFormat>
          options={[
            { value: 'singles', label: 'Singles' },
            { value: 'doubles', label: 'Doubles' },
          ]}
          value={format}
          disabled={locked}
          onChange={handleFormatChange}
        />

        <Text style={[shared.sectionTitle, styles.sectionGap]}>Course mode</Text>
        <SegmentedControl<'random' | 'preroll' | 'fixed'>
          options={[
            { value: 'random', label: 'Per hole' },
            { value: 'preroll', label: 'Pre-roll all' },
            { value: 'fixed', label: 'Fixed layout' },
          ]}
          value={
            selection.kind === 'fixed'
              ? 'fixed'
              : selection.kind === 'preroll'
                ? 'preroll'
                : 'random'
          }
          disabled={locked}
          onChange={selectCourseMode}
        />
        {selection.kind === 'random' && randomLayoutCount > 0n && (
          <Text style={shared.caption}>
            Draws each hole as you reach the tee ({formatCombinationCount(randomLayoutCount)}{' '}
            playable {randomLayoutCount === 1n ? 'layout' : 'layouts'}).
          </Text>
        )}

        {selection.kind === 'preroll' && preRolled && (
          <View
            style={[
              styles.preRollCard,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={shared.eyebrow}>
                  {preRollCode
                    ? `SHARED LAYOUT CODE · #${formatRandomLayoutCode(preRollCode, lockPreRoll)}`
                    : lockPreRoll
                      ? 'LOCKED PRE-ROLLED LAYOUT'
                      : 'CUSTOM PRE-ROLLED LAYOUT'}
                </Text>
                <Text style={shared.caption}>
                  {preRollCode
                    ? lockPreRoll
                      ? 'Locked: other cards entering this -L code get the exact same layout and cannot re-roll or override holes.'
                      : 'Other cards can enter this code offline to play the exact same random layout. You can still re-roll or override holes during play.'
                    : lockPreRoll
                      ? 'Locked: players cannot re-roll or change holes once the round starts.'
                      : 'Individual hole tweaked — you can still re-roll all to generate a fresh shareable code.'}
                </Text>
              </View>
              <Action
                label="Re-roll all"
                accessibilityLabel="Reroll full random layout"
                variant="amber"
                compact
                disabled={locked}
                onPress={() => rollFreshPreRollLayout()}
              />
            </View>

            <View style={shared.wrapRow}>
              <Chip
                label={lockPreRoll ? '🔒 Layout locked ✓' : 'Lock layout for all cards'}
                accessibilityLabel="Lock shared random layout"
                selected={lockPreRoll}
                disabled={locked}
                onPress={() => setLockPreRoll((v) => !v)}
              />
            </View>

            <View style={shared.row}>
              <TextInput
                accessibilityLabel="Shared random layout code"
                placeholder="Enter another card's code (e.g. K7M3P9-L)"
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
                autoCorrect={false}
                value={codeInput}
                editable={!locked}
                style={shared.input}
                onChangeText={(text) => {
                  setCodeInput(text.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14));
                  setCodeError('');
                }}
                onSubmitEditing={() => {
                  if (codeInput.trim()) rollFreshPreRollLayout(codeInput);
                }}
              />
              <Action
                label="Apply"
                accessibilityLabel="Apply shared random layout code"
                variant="secondary"
                compact
                disabled={locked || codeInput.replace(/-/g, '').trim().length < 3}
                onPress={() => rollFreshPreRollLayout(codeInput)}
              />
            </View>

            {!!codeError && (
              <Text accessibilityRole="alert" style={shared.error}>
                {codeError}
              </Text>
            )}

            <View style={styles.preRollList}>
              {preRolled.map((sel, idx) => {
                const hole = course.holes[idx];
                const canSwap = hole ? playableCombinationsForHole(hole).length > 1 : false;
                return (
                  <View
                    key={sel.holeId}
                    style={[styles.preRollRow, { borderTopColor: colors.border }]}
                  >
                    <Text style={[styles.preRollHoleNum, { color: colors.muted }]}>
                      H{sel.holeNumber}
                    </Text>
                    <Text style={[styles.preRollCombo, { color: colors.text }]} numberOfLines={1}>
                      {sel.tee.label} → {sel.basket.label}
                    </Text>
                    <Text style={[styles.preRollPar, { color: colors.muted }]}>Par {sel.par}</Text>
                    {canSwap && !lockPreRoll && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Reroll pre-rolled hole ${sel.holeNumber}`}
                        disabled={locked}
                        onPress={() => rerollSinglePreRolledHole(idx)}
                        style={({ pressed }) => [
                          styles.preRollSwapBtn,
                          { backgroundColor: colors.surface, borderColor: colors.border },
                          (locked || pressed) && shared.dim,
                        ]}
                      >
                        <Text style={[styles.preRollSwapText, { color: colors.text }]}>↻</Text>
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>

            {onSavePreRolledLayout && (
              <View style={shared.wrapRow}>
                <Chip
                  label={
                    savedPreRollNotice
                      ? savedPreRollNotice
                      : preRollCode
                        ? `Save as "Random #${preRollCode}"`
                        : 'Save as reusable layout'
                  }
                  accessibilityLabel="Save pre-rolled layout to course"
                  disabled={locked || Boolean(savedPreRollNotice)}
                  onPress={() => {
                    const layoutName = preRollCode
                      ? `Random #${preRollCode}`
                      : `Random ${new Date().toLocaleDateString()}`;
                    onSavePreRolledLayout(
                      layoutName,
                      preRolled.map((s) => ({
                        holeId: s.holeId,
                        teeId: s.tee.id,
                        basketId: s.basket.id,
                      })),
                    );
                    setSavedPreRollNotice(`Saved "${layoutName}" ✓`);
                  }}
                />
              </View>
            )}
          </View>
        )}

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

        {holeNumbers.length > 1 && (
          <>
            <View style={[shared.rowBetween, styles.sectionGap]}>
              <Text style={shared.sectionTitle}>Starting hole</Text>
              <Text style={shared.caption}>
                {effectiveStartingHole === 0
                  ? `Hole ${holeNumbers[0]} (standard)`
                  : `Shotgun · Hole ${holeNumbers[effectiveStartingHole]}`}
              </Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.startHoleStrip}
            >
              {holeNumbers.map((holeNum, idx) => {
                const active = idx === effectiveStartingHole;
                return (
                  <Pressable
                    key={idx}
                    accessibilityRole="button"
                    accessibilityLabel={`Start on hole ${holeNum}`}
                    accessibilityState={{ selected: active, disabled: locked }}
                    disabled={locked}
                    onPress={() => setStartingHole(idx)}
                    style={[
                      styles.startHolePill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                      locked && shared.dim,
                    ]}
                  >
                    <Text
                      style={[
                        styles.startHoleText,
                        { color: active ? colors.primaryText : colors.text },
                      ]}
                    >
                      {holeNum}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {effectiveStartingHole > 0 && (
              <Text style={shared.caption}>
                Shotgun wrap-around: plays Hole {holeNumbers[effectiveStartingHole]} →{' '}
                {holeNumbers[holeNumbers.length - 1]}, then Hole {holeNumbers[0]} →{' '}
                {holeNumbers[effectiveStartingHole - 1]}.
              </Text>
            )}
          </>
        )}

        <View style={[shared.rowBetween, styles.sectionGap]}>
          <Text style={shared.sectionTitle}>Side game (optional)</Text>
        </View>
        <SegmentedControl<SideGameChoice>
          options={[
            { value: 'none', label: 'None' },
            { value: 'skins', label: 'Skins' },
            { value: 'match-play', label: 'Match Play' },
          ]}
          value={sideGameChoice}
          disabled={locked}
          onChange={(val) => {
            setSideGameChoice(val);
            setFormError('');
          }}
        />
        {sideGameChoice === 'skins' && (
          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Skin value"
              placeholder="$/skin (optional)"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              returnKeyType="done"
              value={skinValueText}
              editable={!locked}
              style={[shared.input, styles.skinInput]}
              onChangeText={setSkinValueText}
            />
            <Text style={[shared.caption, shared.flex]}>
              Lowest outright score wins the hole; ties push and carry over!
            </Text>
          </View>
        )}
        {sideGameChoice === 'match-play' && (
          <Text style={shared.caption}>
            Head-to-head match play for 2 players or 2 doubles teams (tracks UP, Dormie &amp; early
            wins).
          </Text>
        )}

        <View style={[shared.rowBetween, styles.sectionGap]}>
          <View style={shared.flex}>
            <Text style={shared.sectionTitle}>Throw &amp; putting stats</Text>
            <Text style={shared.caption}>
              Optional per-hole Fairway, C1/C2 putt &amp; OB tags (can toggle anytime mid-round).
            </Text>
          </View>
          <Chip
            label={trackStats ? 'Tracking On ✓' : 'Off'}
            accessibilityLabel="Toggle throw and putting stats tracking"
            selected={trackStats}
            disabled={locked}
            onPress={() => setTrackStats((v) => !v)}
          />
        </View>
      </View>

      {/* Roster Card */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>{format === 'doubles' ? 'Doubles roster' : 'Players'}</Text>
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
                      updateNames((current) => {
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
                updateNames((current) => current.map((item, i) => (i === index ? value : item)))
              }
            />
            {names.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove player ${index + 1}`}
                disabled={locked}
                onPress={() => updateNames((current) => current.filter((_, i) => i !== index))}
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
          onPress={() => updateNames((current) => [...current, ''])}
        />
      </View>

      {/* Doubles Team Formation Card */}
      {format === 'doubles' && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Doubles teams</Text>
          <SegmentedControl<TeamSetupMode>
            options={[
              { value: 'randomize', label: 'Randomize teams' },
              { value: 'manual', label: 'Create teams' },
            ]}
            value={teamMode}
            disabled={locked}
            onChange={(next) => {
              setTeamMode(next);
              setFormError('');
            }}
          />

          {teamMode === 'randomize' ? (
            <>
              <Text style={shared.caption}>
                Randomly pairs your roster. With an odd count, the solo player is chosen randomly.
              </Text>
              <Action
                label={drawnTeams ? 'Redraw teams' : 'Draw random teams'}
                variant="amber"
                disabled={locked || roster.length < 2}
                onPress={handleRandomizeTeams}
              />
              {drawnTeams &&
                drawnTeams.map((team, idx) => {
                  const isSolo = team.members.length === 1;
                  return (
                    <View
                      key={idx}
                      style={[
                        styles.teamBox,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <View style={shared.rowBetween}>
                        <Text style={[styles.teamName, { color: colors.text }]}>
                          Team {idx + 1}: {formatTeamName(team.members)}
                        </Text>
                        {isSolo && (
                          <View style={[styles.soloBadge, { backgroundColor: colors.accentSoft }]}>
                            <Text style={[styles.soloBadgeText, { color: colors.accentSoftText }]}>
                              SOLO
                            </Text>
                          </View>
                        )}
                      </View>
                      {isSolo && (
                        <>
                          <Text style={shared.caption}>
                            Solo option (locked for round): {formatSoloRuleLabel(team.soloRule ?? 'mulligan')}
                          </Text>
                          <View style={shared.wrapRow}>
                            <Chip
                              label="1 mulligan / hole"
                              selected={(team.soloRule ?? 'mulligan') === 'mulligan'}
                              disabled={locked}
                              onPress={() => setSoloRuleForTeam('drawn', idx, 'mulligan')}
                            />
                            <Chip
                              label="2 throws / lie"
                              selected={team.soloRule === 'two-throws'}
                              disabled={locked}
                              onPress={() => setSoloRuleForTeam('drawn', idx, 'two-throws')}
                            />
                          </View>
                        </>
                      )}
                    </View>
                  );
                })}
            </>
          ) : (
            <>
              <Text style={shared.caption}>
                Tap a team below, then tap players to assign them (1 or 2 players per team).
              </Text>
              {unassignedRoster.length > 0 ? (
                <View style={styles.recentWrap}>
                  <Text style={shared.caption}>Unassigned players:</Text>
                  <View style={shared.wrapRow}>
                    {unassignedRoster.map((playerName, pIdx) => (
                      <Chip
                        key={`${playerName}-${pIdx}`}
                        label={`Assign ${playerName}`}
                        disabled={locked}
                        onPress={() => assignPlayerToActiveTeam(playerName)}
                      />
                    ))}
                  </View>
                </View>
              ) : (
                roster.length >= 2 && (
                  <Text style={[styles.allAssigned, { color: colors.primary }]}>
                    All {roster.length} players assigned.
                  </Text>
                )
              )}

              {manualTeams.map((team, idx) => {
                const active = idx === activeTeamIndex;
                const isSolo = team.members.length === 1;
                return (
                  <Pressable
                    key={idx}
                    accessibilityRole="button"
                    accessibilityLabel={`Select Team ${idx + 1}`}
                    onPress={() => setActiveTeamIndex(idx)}
                    style={[
                      styles.teamBox,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                        borderWidth: active ? 1.8 : 1,
                      },
                    ]}
                  >
                    <View style={shared.rowBetween}>
                      <Text style={[styles.teamName, { color: colors.text }]}>
                        Team {idx + 1} {active ? '· Active' : ''}
                      </Text>
                      <Text style={shared.caption}>{team.members.length}/2</Text>
                    </View>
                    {team.members.length === 0 ? (
                      <Text style={shared.caption}>Tap unassigned players above to add.</Text>
                    ) : (
                      <View style={shared.wrapRow}>
                        {team.members.map((member, mIdx) => (
                          <Chip
                            key={`${member}-${mIdx}`}
                            label={`${member} ×`}
                            selected
                            disabled={locked}
                            onPress={() => removeMemberFromManualTeam(idx, mIdx)}
                          />
                        ))}
                      </View>
                    )}
                    {isSolo && (
                      <View style={shared.wrapRow}>
                        <Chip
                          label={`Team ${idx + 1}: 1 mulligan / hole`}
                          selected={(team.soloRule ?? 'mulligan') === 'mulligan'}
                          disabled={locked}
                          onPress={() => setSoloRuleForTeam('manual', idx, 'mulligan')}
                        />
                        <Chip
                          label={`Team ${idx + 1}: 2 throws / lie`}
                          selected={team.soloRule === 'two-throws'}
                          disabled={locked}
                          onPress={() => setSoloRuleForTeam('manual', idx, 'two-throws')}
                        />
                      </View>
                    )}
                  </Pressable>
                );
              })}

              <Action
                label="Add team"
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => {
                  setManualTeams((current) => [...current, { members: [] }]);
                  setActiveTeamIndex(manualTeams.length);
                }}
              />
            </>
          )}
        </View>
      )}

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
    </>
  );
}

const styles = StyleSheet.create({
  sectionGap: { marginTop: 4 },
  startHoleStrip: { gap: 8, paddingVertical: 2 },
  startHolePill: {
    minWidth: 40,
    height: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startHoleText: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  skinInput: { maxWidth: 135 },
  recentWrap: { gap: 6 },
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  remove: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 25 },
  teamBox: { borderWidth: 1, borderRadius: 13, padding: 12, gap: 8 },
  teamName: { fontSize: 15, fontWeight: '700' },
  soloBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  soloBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  allAssigned: { fontSize: 13, fontWeight: '700' },
  preRollCard: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  preRollList: { gap: 4 },
  preRollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 6,
  },
  preRollHoleNum: { fontSize: 12, fontWeight: '800', width: 28, fontVariant: ['tabular-nums'] },
  preRollCombo: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '700' },
  preRollPar: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  preRollSwapBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  preRollSwapText: { fontSize: 14, fontWeight: '800' },
});
