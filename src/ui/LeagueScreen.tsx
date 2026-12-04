import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { courseReadiness, sampleCourse, type Course } from '../course';
import {
  defaultPriorityHoles,
  formatLeagueDrawSummary,
  runMasterShotgunDraw,
  sanitizePriorityHoles,
  type LeagueAttendee,
  type LeagueCard,
  type ShotgunDrawResult,
} from '../league';
import {
  formatSoloRuleLabel,
  formatTeamName,
  type RoundMode,
  type SoloRule,
} from '../round';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Props = {
  courses: Course[];
  recentPlayers: string[];
  savedPriorityHoles: Record<string, number[]>;
  hasActiveRound: boolean;
  locked: boolean;
  newId: () => string;
  rng?: () => number;
  onSavePriorityHoles: (courseId: string, indices: number[]) => void;
  onStartCardRound: (course: Course, card: LeagueCard, mode: RoundMode) => void;
};

export function LeagueScreen({
  courses,
  recentPlayers,
  savedPriorityHoles,
  hasActiveRound,
  locked,
  newId,
  rng = Math.random,
  onSavePriorityHoles,
  onStartCardRound,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const playableCourses = useMemo(
    () => [sampleCourse, ...courses].filter((c) => courseReadiness(c).isComplete),
    [courses],
  );

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    playableCourses[0]?.id ?? sampleCourse.id,
  );
  const selectedCourse =
    playableCourses.find((c) => c.id === selectedCourseId) ?? playableCourses[0] ?? sampleCourse;

  const priorityHoles = useMemo(() => {
    const saved = savedPriorityHoles[selectedCourse.id];
    if (saved && saved.length > 0) {
      const cleaned = sanitizePriorityHoles(saved, selectedCourse.holes.length);
      if (cleaned.length > 0) return cleaned;
    }
    return defaultPriorityHoles(selectedCourse.holes.length);
  }, [savedPriorityHoles, selectedCourse]);

  const [attendees, setAttendees] = useState<LeagueAttendee[]>([]);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [buyInText, setBuyInText] = useState('');
  const [roundMode, setRoundMode] = useState<RoundMode>('random');
  const [drawResult, setDrawResult] = useState<ShotgunDrawResult | null>(null);
  const [drawError, setDrawError] = useState('');

  const buyInAmount = useMemo(() => {
    const n = Number(buyInText.trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [buyInText]);

  const paidCount = attendees.filter((a) => a.paid).length;

  function addAttendee(rawName: string) {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setAttendees((current) => [...current, { id: newId(), name: trimmed, paid: false }]);
    setDrawResult(null);
    setDrawError('');
  }

  function handleAddInput() {
    if (!newPlayerName.trim()) return;
    addAttendee(newPlayerName);
    setNewPlayerName('');
  }

  function togglePriorityHole(holeIndex: number) {
    const exists = priorityHoles.includes(holeIndex);
    const next = exists
      ? priorityHoles.filter((idx) => idx !== holeIndex)
      : [...priorityHoles, holeIndex];
    onSavePriorityHoles(selectedCourse.id, next);
    setDrawResult(null);
  }

  function handleMasterRandomize() {
    const roster = attendees.map((a) => a.name.trim()).filter(Boolean);
    if (roster.length < 2) {
      setDrawError('Check in at least 2 players before running the shotgun draw.');
      return;
    }
    try {
      setDrawError('');
      const result = runMasterShotgunDraw({
        roster,
        priorityHoleIndices: priorityHoles,
        holeCount: selectedCourse.holes.length,
        holeNumbers: selectedCourse.holes.map((h) => h.number),
        rng,
      });
      setDrawResult(result);
    } catch (error) {
      setDrawError((error as Error).message);
    }
  }

  function setSoloRule(cardIdx: number, teamIdx: number, rule: SoloRule) {
    setDrawResult((current) => {
      if (!current) return null;
      return {
        ...current,
        cards: current.cards.map((card, cIdx) =>
          cIdx === cardIdx
            ? {
                ...card,
                teams: card.teams.map((team, tIdx) =>
                  tIdx === teamIdx ? { ...team, soloRule: rule } : team,
                ),
              }
            : card,
        ),
      };
    });
  }

  const buyInSummary =
    attendees.length > 0
      ? buyInAmount > 0
        ? `${paidCount}/${attendees.length} paid ($${(paidCount * buyInAmount).toFixed(0)} pot)`
        : `${paidCount}/${attendees.length} paid`
      : '';

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>LEAGUE · SHOTGUN DOUBLES</Text>
        <Text style={shared.heroTitle}>Master Shotgun Draw</Text>
        <Text style={shared.heroBody}>
          Set priority starting holes, check in players, and randomize doubles teams &amp; starting
          cards in one tap.
        </Text>
      </View>

      {hasActiveRound && (
        <View style={shared.noteBox}>
          <Text style={shared.noteTitle}>ACTIVE ROUND IN PROGRESS</Text>
          <Text style={shared.noteText}>
            Starting a card scorecard below will replace your current active round unless you finish
            it first.
          </Text>
        </View>
      )}

      {/* Course Selector */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>League course</Text>
        <View style={shared.wrapRow}>
          {playableCourses.map((course) => (
            <Chip
              key={course.id}
              label={`${course.name} (${course.holes.length}h)`}
              selected={course.id === selectedCourse.id}
              disabled={locked}
              onPress={() => {
                setSelectedCourseId(course.id);
                setDrawResult(null);
              }}
            />
          ))}
        </View>
      </View>

      {/* Priority Starting Holes */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.sectionTitle}>Priority starting holes</Text>
            <Text style={shared.caption}>
              Tap holes in priority order. Larger 3-team cards go to the active hole with the
              biggest gap behind it.
            </Text>
          </View>
          <Action
            label="Reset"
            variant="ghost"
            compact
            disabled={locked}
            onPress={() => {
              onSavePriorityHoles(selectedCourse.id, defaultPriorityHoles(selectedCourse.holes.length));
              setDrawResult(null);
            }}
          />
        </View>

        <Text style={[styles.priorityOrderText, { color: colors.primary }]}>
          {priorityHoles.length > 0
            ? `Order: ${priorityHoles.map((idx) => `H${selectedCourse.holes[idx]?.number ?? idx + 1}`).join(' → ')}`
            : 'No priority holes selected (will default to Hole 1, 2, 3…)'}
        </Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.holeStrip}
        >
          {selectedCourse.holes.map((hole, idx) => {
            const rank = priorityHoles.indexOf(idx);
            const selected = rank >= 0;
            return (
              <Pressable
                key={hole.id}
                accessibilityRole="button"
                accessibilityLabel={`Priority hole ${hole.number}${selected ? `, priority ${rank + 1}` : ''}`}
                accessibilityState={{ selected, disabled: locked }}
                disabled={locked}
                onPress={() => togglePriorityHole(idx)}
                style={[
                  styles.holePill,
                  {
                    backgroundColor: selected ? colors.primary : colors.surfaceAlt,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                  locked && shared.dim,
                ]}
              >
                <Text
                  style={[
                    styles.holePillNum,
                    { color: selected ? colors.primaryText : colors.text },
                  ]}
                >
                  H{hole.number}
                </Text>
                {selected && (
                  <Text style={[styles.holePillRank, { color: colors.primaryText }]}>
                    #{rank + 1}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Attendance & Buy-In Check-In */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <Text style={shared.sectionTitle}>Attendance ({attendees.length})</Text>
          {!!buyInSummary && <Text style={shared.caption}>{buyInSummary}</Text>}
        </View>

        <View style={shared.row}>
          <TextInput
            accessibilityLabel="Buy-in amount"
            keyboardType="decimal-pad"
            placeholder="Buy-in $ (optional)"
            placeholderTextColor={colors.muted}
            value={buyInText}
            editable={!locked}
            style={[shared.input, styles.buyInInput]}
            onChangeText={setBuyInText}
          />
          <Text style={[shared.caption, shared.flex]}>
            Collect cash/Venmo outside the app and tap Paid below.
          </Text>
        </View>

        {recentPlayers.length > 0 && (
          <View style={styles.recentWrap}>
            <Text style={shared.caption}>Recent players (tap to check in):</Text>
            <View style={shared.wrapRow}>
              {recentPlayers.map((recent) => {
                const lower = recent.toLowerCase();
                const checkedIn = attendees.some((a) => a.name.trim().toLowerCase() === lower);
                return (
                  <Chip
                    key={recent}
                    label={`Check in ${recent}`}
                    selected={checkedIn}
                    disabled={locked}
                    onPress={() => {
                      if (checkedIn) {
                        setAttendees((curr) =>
                          curr.filter((a) => a.name.trim().toLowerCase() !== lower),
                        );
                        setDrawResult(null);
                      } else {
                        addAttendee(recent);
                      }
                    }}
                  />
                );
              })}
            </View>
          </View>
        )}

        <View style={shared.row}>
          <TextInput
            accessibilityLabel="Check-in player name"
            placeholder="Player name"
            placeholderTextColor={colors.muted}
            value={newPlayerName}
            editable={!locked}
            autoCapitalize="words"
            returnKeyType="done"
            style={shared.input}
            onChangeText={setNewPlayerName}
            onSubmitEditing={handleAddInput}
          />
          <Action
            label="Add"
            accessibilityLabel="Add player to league check-in"
            variant="secondary"
            compact
            disabled={locked || !newPlayerName.trim()}
            onPress={handleAddInput}
          />
        </View>

        {attendees.map((person) => (
          <View
            key={person.id}
            style={[styles.attendeeRow, { borderBottomColor: colors.border }]}
          >
            <Text style={[styles.attendeeName, { color: colors.text }]} numberOfLines={1}>
              {person.name}
            </Text>
            <View style={shared.row}>
              <Chip
                label={person.paid ? 'Paid ✓' : 'Unpaid'}
                selected={person.paid}
                disabled={locked}
                onPress={() =>
                  setAttendees((curr) =>
                    curr.map((item) =>
                      item.id === person.id ? { ...item, paid: !item.paid } : item,
                    ),
                  )
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${person.name} from check-in`}
                disabled={locked}
                onPress={() => {
                  setAttendees((curr) => curr.filter((item) => item.id !== person.id));
                  setDrawResult(null);
                }}
                style={styles.removeBtn}
              >
                <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {!!drawError && (
          <Text accessibilityRole="alert" style={shared.error}>
            {drawError}
          </Text>
        )}

        <Action
          label={drawResult ? 'Redraw teams & cards' : 'Master randomize teams & cards'}
          variant="amber"
          disabled={locked || attendees.length < 2}
          onPress={handleMasterRandomize}
        />
      </View>

      {/* Generated Shotgun Cards */}
      {drawResult && drawResult.cards.length > 0 && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>SHOTGUN DRAW READY</Text>
              <Text style={shared.sectionTitle}>
                {drawResult.cards.length} {drawResult.cards.length === 1 ? 'card' : 'cards'} ·{' '}
                {drawResult.cards.reduce((s, c) => s + c.teams.length, 0)} teams
              </Text>
            </View>
            <Action
              label="Share draw"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() => {
                void Share.share({
                  message: formatLeagueDrawSummary(selectedCourse.name, drawResult, buyInSummary),
                }).catch(() => undefined);
              }}
            />
          </View>

          {drawResult.fullCourseFallback && (
            <Text style={shared.caption}>
              Full course occupied — 3-team card defaulted to Hole 1.
            </Text>
          )}
          {drawResult.usedFallbackHoles && (
            <Text style={shared.caption}>
              More cards than priority holes — filled additional starting holes automatically.
            </Text>
          )}

          <Text style={shared.caption}>Round mode when launching a card scorecard:</Text>
          <SegmentedControl<RoundMode>
            options={[
              { value: 'random', label: 'Randomize each hole' },
              { value: 'fixed', label: 'Fixed layout' },
            ]}
            value={roundMode}
            disabled={locked}
            onChange={setRoundMode}
          />

          {drawResult.cards.map((card, cIdx) => {
            const isLarge = card.teams.length >= 3;
            return (
              <View
                key={card.startingHoleIndex}
                style={[
                  styles.cardBox,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <View style={shared.rowBetween}>
                  <Text style={[styles.cardHoleTitle, { color: colors.text }]}>
                    Starting Hole {card.startingHoleNumber}
                  </Text>
                  <View
                    style={[
                      styles.cardBadge,
                      { backgroundColor: isLarge ? colors.accentSoft : colors.parBg },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cardBadgeText,
                        { color: isLarge ? colors.accentSoftText : colors.parText },
                      ]}
                    >
                      {card.teams.length} {card.teams.length === 1 ? 'TEAM' : 'TEAMS'}
                      {isLarge && drawResult.cards.length > 1
                        ? drawResult.fullCourseFallback && card.startingHoleIndex === 0
                          ? ' · DEFAULT H1'
                          : ` · ${card.gapBehind}H GAP`
                        : ''}
                    </Text>
                  </View>
                </View>

                {card.teams.map((team, tIdx) => {
                  const isSolo = team.members.length === 1;
                  return (
                    <View key={tIdx} style={styles.teamRow}>
                      <View style={shared.rowBetween}>
                        <Text style={[styles.teamLabel, { color: colors.text }]}>
                          • {formatTeamName(team.members)}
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
                        <View style={styles.soloOptions}>
                          <Text style={shared.caption}>
                            Solo choice (locked for round): {formatSoloRuleLabel(team.soloRule ?? 'mulligan')}
                          </Text>
                          <View style={shared.wrapRow}>
                            <Chip
                              label="1 mulligan / hole"
                              selected={(team.soloRule ?? 'mulligan') === 'mulligan'}
                              disabled={locked}
                              onPress={() => setSoloRule(cIdx, tIdx, 'mulligan')}
                            />
                            <Chip
                              label="2 throws / lie"
                              selected={team.soloRule === 'two-throws'}
                              disabled={locked}
                              onPress={() => setSoloRule(cIdx, tIdx, 'two-throws')}
                            />
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}

                <Action
                  label={`Start Hole ${card.startingHoleNumber} scorecard`}
                  compact
                  disabled={locked}
                  onPress={() => onStartCardRound(selectedCourse, card, roundMode)}
                />
              </View>
            );
          })}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  priorityOrderText: { fontSize: 13, fontWeight: '700' },
  holeStrip: { gap: 8, paddingVertical: 2 },
  holePill: {
    minWidth: 48,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holePillNum: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  holePillRank: { fontSize: 10, fontWeight: '800', fontVariant: ['tabular-nums'] },
  buyInInput: { maxWidth: 145 },
  recentWrap: { gap: 6 },
  attendeeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: 1,
  },
  attendeeName: { fontSize: 15, fontWeight: '700', flex: 1 },
  removeBtn: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 22 },
  cardBox: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  cardHoleTitle: { fontSize: 16, fontWeight: '800' },
  cardBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  cardBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  teamRow: { gap: 6 },
  teamLabel: { fontSize: 14, fontWeight: '700' },
  soloBadge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  soloBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  soloOptions: { paddingLeft: 12, gap: 6 },
});
