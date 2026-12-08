import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Course } from '../course';
import {
  computePlayerHandicaps,
  formatHandicap,
  formatNetScore,
  lookupPlayerHandicap,
  sanitizeHandicapSettings,
} from '../handicap';
import type { LeagueRole } from '../league';
import type { LiveLeagueEventSnapshot } from '../liveLeague';
import type { Round } from '../round';
import {
  addSeasonToState,
  buildWeekEntriesFromLeagueNight,
  computeSeasonStandings,
  createLeagueSeason,
  deleteSeasonFromState,
  deleteSeasonWeek,
  formatPlacementLadderText,
  formatPoints,
  formatSeasonRulesSummary,
  formatSeasonStandingsSummary,
  parsePlacementLadderText,
  recordSeasonWeek,
  scoreSeasonWeek,
  setSeasonHandicapOverride,
  updateSeasonHandicapSettings,
  updateSeasonRules,
  type SeasonLeagueState,
  type SeasonWeekEntry,
  type SeasonWeekFormat,
} from '../season';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type DraftRow = {
  id: string;
  playerName: string;
  scoreText: string;
  handicapText: string;
  ctpWins: number;
  aces: number;
};

type Props = {
  role: LeagueRole;
  course: Course;
  rounds: Round[];
  attendeeNames: string[];
  confirmedCtpWinners: Record<string, string>;
  liveSnapshot?: LiveLeagueEventSnapshot | null;
  seasonState: SeasonLeagueState;
  locked: boolean;
  newId: () => string;
  onUpdateSeasonState: (updater: (current: SeasonLeagueState) => SeasonLeagueState) => void;
};

const BEST_N_OPTIONS: { label: string; value: number | null }[] = [
  { label: 'All weeks', value: null },
  { label: 'Best 4', value: 4 },
  { label: 'Best 6', value: 6 },
  { label: 'Best 8', value: 8 },
  { label: 'Best 10', value: 10 },
];

export function SeasonStandingsPanel({
  role,
  course,
  rounds,
  attendeeNames,
  confirmedCtpWinners,
  liveSnapshot = null,
  seasonState,
  locked,
  newId,
  onUpdateSeasonState,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const activeSeason =
    seasonState.seasons.find((s) => s.id === seasonState.activeSeasonId) ??
    seasonState.seasons[0] ??
    null;

  const handicapSettings = useMemo(
    () => sanitizeHandicapSettings(seasonState.handicapSettings),
    [seasonState.handicapSettings],
  );
  const handicapOverrides = useMemo(
    () => seasonState.handicapOverrides ?? {},
    [seasonState.handicapOverrides],
  );

  const [newSeasonName, setNewSeasonName] = useState('');
  const [seasonError, setSeasonError] = useState('');
  const [seasonNotice, setSeasonNotice] = useState('');

  // Editable rules fields synced on user edit
  const [editingRules, setEditingRules] = useState(false);
  const [attendanceText, setAttendanceText] = useState('2');
  const [ladderText, setLadderText] = useState('10, 7, 5, 3, 2, 1');
  const [ctpBonusText, setCtpBonusText] = useState('1');
  const [aceBonusText, setAceBonusText] = useState('3');
  const [bestNWeeks, setBestNWeeks] = useState<number | null>(null);
  const [useHandicaps, setUseHandicaps] = useState(false);

  // Manual handicap override form state
  const [overrideName, setOverrideName] = useState('');
  const [overrideValue, setOverrideValue] = useState('');

  // Record week draft state
  const [weekLabel, setWeekLabel] = useState('');
  const [weekFormat, setWeekFormat] = useState<SeasonWeekFormat>('doubles');
  const [draftRows, setDraftRows] = useState<DraftRow[]>([]);
  const [addPlayerText, setAddPlayerText] = useState('');
  const [weekError, setWeekError] = useState('');

  const standings = useMemo(
    () => (activeSeason ? computeSeasonStandings(activeSeason) : []),
    [activeSeason],
  );

  const playerHandicaps = useMemo(() => {
    const extraNames = [
      ...attendeeNames,
      ...standings.map((s) => s.playerName),
      ...draftRows.map((d) => d.playerName),
    ];
    return computePlayerHandicaps(rounds, handicapSettings, {
      courseId: course.id,
      overrides: handicapOverrides,
      extraNames,
    });
  }, [rounds, handicapSettings, course.id, handicapOverrides, attendeeNames, standings, draftRows]);

  const activeUseHandicaps = Boolean(activeSeason?.rules.useHandicaps);

  const previewEntries: SeasonWeekEntry[] = useMemo(
    () =>
      draftRows
        .filter((r) => r.playerName.trim().length > 0)
        .map((r) => {
          const trimmed = r.scoreText.trim();
          const parsed = trimmed.length > 0 ? Number(trimmed) : null;
          const hcpTrimmed = r.handicapText.trim();
          const parsedHcp = hcpTrimmed.length > 0 ? Number(hcpTrimmed) : null;
          return {
            playerName: r.playerName.trim(),
            score: parsed !== null && Number.isFinite(parsed) ? parsed : null,
            ...(parsedHcp !== null && Number.isFinite(parsedHcp) ? { handicap: parsedHcp } : {}),
            ctpWins: r.ctpWins,
            aces: r.aces,
          };
        }),
    [draftRows],
  );

  const previewScored = useMemo(
    () => (activeSeason ? scoreSeasonWeek(previewEntries, activeSeason.rules) : []),
    [activeSeason, previewEntries],
  );

  const previewByPlayer = useMemo(() => {
    const map = new Map<
      string,
      { rank: number | null; tied: boolean; totalPoints: number; netScore: number | null }
    >();
    for (const item of previewScored) {
      map.set(item.playerName.toLowerCase(), {
        rank: item.rank,
        tied: item.tied,
        totalPoints: item.totalPoints,
        netScore: item.netScore,
      });
    }
    return map;
  }, [previewScored]);

  function defaultHandicapTextFor(name: string): string {
    const found = lookupPlayerHandicap(playerHandicaps, name);
    if (!found || (found.roundsUsed === 0 && !found.isOverride)) return '0';
    return String(found.handicap);
  }

  function openRulesEditor() {
    if (!activeSeason) return;
    if (editingRules) {
      setEditingRules(false);
      return;
    }
    setAttendanceText(formatPoints(activeSeason.rules.attendancePoints));
    setLadderText(formatPlacementLadderText(activeSeason.rules.placementPoints));
    setCtpBonusText(formatPoints(activeSeason.rules.ctpBonusPoints));
    setAceBonusText(formatPoints(activeSeason.rules.aceBonusPoints));
    setBestNWeeks(activeSeason.rules.bestNWeeks);
    setUseHandicaps(Boolean(activeSeason.rules.useHandicaps));
    setEditingRules(true);
  }

  function handleSaveRules() {
    if (!activeSeason) return;
    const attend = Number(attendanceText.trim());
    const ctp = Number(ctpBonusText.trim());
    const ace = Number(aceBonusText.trim());
    const ladder = parsePlacementLadderText(ladderText);

    onUpdateSeasonState((curr) =>
      updateSeasonRules(curr, activeSeason.id, {
        attendancePoints: Number.isFinite(attend) && attend >= 0 ? attend : 0,
        placementPoints: ladder,
        ctpBonusPoints: Number.isFinite(ctp) && ctp >= 0 ? ctp : 0,
        aceBonusPoints: Number.isFinite(ace) && ace >= 0 ? ace : 0,
        bestNWeeks,
        useHandicaps,
      }),
    );
    setEditingRules(false);
    setSeasonNotice('Updated season point rules — standings recalculated.');
  }

  function handleSaveManualHandicap() {
    const cleaned = overrideName.trim();
    const val = Number(overrideValue.trim());
    if (!cleaned || !Number.isFinite(val)) return;
    onUpdateSeasonState((curr) => setSeasonHandicapOverride(curr, cleaned, val));
    setOverrideName('');
    setOverrideValue('');
  }

  function handleCreateSeason() {
    try {
      setSeasonError('');
      setSeasonNotice('');
      const created = createLeagueSeason({ name: newSeasonName, newId });
      onUpdateSeasonState((curr) => addSeasonToState(curr, created));
      setNewSeasonName('');
      setEditingRules(false);
      setSeasonNotice(`Created season "${created.name}".`);
    } catch (error) {
      setSeasonError((error as Error).message);
    }
  }

  function handleImportFromLeagueNight() {
    const imported = buildWeekEntriesFromLeagueNight({
      liveSnapshot,
      attendeeNames,
      confirmedCtpWinners,
    });
    if (imported.length === 0) {
      setWeekError('No checked-in players or live league scores found yet. Add players manually below.');
      return;
    }
    setWeekError('');
    setDraftRows(
      imported.map((e) => ({
        id: newId(),
        playerName: e.playerName,
        scoreText: e.score !== null ? String(e.score) : '',
        handicapText: defaultHandicapTextFor(e.playerName),
        ctpWins: e.ctpWins,
        aces: e.aces,
      })),
    );
    if (liveSnapshot?.format === 'bag-tags') {
      setWeekFormat('bag-tags');
    } else if (liveSnapshot?.format === 'doubles') {
      setWeekFormat('doubles');
    }
    setSeasonNotice(`Loaded ${imported.length} players from tonight’s league.`);
  }

  function handleAddDraftPlayer() {
    const cleaned = addPlayerText.trim();
    if (!cleaned) return;
    setWeekError('');
    setDraftRows((curr) => [
      ...curr,
      {
        id: newId(),
        playerName: cleaned,
        scoreText: '',
        handicapText: defaultHandicapTextFor(cleaned),
        ctpWins: 0,
        aces: 0,
      },
    ]);
    setAddPlayerText('');
  }

  function handleSaveWeek() {
    if (!activeSeason) return;
    try {
      setWeekError('');
      setSeasonNotice('');
      const nextWeekNum =
        activeSeason.weeks.reduce((max, w) => Math.max(max, w.weekNumber), 0) + 1;
      onUpdateSeasonState((curr) =>
        recordSeasonWeek(curr, activeSeason.id, {
          label: weekLabel.trim() || `Week ${nextWeekNum} · ${course.name}`,
          courseName: course.name,
          format: weekFormat,
          entries: previewEntries,
          newId,
        }),
      );
      setWeekLabel('');
      setDraftRows([]);
      setSeasonNotice(`Saved Week ${nextWeekNum} to ${activeSeason.name} standings.`);
    } catch (error) {
      setWeekError((error as Error).message);
    }
  }

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>SEASON SERIES · MULTI-WEEK POINTS</Text>
        <Text style={shared.heroTitle}>{activeSeason ? activeSeason.name : 'Season Standings'}</Text>
        <Text style={shared.heroBody}>
          {activeSeason
            ? `${activeSeason.weeks.length} ${activeSeason.weeks.length === 1 ? 'week' : 'weeks'} recorded · ${formatSeasonRulesSummary(activeSeason.rules)}`
            : 'Track multi-week attendance, placement, CTP, and Ace points across an entire league season.'}
        </Text>
      </View>

      {/* Season Selector / Creator */}
      {(seasonState.seasons.length > 1 || role === 'director') && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>
            {role === 'director' ? 'Seasons' : 'Select season'}
          </Text>
          {seasonState.seasons.length > 0 && (
            <View style={shared.wrapRow}>
              {seasonState.seasons.map((season) => (
                <Chip
                  key={season.id}
                  label={`${season.name} (${season.weeks.length}w)`}
                  accessibilityLabel={`Select season ${season.name}`}
                  selected={activeSeason?.id === season.id}
                  disabled={locked}
                  onPress={() => {
                    setEditingRules(false);
                    onUpdateSeasonState((curr) => ({ ...curr, activeSeasonId: season.id }));
                  }}
                />
              ))}
            </View>
          )}

          {role === 'director' && (
            <>
              <View style={shared.row}>
                <TextInput
                  accessibilityLabel="New season name"
                  placeholder="e.g. 2026 Summer League"
                  placeholderTextColor={colors.muted}
                  value={newSeasonName}
                  editable={!locked}
                  returnKeyType="done"
                  style={shared.input}
                  onChangeText={(t) => {
                    setNewSeasonName(t);
                    setSeasonError('');
                  }}
                  onSubmitEditing={handleCreateSeason}
                />
                <Action
                  label="Create"
                  accessibilityLabel="Create league season"
                  variant="primary"
                  compact
                  disabled={locked || !newSeasonName.trim()}
                  onPress={handleCreateSeason}
                />
              </View>
              {!!seasonError && (
                <Text accessibilityRole="alert" style={shared.error}>
                  {seasonError}
                </Text>
              )}
              {!!seasonNotice && (
                <Text style={[shared.caption, { color: colors.primary }]}>{seasonNotice}</Text>
              )}
            </>
          )}
        </View>
      )}

      {!activeSeason && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No season series yet</Text>
          <Text style={shared.body}>
            {role === 'director'
              ? 'Create a season above to configure point payouts and start recording weekly results.'
              : 'Ask your League Director to create a season series and record weekly standings.'}
          </Text>
        </View>
      )}

      {/* Director Point Rules Card */}
      {role === 'director' && activeSeason && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.sectionTitle}>Point rules</Text>
              <Text style={shared.caption}>{formatSeasonRulesSummary(activeSeason.rules)}</Text>
            </View>
            <Chip
              label={editingRules ? 'Cancel' : 'Edit rules'}
              accessibilityLabel="Edit season point rules"
              selected={editingRules}
              disabled={locked}
              onPress={openRulesEditor}
            />
          </View>

          {editingRules && (
            <View style={styles.rulesForm}>
              <View style={shared.row}>
                <View style={shared.flex}>
                  <Text style={shared.caption}>Attendance pts</Text>
                  <TextInput
                    accessibilityLabel="Attendance points"
                    keyboardType="decimal-pad"
                    value={attendanceText}
                    editable={!locked}
                    style={shared.input}
                    onChangeText={setAttendanceText}
                  />
                </View>
                <View style={shared.flex}>
                  <Text style={shared.caption}>CTP bonus</Text>
                  <TextInput
                    accessibilityLabel="CTP bonus points"
                    keyboardType="decimal-pad"
                    value={ctpBonusText}
                    editable={!locked}
                    style={shared.input}
                    onChangeText={setCtpBonusText}
                  />
                </View>
                <View style={shared.flex}>
                  <Text style={shared.caption}>Ace bonus</Text>
                  <TextInput
                    accessibilityLabel="Ace bonus points"
                    keyboardType="decimal-pad"
                    value={aceBonusText}
                    editable={!locked}
                    style={shared.input}
                    onChangeText={setAceBonusText}
                  />
                </View>
              </View>

              <Text style={shared.caption}>
                Placement bonus ladder (1st, 2nd, 3rd… — ties split average)
              </Text>
              <TextInput
                accessibilityLabel="Placement points ladder"
                placeholder="10, 7, 5, 3, 2, 1"
                placeholderTextColor={colors.muted}
                value={ladderText}
                editable={!locked}
                style={shared.input}
                onChangeText={setLadderText}
              />

              <Text style={shared.caption}>Weeks counted per player</Text>
              <View style={shared.wrapRow}>
                {BEST_N_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.label}
                    label={opt.label}
                    accessibilityLabel={`Count ${opt.label}`}
                    selected={bestNWeeks === opt.value}
                    disabled={locked}
                    onPress={() => setBestNWeeks(opt.value)}
                  />
                ))}
              </View>

              <View style={shared.rowBetween}>
                <View style={shared.flex}>
                  <Text style={shared.caption}>Handicap net scoring</Text>
                  <Text style={shared.caption}>
                    Rank weekly placements by Net score (Gross − HCP) instead of raw Gross.
                  </Text>
                </View>
                <Chip
                  label={useHandicaps ? 'Net HCP On ✓' : 'Gross only'}
                  accessibilityLabel="Toggle handicap net scoring for season"
                  selected={useHandicaps}
                  disabled={locked}
                  onPress={() => setUseHandicaps((v) => !v)}
                />
              </View>

              <Action
                label="Save point rules"
                accessibilityLabel="Save season point rules"
                disabled={locked}
                onPress={handleSaveRules}
              />
            </View>
          )}
        </View>
      )}

      {/* Director Record Week Card */}
      {role === 'director' && activeSeason && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>
                WEEK {activeSeason.weeks.reduce((m, w) => Math.max(m, w.weekNumber), 0) + 1}
              </Text>
              <Text style={shared.sectionTitle}>Record league week</Text>
            </View>
            <Action
              label="Load tonight’s league"
              accessibilityLabel="Load players from tonight's league"
              variant="secondary"
              compact
              disabled={locked}
              onPress={handleImportFromLeagueNight}
            />
          </View>

          <TextInput
            accessibilityLabel="Season week label"
            placeholder={`Week ${activeSeason.weeks.reduce((m, w) => Math.max(m, w.weekNumber), 0) + 1} · ${course.name}`}
            placeholderTextColor={colors.muted}
            value={weekLabel}
            editable={!locked}
            style={shared.input}
            onChangeText={setWeekLabel}
          />

          <SegmentedControl<SeasonWeekFormat>
            options={[
              { value: 'doubles', label: 'Doubles' },
              { value: 'bag-tags', label: 'Bag Tags' },
              { value: 'singles', label: 'Singles' },
            ]}
            value={weekFormat}
            disabled={locked}
            onChange={setWeekFormat}
          />

          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Add season week player"
              placeholder="Add player name…"
              placeholderTextColor={colors.muted}
              autoCapitalize="words"
              returnKeyType="done"
              value={addPlayerText}
              editable={!locked}
              style={shared.input}
              onChangeText={setAddPlayerText}
              onSubmitEditing={handleAddDraftPlayer}
            />
            <Action
              label="Add"
              accessibilityLabel="Add player to season week"
              variant="secondary"
              compact
              disabled={locked || !addPlayerText.trim()}
              onPress={handleAddDraftPlayer}
            />
          </View>

          {draftRows.length > 0 && (
            <View style={styles.draftList}>
              <Text style={shared.caption}>
                {activeUseHandicaps
                  ? 'Enter gross scores — HCP auto-fills from player history (editable) to rank by Net.'
                  : 'Enter strokes or relative score (lower ranks higher; leave blank for attendance only).'}
              </Text>
              {draftRows.map((row) => {
                const preview = previewByPlayer.get(row.playerName.trim().toLowerCase());
                return (
                  <View
                    key={row.id}
                    style={[
                      styles.draftRow,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <View style={shared.rowBetween}>
                      <View style={shared.flex}>
                        <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                          {row.playerName}
                        </Text>
                        {preview && (
                          <Text style={[shared.caption, styles.tabular]}>
                            {preview.rank !== null
                              ? `${preview.tied ? 'T' : '#'}${preview.rank} · `
                              : 'Attend · '}
                            {preview.netScore !== null
                              ? `Net ${formatNetScore(preview.netScore)} · `
                              : ''}
                            +{formatPoints(preview.totalPoints)} pts
                          </Text>
                        )}
                      </View>
                      <TextInput
                        accessibilityLabel={`Week score for ${row.playerName}`}
                        placeholder={activeUseHandicaps ? 'Gross' : 'Score'}
                        placeholderTextColor={colors.muted}
                        keyboardType={Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'}
                        returnKeyType="done"
                        value={row.scoreText}
                        editable={!locked}
                        style={[shared.input, styles.scoreInput]}
                        onChangeText={(text) =>
                          setDraftRows((curr) =>
                            curr.map((item) =>
                              item.id === row.id ? { ...item, scoreText: text } : item,
                            ),
                          )
                        }
                      />
                      {activeUseHandicaps && (
                        <TextInput
                          accessibilityLabel={`Week handicap for ${row.playerName}`}
                          placeholder="HCP"
                          placeholderTextColor={colors.muted}
                          keyboardType={Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'}
                          returnKeyType="done"
                          value={row.handicapText}
                          editable={!locked}
                          style={[shared.input, styles.hcpInput]}
                          onChangeText={(text) =>
                            setDraftRows((curr) =>
                              curr.map((item) =>
                                item.id === row.id ? { ...item, handicapText: text } : item,
                              ),
                            )
                          }
                        />
                      )}
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${row.playerName} from week`}
                        disabled={locked}
                        onPress={() =>
                          setDraftRows((curr) => curr.filter((item) => item.id !== row.id))
                        }
                        style={styles.removeBtn}
                      >
                        <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                      </Pressable>
                    </View>
                    <View style={shared.wrapRow}>
                      <Chip
                        label={row.ctpWins > 0 ? `CTP ×${row.ctpWins}` : 'CTP'}
                        accessibilityLabel={`Toggle CTP bonus for ${row.playerName}`}
                        selected={row.ctpWins > 0}
                        disabled={locked}
                        onPress={() =>
                          setDraftRows((curr) =>
                            curr.map((item) =>
                              item.id === row.id
                                ? { ...item, ctpWins: item.ctpWins >= 3 ? 0 : item.ctpWins + 1 }
                                : item,
                            ),
                          )
                        }
                      />
                      <Chip
                        label={row.aces > 0 ? `Ace ×${row.aces}` : 'Ace'}
                        accessibilityLabel={`Toggle Ace bonus for ${row.playerName}`}
                        selected={row.aces > 0}
                        disabled={locked}
                        onPress={() =>
                          setDraftRows((curr) =>
                            curr.map((item) =>
                              item.id === row.id
                                ? { ...item, aces: item.aces >= 2 ? 0 : item.aces + 1 }
                                : item,
                            ),
                          )
                        }
                      />
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {!!weekError && (
            <Text accessibilityRole="alert" style={shared.error}>
              {weekError}
            </Text>
          )}

          <Action
            label="Save week to standings"
            accessibilityLabel="Save week to season standings"
            disabled={locked || previewEntries.length === 0}
            onPress={handleSaveWeek}
          />
        </View>
      )}

      {/* Season Leaderboard Card (Visible to both Player & Director) */}
      {activeSeason && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>SEASON LEADERBOARD</Text>
              <Text style={shared.sectionTitle}>
                {activeSeason.name} ({standings.length}{' '}
                {standings.length === 1 ? 'player' : 'players'})
              </Text>
            </View>
            {standings.length > 0 && (
              <Action
                label="Share"
                accessibilityLabel="Share season standings"
                variant="secondary"
                compact
                onPress={() => {
                  void Share.share({
                    message: formatSeasonStandingsSummary(activeSeason),
                  }).catch(() => undefined);
                }}
              />
            )}
          </View>

          {standings.length === 0 ? (
            <Text style={shared.caption}>
              No weeks recorded yet. Standings will populate automatically once Week 1 is saved.
            </Text>
          ) : (
            <View style={styles.standingsList}>
              {standings.map((row) => {
                const isTop3 = row.rank <= 3;
                return (
                  <View
                    key={row.playerName}
                    style={[
                      styles.standingRow,
                      {
                        backgroundColor: isTop3 ? colors.surfaceAlt : colors.surface,
                        borderColor: row.rank === 1 ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor:
                            row.rank === 1
                              ? colors.accent
                              : isTop3
                                ? colors.secondaryBg
                                : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.rankText,
                          styles.tabular,
                          {
                            color:
                              row.rank === 1
                                ? colors.accentText
                                : isTop3
                                  ? colors.primary
                                  : colors.muted,
                          },
                        ]}
                      >
                        {row.tied ? `T${row.rank}` : `#${row.rank}`}
                      </Text>
                    </View>
                    <View style={shared.flex}>
                      <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                        {row.playerName}
                      </Text>
                      <Text style={[shared.caption, styles.tabular]}>
                        {row.weeksPlayed} {row.weeksPlayed === 1 ? 'wk' : 'wks'}
                        {row.wins > 0 ? ` · ${row.wins} ${row.wins === 1 ? 'win' : 'wins'}` : ''}
                        {row.ctpWins > 0 ? ` · ${row.ctpWins} CTP` : ''}
                        {row.aces > 0 ? ` · ${row.aces} Ace` : ''}
                        {row.droppedWeeks > 0
                          ? ` · ${formatPoints(row.totalPoints)} gross (${row.droppedWeeks} dropped)`
                          : ''}
                      </Text>
                    </View>
                    <View style={[styles.ptsPill, { backgroundColor: colors.birdieBg }]}>
                      <Text style={[styles.ptsText, styles.tabular, { color: colors.birdieText }]}>
                        {formatPoints(row.countedPoints)} pts
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      )}

      {/* League Handicap Sheet (Auto-Calculated from Singles History + Manual Overrides) */}
      {(playerHandicaps.length > 0 || role === 'director') && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>LEAGUE HANDICAPS</Text>
              <Text style={shared.sectionTitle}>Player handicaps</Text>
            </View>
            <Text style={shared.caption}>
              {handicapSettings.factorPct}% · Last {handicapSettings.maxRounds} rds
            </Text>
          </View>

          {role === 'director' && (
            <View style={shared.wrapRow}>
              {[80, 90, 100].map((pct) => (
                <Chip
                  key={pct}
                  label={`${pct}% factor`}
                  accessibilityLabel={`Set handicap factor ${pct} percent`}
                  selected={handicapSettings.factorPct === pct}
                  disabled={locked}
                  onPress={() =>
                    onUpdateSeasonState((curr) =>
                      updateSeasonHandicapSettings(curr, { factorPct: pct }),
                    )
                  }
                />
              ))}
              <Chip
                label={handicapSettings.courseOnly ? `${course.name} only` : 'All courses'}
                accessibilityLabel="Toggle course-only handicaps"
                selected={handicapSettings.courseOnly}
                disabled={locked}
                onPress={() =>
                  onUpdateSeasonState((curr) =>
                    updateSeasonHandicapSettings(curr, {
                      courseOnly: !handicapSettings.courseOnly,
                    }),
                  )
                }
              />
            </View>
          )}

          {playerHandicaps.length === 0 ? (
            <Text style={shared.caption}>
              Finish singles rounds or add manual handicaps below to populate the club handicap
              sheet.
            </Text>
          ) : (
            <View style={styles.standingsList}>
              {playerHandicaps.map((h) => (
                <View
                  key={h.playerName}
                  style={[
                    styles.standingRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <View style={shared.flex}>
                    <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                      {h.playerName}
                    </Text>
                    <Text style={[shared.caption, styles.tabular]}>
                      {h.isOverride
                        ? 'Manual override'
                        : h.roundsUsed > 0
                          ? `Avg ${formatHandicap(h.averageRelative ?? 0)} · ${h.roundsUsed} ${h.roundsUsed === 1 ? 'rd' : 'rds'}${h.established ? '' : ' (Est.)'}`
                          : 'No singles rounds yet'}
                    </Text>
                  </View>
                  <View style={[styles.ptsPill, { backgroundColor: colors.secondaryBg }]}>
                    <Text style={[styles.ptsText, styles.tabular, { color: colors.primary }]}>
                      HCP {formatHandicap(h.handicap)}
                    </Text>
                  </View>
                  {role === 'director' && h.isOverride && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Clear handicap override for ${h.playerName}`}
                      disabled={locked}
                      onPress={() =>
                        onUpdateSeasonState((curr) =>
                          setSeasonHandicapOverride(curr, h.playerName, null),
                        )
                      }
                      style={styles.removeBtn}
                    >
                      <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                    </Pressable>
                  )}
                </View>
              ))}
            </View>
          )}

          {role === 'director' && (
            <View style={shared.row}>
              <TextInput
                accessibilityLabel="Manual handicap player name"
                placeholder="Player name…"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                value={overrideName}
                editable={!locked}
                style={shared.input}
                onChangeText={setOverrideName}
              />
              <TextInput
                accessibilityLabel="Manual handicap strokes"
                placeholder="HCP"
                placeholderTextColor={colors.muted}
                keyboardType={Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'}
                value={overrideValue}
                editable={!locked}
                style={[shared.input, styles.hcpInput]}
                onChangeText={setOverrideValue}
              />
              <Action
                label="Set"
                accessibilityLabel="Save manual handicap override"
                variant="secondary"
                compact
                disabled={locked || !overrideName.trim() || !overrideValue.trim()}
                onPress={handleSaveManualHandicap}
              />
            </View>
          )}
        </View>
      )}

      {/* Recorded Weeks Log */}
      {activeSeason && activeSeason.weeks.length > 0 && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>
            Recorded weeks ({activeSeason.weeks.length})
          </Text>
          {[...activeSeason.weeks].reverse().map((week) => {
            const scored = scoreSeasonWeek(week.entries, activeSeason.rules);
            const winners = scored.filter((s) => s.rank === 1).map((s) => s.playerName);
            return (
              <View
                key={week.id}
                style={[styles.weekRow, { borderBottomColor: colors.border }]}
              >
                <View style={shared.rowBetween}>
                  <View style={shared.flex}>
                    <Text style={[styles.playerName, { color: colors.text }]}>{week.label}</Text>
                    <Text style={shared.caption}>
                      {week.entries.length} players · {week.format}
                      {winners.length > 0 ? ` · 1st: ${winners.join(', ')}` : ''}
                    </Text>
                  </View>
                  {role === 'director' && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${week.label}`}
                      disabled={locked}
                      onPress={() =>
                        onUpdateSeasonState((curr) =>
                          deleteSeasonWeek(curr, activeSeason.id, week.id),
                        )
                      }
                      style={styles.removeBtn}
                    >
                      <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {role === 'director' && activeSeason && (
        <Action
          label={`Delete season "${activeSeason.name}"`}
          accessibilityLabel={`Delete season ${activeSeason.name}`}
          variant="danger"
          compact
          disabled={locked}
          onPress={() =>
            onUpdateSeasonState((curr) => deleteSeasonFromState(curr, activeSeason.id))
          }
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  rulesForm: { gap: 8, marginTop: 4 },
  draftList: { gap: 8 },
  draftRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  playerName: { fontSize: 15, fontWeight: '700' },
  scoreInput: { maxWidth: 80, textAlign: 'center' },
  hcpInput: { maxWidth: 68, textAlign: 'center' },
  removeBtn: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 22, fontWeight: '700' },
  standingsList: { gap: 8 },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  rankBadge: {
    minWidth: 38,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  rankText: { fontSize: 13, fontWeight: '900' },
  ptsPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  ptsText: { fontSize: 13, fontWeight: '900' },
  weekRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
});
