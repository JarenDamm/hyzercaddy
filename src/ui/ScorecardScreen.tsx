import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  caddyTargetKey,
  computeHoleScoringStats,
  formatAvgRelative,
  formatFlightNumbers,
  getExactCaddyEntry,
  resolveCaddyEntry,
  type CaddyBook,
  type Disc,
} from '../caddy';
import {
  countCourseRandomLayouts,
  formatCombinationCount,
  formatDistanceAndElevation,
  isCombinationPlayable,
  playableCombinationsForHole,
  resolveCombinationDistance,
  resolveCombinationElevation,
  resolveCombinationPar,
} from '../course';
import {
  addPlayerToRound,
  adjacentHoleIndex,
  drawHoleSelection,
  extractRosterNames,
  finishRound,
  formatRelativePar,
  formatRoundSummary,
  formatSoloRuleLabel,
  formatThrowStatsLine,
  hasRecordedScores,
  isRoundComplete,
  moveToHole,
  parseStrokes,
  playOrderPosition,
  recordCtpClaim,
  removePlayerFromRound,
  renamePlayerInRound,
  setAllUnscoredToPar,
  setHoleAvailableBaskets,
  setHoleManualSelection,
  setHolePar,
  setHolePlayerStats,
  setRoundTrackStats,
  setScore,
  skipHoleForGroup,
  substituteHoleBasket,
  teeOrderForHole,
  totals,
  unskipHoleForGroup,
  type FairwayResult,
  type PuttResult,
  type Round,
  type Score,
} from '../round';
import {
  buildLiveScoresFromRound,
  formatLiveSyncStatus,
  type LiveLeagueEventSnapshot,
} from '../liveLeague';
import { computeMatchPlayStandings, computeSkinsStandings } from '../sideGames';
import {
  createDefaultScorecardLayoutPrefs,
  type ScorecardLayoutPrefs,
} from '../scorecardLayout';
import { LiveLeagueStandingsPanel } from './LiveLeagueStandingsPanel';
import { ScorecardGridModal } from './ScorecardGridModal';
import { ScorecardLayoutModal } from './ScorecardLayoutModal';
import {
  Action,
  Chip,
  makeSharedStyles,
  relativeTone,
  scoreTone,
  SegmentedControl,
  useKeyboardHeight,
  useTheme,
} from './theme';

type Editor = { playerId: string; holeIndex: number; text: string; error?: string };
type ScorecardViewMode = 'card' | 'standings';

type Props = {
  round: Round;
  bag: Disc[];
  caddyBook: CaddyBook;
  finishedRounds?: Round[];
  recentPlayers?: string[];
  playerDisplayName?: string;
  liveSnapshot?: LiveLeagueEventSnapshot | null;
  livePendingCount?: number;
  liveLastError?: string | null;
  liveSyncing?: boolean;
  layoutPrefs?: ScorecardLayoutPrefs;
  onChangeLayoutPrefs?: (next: ScorecardLayoutPrefs) => void;
  busy: boolean;
  locked: boolean;
  hasPending: boolean;
  saveProblem: React.ReactNode;
  newId?: () => string;
  rng?: () => number;
  onCommitRound: (next: Round, onSuccess?: () => void) => void;
  onRememberPlayer?: (name: string) => void;
  onSaveCaddyEntry: (
    courseId: string,
    holeId: string,
    targetKey: string,
    discIds: string[],
    note: string,
  ) => void;
  onRefreshLiveLeague?: () => void;
  onSyncLiveLeague?: () => void;
  onFinishSuccess: () => void;
  onBackHome: () => void;
};

export function ScorecardScreen({
  round,
  bag,
  caddyBook,
  finishedRounds = [],
  recentPlayers = [],
  playerDisplayName = '',
  liveSnapshot = null,
  livePendingCount = 0,
  liveLastError = null,
  liveSyncing = false,
  layoutPrefs: layoutPrefsProp,
  onChangeLayoutPrefs,
  busy,
  locked,
  hasPending,
  saveProblem,
  newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  rng = Math.random,
  onCommitRound,
  onRememberPlayer,
  onSaveCaddyEntry,
  onRefreshLiveLeague,
  onSyncLiveLeague,
  onFinishSuccess,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const keyboardHeight = useKeyboardHeight();

  const [editor, setEditor] = useState<Editor | null>(null);
  const [viewMode, setViewMode] = useState<ScorecardViewMode>('card');
  const [showParEditor, setShowParEditor] = useState(false);
  const [showAvailability, setShowAvailability] = useState(false);
  const [subState, setSubState] = useState<{ basketId: string; par: number } | null>(null);
  const [manualState, setManualState] = useState<{ teeId: string; basketId: string; par: number } | null>(null);
  const [editingCaddy, setEditingCaddy] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showLayoutModal, setShowLayoutModal] = useState(false);
  const [localLayoutPrefs, setLocalLayoutPrefs] = useState<ScorecardLayoutPrefs>(() =>
    createDefaultScorecardLayoutPrefs(),
  );
  const [expandedTarget, setExpandedTarget] = useState(false);
  const [expandedCaddy, setExpandedCaddy] = useState(false);
  const [expandedRules, setExpandedRules] = useState(false);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);

  const layoutPrefs = layoutPrefsProp ?? localLayoutPrefs;
  function handleChangeLayoutPrefs(next: ScorecardLayoutPrefs) {
    if (onChangeLayoutPrefs) {
      onChangeLayoutPrefs(next);
    } else {
      setLocalLayoutPrefs(next);
    }
  }

  function resetHoleExpanders() {
    setManualState(null);
    setSubState(null);
    setEditingCaddy(false);
    setExpandedTarget(false);
    setExpandedCaddy(false);
    setExpandedRules(false);
  }
  const [showPlayersModal, setShowPlayersModal] = useState(false);
  const [newLatePlayerName, setNewLatePlayerName] = useState('');
  const [skipPriorForLate, setSkipPriorForLate] = useState(true);
  const [renamingPlayer, setRenamingPlayer] = useState<{ id: string; text: string } | null>(null);
  const [playerModalError, setPlayerModalError] = useState('');
  const [actionError, setActionError] = useState('');

  const hole = round.holes[round.currentHole];
  if (!hole) return null;

  const scored = hasRecordedScores(hole);
  const hasSelection = hole.tee !== null && hole.basket !== null;
  const canRandomize = round.mode === 'random' && !scored && !round.layoutLocked;
  const canPickManually =
    !scored && !hole.groupSkipped && !round.layoutLocked && (hole.tees.length > 1 || hole.baskets.length > 1);
  const canSubstitute =
    round.mode === 'fixed' && !scored && hole.baskets.length > 1 && !hole.groupSkipped;

  function openManualPicker() {
    if (manualState) {
      setManualState(null);
      return;
    }
    const playable = playableCombinationsForHole(hole!);
    const currentIsPlayable =
      hole!.tee && hole!.basket && isCombinationPlayable(hole!, hole!.tee.id, hole!.basket.id);
    const preferredAvailable = playable.find((c) => hole!.availableBasketIds.includes(c.basket.id));
    const fallbackPair = preferredAvailable ?? playable[0];
    const teeId = currentIsPlayable ? hole!.tee!.id : fallbackPair?.tee.id ?? hole!.tees[0]!.id;
    const basketId = currentIsPlayable
      ? hole!.basket!.id
      : fallbackPair?.basket.id ?? hole!.baskets[0]!.id;
    const par = resolveCombinationPar(hole!, teeId, basketId);
    setSubState(null);
    setManualState({ teeId, basketId, par });
  }
  const availableCount = hole.availableBasketIds.length;
  const playableAvailableCombos = playableCombinationsForHole(hole, hole.availableBasketIds);
  const holeComboCount = playableAvailableCombos.length;
  const roundRandomLayouts = countCourseRandomLayouts(
    round.holes.map((h) => ({
      tees: h.tees,
      baskets: h.baskets.filter((b) => h.availableBasketIds.includes(b.id)),
      disabledCombinations: h.disabledCombinations,
    })),
  );
  const editedPlayer = round.players.find((player) => player.id === editor?.playerId);
  const availabilityVisible =
    !scored && (hole.movableBaskets || showAvailability || availableCount < hole.baskets.length);

  function safeUpdate(fn: () => Round, onSuccess?: () => void) {
    try {
      setActionError('');
      const next = fn();
      onCommitRound(next, onSuccess);
    } catch (error) {
      setActionError((error as Error).message);
    }
  }

  function handleQuickStep(playerId: string, delta: -1 | 0 | 1) {
    if (locked || !hasSelection) return;
    const current = hole!.scores[playerId];
    let nextStrokes: number;
    if (typeof current === 'number') {
      nextStrokes = Math.max(1, current + delta);
    } else if (delta === -1) {
      nextStrokes = Math.max(1, hole!.par - 1);
    } else if (delta === 1) {
      nextStrokes = hole!.par + 1;
    } else {
      nextStrokes = hole!.par;
    }
    safeUpdate(() => setScore(round, round.currentHole, playerId, nextStrokes));
  }

  function cycleFairway(playerId: string) {
    if (locked || !hasSelection) return;
    const current = hole!.stats?.[playerId]?.fairway ?? null;
    const next: FairwayResult | null =
      current === null ? 'hit' : current === 'hit' ? 'miss' : null;
    safeUpdate(() => setHolePlayerStats(round, round.currentHole, playerId, { fairway: next }));
  }

  function cyclePutt(playerId: string, circle: 'c1Putt' | 'c2Putt') {
    if (locked || !hasSelection) return;
    const current = hole!.stats?.[playerId]?.[circle] ?? null;
    const next: PuttResult | null = current === null ? 'made' : current === 'made' ? 'miss' : null;
    safeUpdate(() => setHolePlayerStats(round, round.currentHole, playerId, { [circle]: next }));
  }

  function cycleOb(playerId: string) {
    if (locked || !hasSelection) return;
    const current = hole!.stats?.[playerId]?.obCount ?? 0;
    const next = current >= 3 ? 0 : current + 1;
    safeUpdate(() => setHolePlayerStats(round, round.currentHole, playerId, { obCount: next }));
  }

  function enterModalScore(score?: Score) {
    if (!editor || locked) return;
    try {
      const nextScore = score === undefined ? parseStrokes(editor.text) : score;
      const nextRound = setScore(round, editor.holeIndex, editor.playerId, nextScore);
      onCommitRound(nextRound, () => setEditor(null));
    } catch (error) {
      setEditor({ ...editor, error: (error as Error).message });
    }
  }

  function toggleBasketAvailability(basketId: string) {
    if (locked || scored) return;
    const exists = hole!.availableBasketIds.includes(basketId);
    const nextIds = exists
      ? hole!.availableBasketIds.filter((id) => id !== basketId)
      : [...hole!.availableBasketIds, basketId];
    safeUpdate(() => setHoleAvailableBaskets(round, round.currentHole, nextIds));
  }

  const complete = isRoundComplete(round);
  const unscoredCount = round.players.filter((p) => hole.scores[p.id] === null).length;
  const prevHoleIdx = adjacentHoleIndex(round, -1);
  const nextHoleIdx = adjacentHoleIndex(round, 1);
  const playPos = playOrderPosition(round);
  const startHoleNumber = round.holes[round.startingHole]?.number ?? 1;
  const teeOrder = teeOrderForHole(round, round.currentHole);
  const playerMap = new Map(round.players.map((p) => [p.id, p]));
  const isCtpHole = round.ctpHoleIndices.includes(round.currentHole);
  const isBonusAceHole = round.bonusAceHoleIndex === round.currentHole;
  const holeCtpReports = isCtpHole
    ? round.ctpReports.filter((r) => r.holeIndex === round.currentHole)
    : [];
  const latestCtpReport = holeCtpReports[holeCtpReports.length - 1] ?? null;
  const individualPlayers = isCtpHole ? Array.from(new Set(extractRosterNames(round))) : [];

  const courseHoleId = hole.courseHoleId ?? hole.id;
  const currentCaddyTargetKey = caddyTargetKey(hole.tee?.id ?? null, hole.basket?.id ?? null);
  const activeHoleDistance = resolveCombinationDistance(
    hole,
    hole.tee?.id ?? null,
    hole.basket?.id ?? null,
  );
  const activeHoleElevation = resolveCombinationElevation(
    hole,
    hole.tee?.id ?? null,
    hole.basket?.id ?? null,
  );
  const activeHoleMetaLine = formatDistanceAndElevation(
    activeHoleDistance,
    activeHoleElevation,
    round.distanceUnit ?? 'ft',
  );
  const resolvedCaddy = resolveCaddyEntry(
    caddyBook,
    round.course.id,
    courseHoleId,
    hole.tee?.id ?? null,
    hole.basket?.id ?? null,
  );
  const exactCaddy = getExactCaddyEntry(
    caddyBook,
    round.course.id,
    courseHoleId,
    currentCaddyTargetKey,
  );
  const discById = new Map(bag.map((d) => [d.id, d]));
  const resolvedDiscs = resolvedCaddy
    ? resolvedCaddy.entry.discIds
        .map((id) => discById.get(id))
        .filter((d): d is Disc => d !== undefined)
    : [];
  const editingDiscIds = exactCaddy?.discIds ?? [];
  const editingNote = exactCaddy?.note ?? '';
  const holeHistoryStats = computeHoleScoringStats(finishedRounds, playerDisplayName, {
    courseId: round.course.id,
    holeId: courseHoleId,
    holeNumber: hole.number,
    teeId: hole.tee?.id ?? null,
    basketId: hole.basket?.id ?? null,
  });
  const skinsStanding =
    round.sideGame?.type === 'skins'
      ? computeSkinsStandings(round, round.sideGame.skinValue)
      : null;
  const matchPlayStanding =
    round.sideGame?.type === 'match-play' ? computeMatchPlayStandings(round) : null;

  const liveLink = round.liveLeague ?? null;
  const matchedLiveCard =
    liveLink && liveSnapshot
      ? liveSnapshot.cards.find((c) => c.id === liveLink.cardId) ?? null
      : null;
  const localLiveScores = liveLink
    ? buildLiveScoresFromRound(round, matchedLiveCard?.participants)
    : [];
  const liveSyncInfo =
    liveLink && liveSnapshot
      ? formatLiveSyncStatus(liveSnapshot.fetchedAt, livePendingCount, liveLastError)
      : null;

  return (
    <>
      {/* In-Round My Card | League Scores Toggle (preserves current hole & scoring state) */}
      {liveLink && liveSnapshot && (
        <View style={styles.liveToggleWrap}>
          <SegmentedControl<ScorecardViewMode>
            options={[
              { value: 'card', label: 'My Card' },
              { value: 'standings', label: 'League Scores' },
            ]}
            value={viewMode}
            disabled={locked}
            onChange={(nextMode) => {
              setViewMode(nextMode);
              if (nextMode === 'standings' && onRefreshLiveLeague) {
                onRefreshLiveLeague();
              }
            }}
          />
          {viewMode === 'card' && liveSyncInfo && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open live league standings"
              onPress={() => {
                setViewMode('standings');
                onRefreshLiveLeague?.();
              }}
              style={[
                styles.liveMiniBar,
                {
                  backgroundColor:
                    liveSyncInfo.tone === 'offline' ? colors.bogeyBg : colors.surfaceAlt,
                  borderColor:
                    liveSyncInfo.tone === 'offline' ? colors.bogeyBorder : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.liveMiniBadge,
                  {
                    color:
                      liveSyncInfo.tone === 'offline' ? colors.bogeyText : colors.primary,
                  },
                ]}
              >
                {liveSyncInfo.badge} · {liveLink.eventCode}
              </Text>
              <Text numberOfLines={1} style={[styles.liveMiniText, { color: colors.muted }]}>
                {livePendingCount > 0
                  ? `${livePendingCount} unsynced · Tap for standings`
                  : 'Tap for League Scores →'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {viewMode === 'standings' && liveLink && liveSnapshot ? (
        <LiveLeagueStandingsPanel
          snapshot={liveSnapshot}
          myCardId={liveLink.cardId}
          localOverlay={{
            cardId: liveLink.cardId,
            scores: localLiveScores,
            unsynced: livePendingCount > 0,
          }}
          pendingSyncCount={livePendingCount}
          lastSyncError={liveLastError}
          syncing={liveSyncing}
          onRefresh={() => onRefreshLiveLeague?.()}
          onSyncNow={() => onSyncLiveLeague?.()}
        />
      ) : (
        <>
          {/* Sleek Hole Header */}
      <View style={styles.roundHeader}>
        <View style={shared.flex}>
          <Text style={shared.eyebrow}>
            {round.format === 'doubles' ? 'DOUBLES · ' : ''}
            {round.layout
              ? round.layout.name.toUpperCase()
              : round.mode === 'random'
                ? round.randomLayoutCode
                  ? `RANDOM #${round.randomLayoutCode}${round.layoutLocked ? ' 🔒' : ''}`
                  : round.layoutLocked
                    ? 'RANDOM LOCKED 🔒'
                    : 'RANDOMIZED'
                : 'FIXED'}{' '}
            · {round.course.name.toUpperCase()}
          </Text>
          <Text style={[shared.title, styles.tabular]}>
            Hole {hole.number}
            <Text style={[styles.of, { color: colors.muted }]}> / {round.holes.length}</Text>
          </Text>
          {round.startingHole > 0 && (
            <Text style={shared.caption}>
              Shotgun start H{startHoleNumber} · Hole {playPos + 1} of {round.holes.length}
            </Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Adjust par, currently par ${hole.par}`}
          disabled={locked}
          onPress={() => setShowParEditor((v) => !v)}
          style={({ pressed }) => [
            styles.parBadge,
            { backgroundColor: colors.accent },
            (locked || pressed) && shared.dim,
          ]}
        >
          <Text style={[styles.parText, styles.tabular, { color: colors.accentText }]}>
            PAR {hole.par}
          </Text>
          <Text style={[styles.parHint, { color: colors.accentText }]}>
            {hole.parAdjusted ? 'Edited' : 'Adjust'}
          </Text>
        </Pressable>
      </View>

      {showParEditor && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.sectionTitle}>Round par · Hole {hole.number}</Text>
              <Text style={shared.caption}>Applies to this round only.</Text>
            </View>
            <View style={shared.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease hole par"
                disabled={locked || hole.par <= 1}
                onPress={() => safeUpdate(() => setHolePar(round, round.currentHole, Math.max(1, hole.par - 1)))}
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }, (locked || hole.par <= 1) && shared.dim]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>−</Text>
              </Pressable>
              <Text style={[styles.parEditValue, styles.tabular, { color: colors.text }]}>{hole.par}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase hole par"
                disabled={locked || hole.par >= 20}
                onPress={() => safeUpdate(() => setHolePar(round, round.currentHole, Math.min(20, hole.par + 1)))}
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }, (locked || hole.par >= 20) && shared.dim]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {isBonusAceHole && (
        <View
          style={[
            styles.bonusAceBanner,
            { backgroundColor: colors.accentSoft, borderColor: colors.accent },
          ]}
        >
          <Text style={[styles.bonusAceTitle, { color: colors.accentSoftText }]}>
            ★ BONUS ACE POT HOLE
          </Text>
          <Text style={[styles.bonusAceText, { color: colors.text }]}>
            Hole {hole.number} is tonight’s designated Bonus Ace Hole for a bigger Ace payout!
          </Text>
        </View>
      )}

      {isCtpHole && (
        <View
          style={[
            shared.noteBox,
            styles.ctpCard,
            { borderColor: colors.accent, borderWidth: 1.5 },
          ]}
        >
          <View style={shared.rowBetween}>
            <Text style={shared.noteTitle}>⚑ CTP PRIZE HOLE</Text>
            <Text style={[styles.ctpStatus, { color: colors.accentSoftText }]}>
              {latestCtpReport ? `Flag: ${latestCtpReport.playerName}` : 'No flag yet'}
            </Text>
          </View>
          <Text style={shared.noteText}>
            Tap the individual player on this card who set or moved the CTP flag:
          </Text>
          <View style={shared.wrapRow}>
            {individualPlayers.map((playerName) => (
              <Chip
                key={playerName}
                label={playerName}
                accessibilityLabel={`Report CTP flag for ${playerName}`}
                selected={latestCtpReport?.playerName === playerName}
                disabled={locked}
                onPress={() =>
                  safeUpdate(() => recordCtpClaim(round, round.currentHole, playerName, newId))
                }
              />
            ))}
          </View>
          {holeCtpReports.length > 0 && (
            <Text style={[shared.caption, { color: colors.accentSoftText }]}>
              Flag log: {holeCtpReports.map((r) => r.playerName).join(' → ')} · Director confirms
              final winner
            </Text>
          )}
        </View>
      )}

      {!!actionError && (
        <Text accessibilityRole="alert" style={shared.error}>
          {actionError}
        </Text>
      )}

      {(() => {
        const showCompactTarget =
          layoutPrefs.compactTarget &&
          !expandedTarget &&
          hasSelection &&
          !hole.groupSkipped &&
          !manualState &&
          !subState;

        const targetSection = (
          <>
            {showCompactTarget ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Expand hole target ${hole.tee!.label} to ${hole.basket!.label}`}
                disabled={locked}
                onPress={() => setExpandedTarget(true)}
                style={({ pressed }) => [
                  styles.compactHeroBar,
                  { backgroundColor: colors.heroBg, borderColor: colors.heroBorder },
                  (locked || pressed) && shared.dim,
                ]}
              >
                <View style={shared.flex}>
                  <Text style={[styles.compactHeroMain, { color: colors.heroText }]}>
                    {hole.tee!.label} → {hole.basket!.label}
                    {activeHoleMetaLine ? ` · ${activeHoleMetaLine}` : ''}
                  </Text>
                  <Text style={[styles.compactHeroSub, { color: colors.heroMuted }]}>
                    {hole.label} · Par {hole.par}
                    {hole.manualOverride ? ' · Manual' : ''}
                    {hole.substituted ? ' · Substituted' : ''}
                  </Text>
                </View>
                <Text style={[styles.compactToggleText, { color: colors.accent }]}>▾ Details</Text>
              </Pressable>
            ) : (
              <View style={shared.hero}>
                <View style={shared.rowBetween}>
                  <Text style={[shared.heroTitle, shared.flex]}>{hole.label}</Text>
                  <View style={styles.heroRightGroup}>
                    {!!activeHoleMetaLine && (
                      <View style={[styles.holeMetaBadge, { borderColor: colors.heroBorder }]}>
                        <Text style={[styles.holeMetaText, { color: colors.heroText }]}>
                          {activeHoleMetaLine}
                        </Text>
                      </View>
                    )}
                    {layoutPrefs.compactTarget && hasSelection && !hole.groupSkipped && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Collapse hole target"
                        onPress={() => setExpandedTarget(false)}
                        style={[styles.heroCollapseBtn, { borderColor: colors.heroBorder }]}
                      >
                        <Text style={[styles.compactToggleText, { color: colors.accent }]}>▴</Text>
                      </Pressable>
                    )}
                  </View>
                </View>

        {hole.groupSkipped ? (
          <>
            <Text style={shared.heroTag}>HOLE SKIPPED FOR GROUP</Text>
            <Text style={shared.heroBody}>Excluded from strokes and par totals for everyone.</Text>
            <Action
              label="Undo group skip"
              variant="amber"
              compact
              disabled={locked}
              onPress={() => safeUpdate(() => unskipHoleForGroup(round, round.currentHole))}
            />
          </>
        ) : hasSelection ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Target ${hole.tee!.label} to ${hole.basket!.label}${canPickManually ? ', tap to pick manually' : ''}`}
              disabled={locked || !canPickManually}
              onPress={openManualPicker}
              style={({ pressed }) => [
                styles.targetPanel,
                { borderColor: colors.heroBorder },
                pressed && canPickManually && shared.dim,
              ]}
            >
              <View style={shared.flex}>
                <Text style={shared.heroTag}>TEE</Text>
                <Text style={[styles.selection, { color: colors.heroText }]}>{hole.tee!.label}</Text>
              </View>
              <View style={[styles.targetDivider, { backgroundColor: colors.heroBorder }]} />
              <View style={shared.flex}>
                <Text style={shared.heroTag}>BASKET</Text>
                <Text style={[styles.selection, { color: colors.heroText }]}>{hole.basket!.label}</Text>
              </View>
            </Pressable>

            {hole.manualOverride && (
              <Text style={shared.heroTag}>MANUAL SELECTION · OVERRIDES RANDOMIZER</Text>
            )}

            {hole.substituted && hole.plannedBasket && (
              <Text style={shared.heroTag}>
                SUBSTITUTED FOR EMPTY {hole.plannedBasket.label.toUpperCase()} · SAVED LAYOUT UNCHANGED
              </Text>
            )}

            {round.layoutLocked && (
              <Text style={shared.heroTag}>🔒 LAYOUT LOCKED · SAME TARGETS FOR ALL CARDS</Text>
            )}

            {round.mode === 'random' &&
              !round.layoutLocked &&
              (canRandomize ? (
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Reroll hole"
                      variant="amber"
                      compact
                      disabled={locked || holeComboCount === 0}
                      onPress={() =>
                        safeUpdate(
                          () => drawHoleSelection(round, round.currentHole, rng),
                          () => setManualState(null),
                        )
                      }
                    />
                  </View>
                  {canPickManually && (
                    <View style={shared.flex}>
                      <Action
                        label={manualState ? 'Close picker' : 'Pick manually'}
                        variant="secondary"
                        compact
                        disabled={locked}
                        onPress={openManualPicker}
                      />
                    </View>
                  )}
                </View>
              ) : (
                <Text style={shared.heroBody}>Clear recorded scores to change or reroll this hole.</Text>
              )
            )}

            {round.mode === 'fixed' && (canSubstitute || canPickManually) && (
              <View style={shared.wrapRow}>
                {canSubstitute && (
                  <Action
                    label={
                      subState
                        ? 'Close substitution'
                        : hole.substituted
                          ? 'Change substituted basket'
                          : 'Basket empty? Substitute'
                    }
                    variant="amber"
                    compact
                    disabled={locked}
                    onPress={() => {
                      setManualState(null);
                      if (subState) {
                        setSubState(null);
                      } else {
                        const alternate =
                          hole.baskets.find(
                            (b) =>
                              b.id !== hole.basket?.id &&
                              (!hole.tee || isCombinationPlayable(hole, hole.tee.id, b.id)),
                          ) ??
                          hole.baskets.find(
                            (b) => !hole.tee || isCombinationPlayable(hole, hole.tee.id, b.id),
                          ) ??
                          hole.baskets[0]!;
                        setSubState({ basketId: alternate.id, par: hole.par });
                      }
                    }}
                  />
                )}
                {canPickManually && (
                  <Action
                    label={manualState ? 'Close picker' : 'Pick manually'}
                    variant="secondary"
                    compact
                    disabled={locked}
                    onPress={openManualPicker}
                  />
                )}
              </View>
            )}
          </>
        ) : (
          <>
            <Text style={shared.heroBody}>
              {availableCount === 0
                ? 'No baskets are marked installed on this hole.'
                : holeComboCount === 0
                  ? 'No playable tee → basket combinations match the installed baskets.'
                  : `${hole.tees.length} ${hole.tees.length === 1 ? 'tee' : 'tees'} × ${availableCount} available ${availableCount === 1 ? 'basket' : 'baskets'} (${holeComboCount} playable on this hole${roundRandomLayouts > 0n ? ` · ${formatCombinationCount(roundRandomLayouts)} course layouts` : ''})`}
            </Text>
            {holeComboCount > 0 ? (
              <View style={shared.wrapRow}>
                <View style={shared.flex}>
                  <Action
                    label="Randomize hole"
                    variant="amber"
                    disabled={locked}
                    onPress={() =>
                      safeUpdate(
                        () => drawHoleSelection(round, round.currentHole, rng),
                        () => setManualState(null),
                      )
                    }
                  />
                </View>
                {canPickManually && (
                  <Action
                    label={manualState ? 'Close picker' : 'Pick manually'}
                    variant="secondary"
                    disabled={locked}
                    onPress={openManualPicker}
                  />
                )}
              </View>
            ) : (
              <Action
                label="Skip hole for group"
                variant="amber"
                disabled={locked}
                onPress={() => safeUpdate(() => skipHoleForGroup(round, round.currentHole))}
              />
            )}
          </>
        )}
              </View>
            )}

      {manualState && canPickManually && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Manual tee &amp; basket selection</Text>
          <Text style={shared.caption}>
            Choose any tee and basket for this hole. Does not change course defaults or saved layouts.
          </Text>

          <Text style={[styles.availTitle, { color: colors.text }]}>Tee</Text>
          <View style={shared.wrapRow}>
            {hole.tees.map((tee) => {
              const playableBaskets = hole.baskets.filter((b) =>
                isCombinationPlayable(hole, tee.id, b.id),
              );
              return (
                <Chip
                  key={tee.id}
                  label={`Manual tee ${tee.label}${playableBaskets.length === 0 ? ' (unplayable)' : ''}`}
                  selected={manualState.teeId === tee.id}
                  disabled={locked || playableBaskets.length === 0}
                  onPress={() =>
                    setManualState((current) => {
                      if (!current) return null;
                      const nextBasketId = isCombinationPlayable(hole, tee.id, current.basketId)
                        ? current.basketId
                        : playableBaskets[0]?.id ?? current.basketId;
                      return {
                        ...current,
                        teeId: tee.id,
                        basketId: nextBasketId,
                        par: resolveCombinationPar(hole, tee.id, nextBasketId),
                      };
                    })
                  }
                />
              );
            })}
          </View>

          <Text style={[styles.availTitle, { color: colors.text }]}>Basket</Text>
          <View style={shared.wrapRow}>
            {hole.baskets.map((basket) => {
              const playable = isCombinationPlayable(hole, manualState.teeId, basket.id);
              return (
                <Chip
                  key={basket.id}
                  label={`Manual basket ${basket.label}${!playable ? ' (unplayable)' : ''}`}
                  selected={manualState.basketId === basket.id}
                  disabled={locked || !playable}
                  onPress={() =>
                    setManualState((current) => {
                      if (!current) return null;
                      return {
                        ...current,
                        basketId: basket.id,
                        par: resolveCombinationPar(hole, current.teeId, basket.id),
                      };
                    })
                  }
                />
              );
            })}
          </View>

          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={[styles.availTitle, { color: colors.text }]}>Par</Text>
              <Text style={shared.caption}>
                Auto-matched to combo default (Par{' '}
                {resolveCombinationPar(hole, manualState.teeId, manualState.basketId)}).
              </Text>
            </View>
            <View style={shared.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease manual par"
                disabled={locked || manualState.par <= 1}
                onPress={() =>
                  setManualState((c) => c && { ...c, par: Math.max(1, c.par - 1) })
                }
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>−</Text>
              </Pressable>
              <Text style={[styles.parEditValue, styles.tabular, { color: colors.text }]}>
                {manualState.par}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase manual par"
                disabled={locked || manualState.par >= 20}
                onPress={() =>
                  setManualState((c) => c && { ...c, par: Math.min(20, c.par + 1) })
                }
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={shared.row}>
            <View style={shared.flex}>
              <Action
                label="Apply manual selection"
                disabled={locked}
                onPress={() =>
                  safeUpdate(
                    () =>
                      setHoleManualSelection(
                        round,
                        round.currentHole,
                        manualState.teeId,
                        manualState.basketId,
                        manualState.par,
                      ),
                    () => setManualState(null),
                  )
                }
              />
            </View>
            <Action
              label="Cancel"
              variant="ghost"
              compact
              disabled={locked}
              onPress={() => setManualState(null)}
            />
          </View>
        </View>
      )}

      {subState && canSubstitute && hole.tee && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Substitute occupied basket</Text>
          <Text style={shared.caption}>
            Applies to this round only; your saved layout stays unchanged.
          </Text>
          <View style={shared.wrapRow}>
            {hole.baskets.map((basket) => {
              const playable = isCombinationPlayable(hole, hole.tee!.id, basket.id);
              return (
                <Chip
                  key={basket.id}
                  label={`Substitute basket ${basket.label}${!playable ? ' (unplayable)' : ''}`}
                  selected={subState.basketId === basket.id}
                  disabled={locked || !playable}
                  onPress={() => setSubState((current) => current && { ...current, basketId: basket.id })}
                />
              );
            })}
          </View>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={[styles.availTitle, { color: colors.text }]}>Optional par</Text>
              <Text style={shared.caption}>
                Keeps Par {hole.par} unless adjusted (combo default: Par{' '}
                {resolveCombinationPar(hole, hole.tee.id, subState.basketId)}).
              </Text>
            </View>
            <View style={shared.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease substitution par"
                disabled={locked || subState.par <= 1}
                onPress={() => setSubState((c) => c && { ...c, par: Math.max(1, c.par - 1) })}
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>−</Text>
              </Pressable>
              <Text style={[styles.parEditValue, styles.tabular, { color: colors.text }]}>
                {subState.par}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase substitution par"
                disabled={locked || subState.par >= 20}
                onPress={() => setSubState((c) => c && { ...c, par: Math.min(20, c.par + 1) })}
                style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }]}
              >
                <Text style={[styles.stepText, { color: colors.secondaryText }]}>+</Text>
              </Pressable>
            </View>
          </View>
          <Action
            label="Apply substitution"
            disabled={locked}
            onPress={() =>
              safeUpdate(
                () => substituteHoleBasket(round, round.currentHole, subState.basketId, subState.par),
                () => setSubState(null),
              )
            }
          />
          <Action
            label="Skip hole for group"
            variant="ghost"
            compact
            disabled={locked}
            onPress={() =>
              safeUpdate(
                () => skipHoleForGroup(round, round.currentHole),
                () => setSubState(null),
              )
            }
          />
        </View>
      )}

      {round.mode === 'random' && !round.layoutLocked && !scored && hole.baskets.length > 0 && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={[styles.availTitle, { color: colors.text }]}>
                {hole.movableBaskets ? 'Installed baskets (movable)' : 'Basket availability'}
              </Text>
              <Text style={shared.caption}>Toggle occupied sleeves before drawing.</Text>
            </View>
            {!hole.movableBaskets && availableCount === hole.baskets.length && (
              <Chip
                label={showAvailability ? 'Hide' : 'Adjust'}
                disabled={locked}
                onPress={() => setShowAvailability((v) => !v)}
              />
            )}
          </View>
          {availabilityVisible && (
            <>
              <View style={shared.wrapRow}>
                {hole.baskets.map((basket) => {
                  const occupied = hole.availableBasketIds.includes(basket.id);
                  return (
                    <Chip
                      key={basket.id}
                      label={`${basket.label}${occupied ? ' ✓' : ' (empty)'}`}
                      selected={occupied}
                      disabled={locked}
                      onPress={() => toggleBasketAvailability(basket.id)}
                    />
                  );
                })}
              </View>
              {availableCount === 0 && !hole.groupSkipped && (
                <Action
                  label="Skip hole for group"
                  variant="secondary"
                  compact
                  disabled={locked}
                  onPress={() => safeUpdate(() => skipHoleForGroup(round, round.currentHole))}
                />
              )}
            </>
          )}
        </View>
      )}
          </>
        );

        const hasHoleRules =
          !!hole.obNotes.trim() || !!hole.playProcedure.trim() || !!hole.notes.trim();
        const holeRulesTags = [
          hole.obNotes.trim() ? 'OB' : null,
          hole.playProcedure.trim() ? 'Procedure' : null,
          hole.notes.trim() ? 'Notes' : null,
        ]
          .filter((item): item is string => item !== null)
          .join(' · ');

        const holeRulesSection =
          !hasHoleRules || layoutPrefs.holeRules === 'hide' ? null : layoutPrefs.holeRules ===
              'collapsed' && !expandedRules ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Expand hole rules and OB"
              onPress={() => setExpandedRules(true)}
              style={({ pressed }) => [
                styles.collapsedBar,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                pressed && shared.dim,
              ]}
            >
              <Text style={[styles.collapsedBarEyebrow, { color: colors.accentSoftText }]}>
                HOLE RULES &amp; OB · {holeRulesTags}
              </Text>
              <Text style={[styles.collapsedBarToggle, { color: colors.primary }]}>▾ Show</Text>
            </Pressable>
          ) : (
            <View style={[shared.noteBox, styles.holeRulesBox]}>
              {layoutPrefs.holeRules === 'collapsed' && (
                <View style={shared.rowBetween}>
                  <Text style={shared.noteTitle}>HOLE RULES &amp; OB</Text>
                  <Chip
                    label="▴ Collapse"
                    accessibilityLabel="Collapse hole rules and OB"
                    onPress={() => setExpandedRules(false)}
                  />
                </View>
              )}
              {!!hole.obNotes.trim() && (
                <View style={styles.ruleSection}>
                  <Text style={[shared.noteTitle, { color: colors.danger }]}>OB DEFINITION</Text>
                  <Text style={shared.noteText}>{hole.obNotes}</Text>
                </View>
              )}
              {!!hole.playProcedure.trim() && (
                <View
                  style={[
                    styles.ruleSection,
                    !!hole.obNotes.trim() && [
                      styles.ruleSectionDivider,
                      { borderTopColor: colors.border },
                    ],
                  ]}
                >
                  <Text style={shared.noteTitle}>PLAY PROCEDURE</Text>
                  <Text style={shared.noteText}>{hole.playProcedure}</Text>
                </View>
              )}
              {!!hole.notes.trim() && (
                <View
                  style={[
                    styles.ruleSection,
                    (!!hole.obNotes.trim() || !!hole.playProcedure.trim()) && [
                      styles.ruleSectionDivider,
                      { borderTopColor: colors.border },
                    ],
                  ]}
                >
                  <Text style={shared.noteTitle}>HOLE NOTES</Text>
                  <Text style={shared.noteText}>{hole.notes}</Text>
                </View>
              )}
            </View>
          );

        const caddySummaryPreview =
          resolvedDiscs.length > 0
            ? resolvedDiscs.map((d) => d.name).join(', ')
            : resolvedCaddy?.entry.note.trim()
              ? resolvedCaddy.entry.note.trim()
              : holeHistoryStats
                ? `Avg ${holeHistoryStats.averageStrokes.toFixed(1)}`
                : 'Add note or disc';

        const caddyBookSection =
          layoutPrefs.caddyBook === 'hide' ? null : layoutPrefs.caddyBook === 'collapsed' &&
            !expandedCaddy &&
            !editingCaddy ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Expand My Caddy Book"
              onPress={() => setExpandedCaddy(true)}
              style={({ pressed }) => [
                styles.collapsedBar,
                { backgroundColor: colors.surface, borderColor: colors.border },
                pressed && shared.dim,
              ]}
            >
              <Text
                numberOfLines={1}
                style={[styles.collapsedBarEyebrow, shared.flex, { color: colors.text }]}
              >
                MY CADDY BOOK · {caddySummaryPreview}
              </Text>
              <Text style={[styles.collapsedBarToggle, { color: colors.primary }]}>▾ Show</Text>
            </Pressable>
          ) : resolvedCaddy || editingCaddy || holeHistoryStats ? (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>
                MY CADDY BOOK
                {hasSelection
                  ? resolvedCaddy?.source === 'hole' && !editingCaddy
                    ? ' · HOLE DEFAULT'
                    : ` · ${hole.tee!.label.toUpperCase()} → ${hole.basket!.label.toUpperCase()}`
                  : ' · HOLE DEFAULT'}
              </Text>
            </View>
            <View style={shared.row}>
              {layoutPrefs.caddyBook === 'collapsed' && !editingCaddy && (
                <Chip
                  label="▴ Hide"
                  accessibilityLabel="Collapse My Caddy Book"
                  onPress={() => setExpandedCaddy(false)}
                />
              )}
              <Chip
                label={editingCaddy ? 'Done' : resolvedCaddy ? 'Edit' : '+ Note'}
                accessibilityLabel={
                  editingCaddy
                    ? 'Finish editing caddy note'
                    : resolvedCaddy
                      ? 'Edit caddy note'
                      : 'Add caddy note'
                }
                selected={editingCaddy}
                disabled={locked}
                onPress={() => setEditingCaddy((v) => !v)}
              />
            </View>
          </View>

          {holeHistoryStats && (
            <View
              style={[
                styles.holeStatsStrip,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.holeStatsSummary, { color: colors.text }]}>
                Avg {holeHistoryStats.averageStrokes.toFixed(1)} (
                {formatAvgRelative(holeHistoryStats.averageRelative)}) · Best{' '}
                {holeHistoryStats.bestStrokes} · {holeHistoryStats.birdieOrBetterPct}% Birdie+
              </Text>
              <Text style={shared.caption}>
                {holeHistoryStats.scope === 'combo' ? 'This combo' : 'Hole overall'} (
                {holeHistoryStats.plays} {holeHistoryStats.plays === 1 ? 'play' : 'plays'}) · Last:{' '}
                {holeHistoryStats.recentScores.map((r) => r.strokes).join(', ')}
              </Text>
              {holeHistoryStats.throwStats && (
                <Text style={[shared.caption, { color: colors.primary }]}>
                  {formatThrowStatsLine(holeHistoryStats.throwStats, false)}
                </Text>
              )}
            </View>
          )}

          {!editingCaddy && resolvedCaddy && (
            <>
              {resolvedDiscs.length > 0 && (
                <View style={shared.wrapRow}>
                  {resolvedDiscs.map((disc) => {
                    const flights = formatFlightNumbers(disc);
                    return (
                      <View
                        key={disc.id}
                        style={[
                          styles.caddyDiscPill,
                          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                        ]}
                      >
                        <View
                          style={[
                            styles.caddyDiscDot,
                            { backgroundColor: disc.color, borderColor: colors.border },
                          ]}
                        />
                        <Text style={[styles.caddyDiscText, { color: colors.text }]}>
                          {disc.name}
                          {flights ? ` (${flights})` : ''}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              )}
              {!!resolvedCaddy.entry.note.trim() && (
                <Text style={[styles.caddyNoteText, { color: colors.text }]}>
                  {resolvedCaddy.entry.note}
                </Text>
              )}
            </>
          )}

          {editingCaddy && (
            <>
              {bag.length > 0 ? (
                <View style={shared.wrapRow}>
                  {bag.map((disc) => {
                    const selected = editingDiscIds.includes(disc.id);
                    return (
                      <Pressable
                        key={disc.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Pick ${disc.name} from bag`}
                        accessibilityState={{ selected, disabled: locked }}
                        disabled={locked}
                        onPress={() => {
                          const nextIds = selected
                            ? editingDiscIds.filter((id) => id !== disc.id)
                            : [...editingDiscIds, disc.id];
                          onSaveCaddyEntry(
                            round.course.id,
                            courseHoleId,
                            currentCaddyTargetKey,
                            nextIds,
                            editingNote,
                          );
                        }}
                        style={[
                          styles.caddyDiscPill,
                          {
                            backgroundColor: selected ? colors.primary : colors.surfaceAlt,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.caddyDiscDot,
                            { backgroundColor: disc.color, borderColor: colors.border },
                          ]}
                        />
                        <Text
                          style={[
                            styles.caddyDiscText,
                            { color: selected ? colors.primaryText : colors.text },
                          ]}
                        >
                          {disc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : (
                <Text style={shared.caption}>Add discs to My Bag on the Home tab to tag discs here.</Text>
              )}
              <TextInput
                accessibilityLabel="Scorecard caddy note"
                placeholder="Personal shot note for this combo…"
                placeholderTextColor={colors.muted}
                value={editingNote}
                editable={!locked}
                multiline
                style={[shared.input, styles.caddyNoteInput]}
                onChangeText={(note) =>
                  onSaveCaddyEntry(
                    round.course.id,
                    courseHoleId,
                    currentCaddyTargetKey,
                    editingDiscIds,
                    note,
                  )
                }
              />
            </>
          )}
        </View>
      ) : (
        <View style={shared.wrapRow}>
          <Chip
            label="+ My Caddy note & disc"
            disabled={locked}
            onPress={() => setEditingCaddy(true)}
          />
          {layoutPrefs.caddyBook === 'collapsed' && (
            <Chip
              label="▴ Collapse"
              accessibilityLabel="Collapse My Caddy Book"
              onPress={() => setExpandedCaddy(false)}
            />
          )}
        </View>
      );

        const sideGamesSection =
          layoutPrefs.sideGames === 'hide' || (!skinsStanding && !matchPlayStanding) ? null : (
            <>
              {skinsStanding && (
                <View
                  style={[
                    styles.sideGameBox,
                    { backgroundColor: colors.accentSoft, borderColor: colors.accent },
                  ]}
                >
                  <View style={shared.rowBetween}>
                    <Text style={[styles.sideGameEyebrow, { color: colors.accentSoftText }]}>
                      SKINS GAME
                      {skinsStanding.skinValue > 0 ? ` · $${skinsStanding.skinValue}/SKIN` : ''}
                    </Text>
                    <Text style={[styles.sideGamePot, { color: colors.accentSoftText }]}>
                      {skinsStanding.skinsOnTheLine}{' '}
                      {skinsStanding.skinsOnTheLine === 1 ? 'skin' : 'skins'} on the line
                      {skinsStanding.currentCarryOver > 0
                        ? ` (${skinsStanding.currentCarryOver} pushed)`
                        : ''}
                    </Text>
                  </View>
                  <Text style={[styles.sideGameLine, { color: colors.text }]}>
                    {skinsStanding.perPlayer
                      .map(
                        (p) =>
                          `${p.playerName}: ${p.skins}${skinsStanding.skinValue > 0 ? ` ($${p.value.toFixed(0)})` : ''}`,
                      )
                      .join('  ·  ')}
                  </Text>
                </View>
              )}

              {matchPlayStanding && (
                <View
                  style={[
                    styles.sideGameBox,
                    { backgroundColor: colors.secondaryBg, borderColor: colors.primary },
                  ]}
                >
                  <Text style={[styles.sideGameEyebrow, { color: colors.primary }]}>MATCH PLAY</Text>
                  <Text style={[styles.sideGameLine, { color: colors.text }]}>
                    {matchPlayStanding.statusText}
                  </Text>
                </View>
              )}
            </>
          );

        const scoresSection = (
          <>
            {/* Scorecard Section Header */}
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={shared.sectionTitle}>Scorecard</Text>
                <Text accessibilityLiveRegion="polite" style={shared.caption}>
                  {busy ? 'Saving…' : hasPending ? 'Not saved' : 'Saved on this device'}
                </Text>
              </View>
              <Action
                label="Full grid"
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => setShowGrid(true)}
              />
            </View>
            <View style={shared.wrapRow}>
              {hasSelection && !hole.groupSkipped && unscoredCount > 0 && (
                <Chip
                  label={unscoredCount === round.players.length ? 'All Par' : 'Rest Par'}
                  accessibilityLabel="Set all unscored players to par"
                  disabled={locked}
                  onPress={() => safeUpdate(() => setAllUnscoredToPar(round, round.currentHole))}
                />
              )}
              {!liveLink && (
                <Chip
                  label="Players"
                  accessibilityLabel="Manage card players"
                  disabled={locked}
                  onPress={() => {
                    setPlayerModalError('');
                    setRenamingPlayer(null);
                    setSkipPriorForLate(playPos > 0);
                    setShowPlayersModal(true);
                  }}
                />
              )}
              <Chip
                label={round.trackStats ? 'Stats ✓' : 'Stats'}
                accessibilityLabel="Toggle throw and putting stats"
                selected={Boolean(round.trackStats)}
                disabled={locked}
                onPress={() => safeUpdate(() => setRoundTrackStats(round, !round.trackStats))}
              />
              <Chip
                label="Layout"
                accessibilityLabel="Customize scorecard layout"
                disabled={locked}
                onPress={() => setShowLayoutModal(true)}
              />
            </View>

            {layoutPrefs.showTeeOrder && round.players.length >= 2 && (
        <View
          style={[
            styles.teeOrderBar,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.teeOrderLabel, { color: colors.muted }]}>
            {teeOrder.hasScoreBasedOrder ? 'TEE ORDER (HONORS)' : 'TEE ORDER'}
          </Text>
          <Text style={[styles.teeOrderList, { color: colors.text }]}>
            {teeOrder.orderedPlayerIds
              .map((id, idx) => `${idx + 1}. ${playerMap.get(id)?.name ?? ''}`)
              .join('  ·  ')}
          </Text>
        </View>
      )}

      {round.players.map((player) => {
        const score = hole.scores[player.id];
        const total = totals(round, player.id);
        const relative = formatRelativePar(total.relative);
        const relColors = relativeTone(colors, total.relative);
        const hasBox = round.players.length >= 2 && teeOrder.boxPlayerId === player.id;
        const scoreColors =
          typeof score === 'number'
            ? scoreTone(colors, score, hole.par)
            : { bg: colors.surfaceAlt, text: colors.muted, border: colors.border };
        const scoreLabel =
          score === null ? 'unplayed' : score === 'skipped' ? 'skipped' : `${score} strokes`;

        const playerStats = hole.stats?.[player.id];
        const fairway = playerStats?.fairway ?? null;
        const c1Putt = playerStats?.c1Putt ?? null;
        const c2Putt = playerStats?.c2Putt ?? null;
        const obCount = playerStats?.obCount ?? 0;

        return (
          <View
            key={player.id}
            style={[
              styles.playerCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.playerTopRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Edit ${player.name} score, hole ${hole.number}, ${scoreLabel}`}
                accessibilityState={{ disabled: locked }}
                disabled={locked}
                onPress={() =>
                  setEditor({
                    playerId: player.id,
                    holeIndex: round.currentHole,
                    text: typeof score === 'number' ? String(score) : '',
                  })
                }
                style={({ pressed }) => [shared.flex, pressed && shared.dim]}
              >
                <View style={styles.playerTitleRow}>
                  <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                    {player.name}
                  </Text>
                  {hasBox && (
                    <View style={[styles.boxPill, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.boxPillText, { color: colors.accentSoftText }]}>BOX</Text>
                    </View>
                  )}
                  {total.played > 0 && (
                    <View style={[styles.relPill, { backgroundColor: relColors.bg }]}>
                      <Text style={[styles.relPillText, styles.tabular, { color: relColors.text }]}>
                        {relative}
                      </Text>
                    </View>
                  )}
                </View>
                <Text style={[shared.caption, styles.tabular]}>
                  {total.played ? `${total.strokes} strokes · ${total.played} played` : 'No holes scored'}
                  {total.skipped ? ` · ${total.skipped} skipped` : ''}
                  {round.format === 'doubles' && player.members?.length === 1 && player.soloRule
                    ? ` · Solo (${formatSoloRuleLabel(player.soloRule)})`
                    : ''}
                </Text>
              </Pressable>

              <View style={styles.stepperGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Decrease ${player.name} strokes`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => handleQuickStep(player.id, -1)}
                  style={({ pressed }) => [
                    styles.stepBtn,
                    { backgroundColor: colors.secondaryBg },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text style={[styles.stepText, { color: colors.secondaryText }]}>−</Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quick par for ${player.name}, currently ${scoreLabel}`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => {
                    if (typeof score === 'number') {
                      setEditor({
                        playerId: player.id,
                        holeIndex: round.currentHole,
                        text: String(score),
                      });
                    } else {
                      handleQuickStep(player.id, 0);
                    }
                  }}
                  style={({ pressed }) => [
                    styles.scoreBox,
                    {
                      backgroundColor: scoreColors.bg,
                      borderColor: scoreColors.border,
                      borderStyle: score === null && hasSelection ? 'dashed' : 'solid',
                    },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  {typeof score === 'number' ? (
                    <Text style={[styles.score, styles.tabular, { color: scoreColors.text }]}>
                      {score}
                    </Text>
                  ) : score === 'skipped' ? (
                    <Text style={[styles.score, { color: scoreColors.text }]}>Skip</Text>
                  ) : hasSelection ? (
                    <>
                      <Text style={[styles.ghostScore, styles.tabular, { color: colors.muted }]}>
                        {hole.par}
                      </Text>
                      <Text style={[styles.ghostParHint, { color: colors.muted }]}>PAR</Text>
                    </>
                  ) : (
                    <Text style={[styles.score, styles.tabular, { color: scoreColors.text }]}>
                      —
                    </Text>
                  )}
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Increase ${player.name} strokes`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => handleQuickStep(player.id, 1)}
                  style={({ pressed }) => [
                    styles.stepBtn,
                    { backgroundColor: colors.secondaryBg },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text style={[styles.stepText, { color: colors.secondaryText }]}>+</Text>
                </Pressable>
              </View>
            </View>

            {round.trackStats && !hole.groupSkipped && (
              <View style={[styles.statsStrip, { borderTopColor: colors.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Fairway for ${player.name}, ${fairway ?? 'unset'}`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => cycleFairway(player.id)}
                  style={({ pressed }) => [
                    styles.statChipBtn,
                    {
                      backgroundColor:
                        fairway === 'hit'
                          ? colors.birdieBg
                          : fairway === 'miss'
                            ? colors.bogeyBg
                            : colors.surfaceAlt,
                      borderColor:
                        fairway === 'hit'
                          ? colors.birdieBorder
                          : fairway === 'miss'
                            ? colors.bogeyBorder
                            : colors.border,
                    },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text
                    style={[
                      styles.statChipText,
                      {
                        color:
                          fairway === 'hit'
                            ? colors.birdieText
                            : fairway === 'miss'
                              ? colors.bogeyText
                              : colors.muted,
                      },
                    ]}
                  >
                    {fairway === 'hit' ? 'FWY ✓' : fairway === 'miss' ? 'FWY ✗' : 'FWY'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Circle 1 putt for ${player.name}, ${c1Putt ?? 'unset'}`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => cyclePutt(player.id, 'c1Putt')}
                  style={({ pressed }) => [
                    styles.statChipBtn,
                    {
                      backgroundColor:
                        c1Putt === 'made'
                          ? colors.birdieBg
                          : c1Putt === 'miss'
                            ? colors.bogeyBg
                            : colors.surfaceAlt,
                      borderColor:
                        c1Putt === 'made'
                          ? colors.birdieBorder
                          : c1Putt === 'miss'
                            ? colors.bogeyBorder
                            : colors.border,
                    },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text
                    style={[
                      styles.statChipText,
                      {
                        color:
                          c1Putt === 'made'
                            ? colors.birdieText
                            : c1Putt === 'miss'
                              ? colors.bogeyText
                              : colors.muted,
                      },
                    ]}
                  >
                    {c1Putt === 'made' ? 'C1 ✓' : c1Putt === 'miss' ? 'C1 ✗' : 'C1'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Circle 2 putt for ${player.name}, ${c2Putt ?? 'unset'}`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => cyclePutt(player.id, 'c2Putt')}
                  style={({ pressed }) => [
                    styles.statChipBtn,
                    {
                      backgroundColor:
                        c2Putt === 'made'
                          ? colors.birdieBg
                          : c2Putt === 'miss'
                            ? colors.bogeyBg
                            : colors.surfaceAlt,
                      borderColor:
                        c2Putt === 'made'
                          ? colors.birdieBorder
                          : c2Putt === 'miss'
                            ? colors.bogeyBorder
                            : colors.border,
                    },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text
                    style={[
                      styles.statChipText,
                      {
                        color:
                          c2Putt === 'made'
                            ? colors.birdieText
                            : c2Putt === 'miss'
                              ? colors.bogeyText
                              : colors.muted,
                      },
                    ]}
                  >
                    {c2Putt === 'made' ? 'C2 ✓' : c2Putt === 'miss' ? 'C2 ✗' : 'C2'}
                  </Text>
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`OB penalties for ${player.name}, ${obCount}`}
                  accessibilityState={{ disabled: locked || !hasSelection }}
                  disabled={locked || !hasSelection}
                  onPress={() => cycleOb(player.id)}
                  style={({ pressed }) => [
                    styles.statChipBtn,
                    {
                      backgroundColor: obCount > 0 ? colors.dangerSoft : colors.surfaceAlt,
                      borderColor: obCount > 0 ? colors.danger : colors.border,
                    },
                    (locked || !hasSelection || pressed) && shared.dim,
                  ]}
                >
                  <Text
                    style={[
                      styles.statChipText,
                      { color: obCount > 0 ? colors.danger : colors.muted },
                    ]}
                  >
                    {obCount > 0 ? `OB +${obCount}` : 'OB'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
          </>
        );

        const sectionNodes = {
          target: targetSection,
          scores: scoresSection,
          sideGames: sideGamesSection,
          caddyBook: caddyBookSection,
          holeRules: holeRulesSection,
        };

        return layoutPrefs.order.map((sectionId) => {
          const node = sectionNodes[sectionId];
          return node ? <React.Fragment key={sectionId}>{node}</React.Fragment> : null;
        });
      })()}

      {/* Hole Navigation */}
      <View style={styles.nav}>
        <View style={shared.flex}>
          <Action
            label="Previous hole"
            variant="secondary"
            disabled={locked || prevHoleIdx === null}
            onPress={() => {
              if (prevHoleIdx === null) return;
              safeUpdate(
                () => moveToHole(round, prevHoleIdx),
                () => resetHoleExpanders(),
              );
            }}
          />
        </View>
        <View style={shared.flex}>
          <Action
            label="Next hole"
            disabled={locked || nextHoleIdx === null}
            onPress={() => {
              if (nextHoleIdx === null) return;
              safeUpdate(
                () => moveToHole(round, nextHoleIdx),
                () => resetHoleExpanders(),
              );
            }}
          />
        </View>
      </View>

      <Action
        label="Finish round"
        variant={complete ? 'primary' : 'ghost'}
        compact={!complete}
        disabled={locked}
        onPress={() => setShowFinishConfirm(true)}
      />

      {!editor && saveProblem}
        </>
      )}

      {/* Exact Score / Skip / Clear Modal */}
      <Modal
        visible={editor !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!locked) setEditor(null);
        }}
      >
        <KeyboardAvoidingView
          style={[styles.scrim, { backgroundColor: colors.scrim }]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <SafeAreaView style={styles.modalSafe}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              contentContainerStyle={[
                styles.modalScroll,
                keyboardHeight > 0 && { paddingBottom: keyboardHeight + 32 },
              ]}
            >
              <View
                style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                accessibilityViewIsModal
              >
                <Text style={shared.eyebrow}>
                  HOLE {round.holes[editor?.holeIndex ?? round.currentHole]?.number ?? (editor?.holeIndex ?? 0) + 1}
                </Text>
                <Text style={shared.sectionTitle}>{editedPlayer?.name}’s strokes</Text>
                <Text style={shared.body}>
                  Include penalty strokes. Leave unplayed with “Clear score”, or mark it skipped.
                </Text>
                <TextInput
                  accessibilityLabel="Total strokes"
                  autoFocus
                  keyboardType="number-pad"
                  returnKeyType="done"
                  placeholder="Strokes"
                  placeholderTextColor={colors.muted}
                  value={editor?.text ?? ''}
                  editable={!locked}
                  style={[shared.input, styles.scoreInput, styles.tabular]}
                  onChangeText={(text) =>
                    setEditor((current) => current && { ...current, text, error: undefined })
                  }
                  onSubmitEditing={() => enterModalScore()}
                />
                {!!editor?.error && (
                  <Text accessibilityRole="alert" style={shared.error}>
                    {editor.error}
                  </Text>
                )}
                <Action
                  label={busy ? 'Saving…' : 'Save score'}
                  disabled={locked}
                  onPress={() => enterModalScore()}
                />
                <View style={styles.nav}>
                  <View style={shared.flex}>
                    <Action
                      label="Skip hole"
                      variant="secondary"
                      disabled={locked}
                      onPress={() => enterModalScore('skipped')}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action
                      label="Clear score"
                      variant="secondary"
                      disabled={locked}
                      onPress={() => enterModalScore(null)}
                    />
                  </View>
                </View>
                <Action
                  label="Cancel"
                  variant="ghost"
                  compact
                  disabled={locked}
                  onPress={() => setEditor(null)}
                />
                {saveProblem}
              </View>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Course Scorecard Grid Modal */}
      <ScorecardGridModal
        visible={showGrid}
        round={round}
        locked={locked}
        onSelectHole={(holeIndex) => {
          setShowGrid(false);
          if (holeIndex !== round.currentHole) {
            safeUpdate(
              () => moveToHole(round, holeIndex),
              () => resetHoleExpanders(),
            );
          }
        }}
        onShare={() => {
          void Share.share({ message: formatRoundSummary(round) }).catch(() => undefined);
        }}
        onClose={() => setShowGrid(false)}
      />

      {/* Manage Card Players / Latecomers Modal */}
      <Modal
        visible={showPlayersModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!locked) setShowPlayersModal(false);
        }}
      >
        <KeyboardAvoidingView
          style={[styles.scrim, { backgroundColor: colors.scrim }]}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <SafeAreaView style={styles.modalSafe}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              contentContainerStyle={[
                styles.modalScroll,
                keyboardHeight > 0 && { paddingBottom: keyboardHeight + 32 },
              ]}
            >
              <View
                style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                accessibilityViewIsModal
              >
                <Text style={shared.eyebrow}>CARD ROSTER · HOLE {hole.number}</Text>
                <Text style={shared.sectionTitle}>Manage card players</Text>
                <Text style={shared.caption}>
                  Add a latecomer, fix a name, or drop someone leaving early without restarting your
                  round.
                </Text>

                {round.players.map((player) => {
                  const pTotals = totals(round, player.id);
                  const isRenaming = renamingPlayer?.id === player.id;
                  return (
                    <View
                      key={player.id}
                      style={[
                        styles.managePlayerRow,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      {isRenaming ? (
                        <View style={shared.row}>
                          <TextInput
                            accessibilityLabel={`Rename ${player.name}`}
                            value={renamingPlayer.text}
                            editable={!locked}
                            autoCapitalize="words"
                            returnKeyType="done"
                            style={shared.input}
                            onChangeText={(text) =>
                              setRenamingPlayer((curr) => (curr ? { ...curr, text } : null))
                            }
                            onSubmitEditing={() => {
                              try {
                                setPlayerModalError('');
                                const updated = renamePlayerInRound(
                                  round,
                                  player.id,
                                  renamingPlayer.text,
                                );
                                onCommitRound(updated, () => setRenamingPlayer(null));
                              } catch (error) {
                                setPlayerModalError((error as Error).message);
                              }
                            }}
                          />
                          <Action
                            label="Save"
                            accessibilityLabel={`Save rename for ${player.name}`}
                            compact
                            disabled={locked || !renamingPlayer.text.trim()}
                            onPress={() => {
                              try {
                                setPlayerModalError('');
                                const updated = renamePlayerInRound(
                                  round,
                                  player.id,
                                  renamingPlayer.text,
                                );
                                onCommitRound(updated, () => setRenamingPlayer(null));
                              } catch (error) {
                                setPlayerModalError((error as Error).message);
                              }
                            }}
                          />
                        </View>
                      ) : (
                        <View style={shared.rowBetween}>
                          <View style={shared.flex}>
                            <Text style={[styles.playerName, { color: colors.text }]} numberOfLines={1}>
                              {player.name}
                            </Text>
                            <Text style={shared.caption}>
                              {pTotals.played} played
                              {pTotals.skipped ? ` · ${pTotals.skipped} skipped` : ''}
                            </Text>
                          </View>
                          <View style={shared.row}>
                            <Chip
                              label="Rename"
                              accessibilityLabel={`Start renaming ${player.name}`}
                              disabled={locked}
                              onPress={() => {
                                setPlayerModalError('');
                                setRenamingPlayer({ id: player.id, text: player.name });
                              }}
                            />
                            {round.players.length > 1 && (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={`Remove ${player.name} from round`}
                                disabled={locked}
                                onPress={() => {
                                  try {
                                    setPlayerModalError('');
                                    const updated = removePlayerFromRound(round, player.id);
                                    onCommitRound(updated);
                                  } catch (error) {
                                    setPlayerModalError((error as Error).message);
                                  }
                                }}
                                style={styles.modalRemoveBtn}
                              >
                                <Text style={[styles.modalRemoveText, { color: colors.danger }]}>
                                  ×
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        </View>
                      )}
                    </View>
                  );
                })}

                <View style={styles.addLateSection}>
                  <Text style={[styles.availTitle, { color: colors.text }]}>Add player / latecomer</Text>
                  {recentPlayers.filter(
                    (rp) =>
                      !round.players.some(
                        (p) => p.name.trim().toLowerCase() === rp.trim().toLowerCase(),
                      ),
                  ).length > 0 && (
                    <View style={shared.wrapRow}>
                      {recentPlayers
                        .filter(
                          (rp) =>
                            !round.players.some(
                              (p) => p.name.trim().toLowerCase() === rp.trim().toLowerCase(),
                            ),
                        )
                        .slice(0, 8)
                        .map((rp) => (
                          <Chip
                            key={rp}
                            label={`+ ${rp}`}
                            accessibilityLabel={`Quick add latecomer ${rp}`}
                            disabled={locked}
                            onPress={() => {
                              try {
                                setPlayerModalError('');
                                const updated = addPlayerToRound(round, {
                                  name: rp,
                                  skipPriorHoles: playPos > 0 && skipPriorForLate,
                                  newId,
                                });
                                onCommitRound(updated, () => onRememberPlayer?.(rp));
                              } catch (error) {
                                setPlayerModalError((error as Error).message);
                              }
                            }}
                          />
                        ))}
                    </View>
                  )}

                  <View style={shared.row}>
                    <TextInput
                      accessibilityLabel="Latecomer player name"
                      placeholder="Player name…"
                      placeholderTextColor={colors.muted}
                      autoCapitalize="words"
                      returnKeyType="done"
                      value={newLatePlayerName}
                      editable={!locked}
                      style={shared.input}
                      onChangeText={(t) => {
                        setNewLatePlayerName(t);
                        setPlayerModalError('');
                      }}
                      onSubmitEditing={() => {
                        const trimmed = newLatePlayerName.trim();
                        if (!trimmed) return;
                        try {
                          setPlayerModalError('');
                          const updated = addPlayerToRound(round, {
                            name: trimmed,
                            skipPriorHoles: playPos > 0 && skipPriorForLate,
                            newId,
                          });
                          onCommitRound(updated, () => {
                            onRememberPlayer?.(trimmed);
                            setNewLatePlayerName('');
                          });
                        } catch (error) {
                          setPlayerModalError((error as Error).message);
                        }
                      }}
                    />
                    <Action
                      label="Add"
                      accessibilityLabel="Add player mid-round"
                      compact
                      disabled={locked || !newLatePlayerName.trim()}
                      onPress={() => {
                        const trimmed = newLatePlayerName.trim();
                        if (!trimmed) return;
                        try {
                          setPlayerModalError('');
                          const updated = addPlayerToRound(round, {
                            name: trimmed,
                            skipPriorHoles: playPos > 0 && skipPriorForLate,
                            newId,
                          });
                          onCommitRound(updated, () => {
                            onRememberPlayer?.(trimmed);
                            setNewLatePlayerName('');
                          });
                        } catch (error) {
                          setPlayerModalError((error as Error).message);
                        }
                      }}
                    />
                  </View>

                  {playPos > 0 && (
                    <Chip
                      label={
                        skipPriorForLate
                          ? `Skip ${playPos} prior ${playPos === 1 ? 'hole' : 'holes'} ✓`
                          : `Leave ${playPos} prior ${playPos === 1 ? 'hole' : 'holes'} blank`
                      }
                      accessibilityLabel="Skip prior holes for new player"
                      selected={skipPriorForLate}
                      disabled={locked}
                      onPress={() => setSkipPriorForLate((v) => !v)}
                    />
                  )}
                </View>

                {!!playerModalError && (
                  <Text accessibilityRole="alert" style={shared.error}>
                    {playerModalError}
                  </Text>
                )}

                <Action
                  label="Done"
                  accessibilityLabel="Close manage card players"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => setShowPlayersModal(false)}
                />
              </View>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Customize Scorecard Layout Modal */}
      <ScorecardLayoutModal
        visible={showLayoutModal}
        prefs={layoutPrefs}
        locked={locked}
        onChange={handleChangeLayoutPrefs}
        onClose={() => setShowLayoutModal(false)}
      />

      {/* Finish Round Confirmation Modal */}
      <Modal
        visible={showFinishConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!locked) setShowFinishConfirm(false);
        }}
      >
        <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
          <SafeAreaView style={styles.modalSafe}>
            <ScrollView contentContainerStyle={styles.modalScroll}>
              <View
                style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                accessibilityViewIsModal
              >
                <Text style={shared.eyebrow}>FINISH ROUND</Text>
                <Text style={shared.sectionTitle}>
                  {complete ? 'Save completed scorecard?' : 'Finish incomplete round?'}
                </Text>
                <Text style={shared.body}>
                  {complete
                    ? 'This scorecard will be archived in Round History so you can start a new round.'
                    : 'Some holes are unplayed or skipped. Finishing preserves those entries without inventing scores and marks the round incomplete.'}
                </Text>
                <Action
                  label={busy ? 'Saving…' : 'Confirm finish round'}
                  disabled={locked}
                  onPress={() => {
                    onCommitRound(finishRound(round), () => {
                      setShowFinishConfirm(false);
                      onFinishSuccess();
                    });
                  }}
                />
                <Action
                  label="Keep playing"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => setShowFinishConfirm(false)}
                />
              </View>
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  roundHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  of: { fontSize: 19, fontWeight: '500' },
  parBadge: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 13,
    alignItems: 'center',
  },
  parText: { fontWeight: '800', fontSize: 14 },
  parHint: { fontSize: 10, fontWeight: '700', opacity: 0.78 },
  parEditValue: { fontSize: 20, fontWeight: '800', minWidth: 30, textAlign: 'center' },
  targetPanel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  targetDivider: { width: 1, height: 34 },
  ctpCard: { gap: 8 },
  ctpStatus: { fontSize: 12, fontWeight: '800' },
  holeRulesBox: { gap: 8 },
  caddyDiscPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  caddyDiscDot: { width: 10, height: 10, borderRadius: 999, borderWidth: 1 },
  caddyDiscText: { fontSize: 12, fontWeight: '700' },
  caddyNoteText: { fontSize: 14, lineHeight: 20 },
  caddyNoteInput: { minHeight: 62, textAlignVertical: 'top' },
  ruleSection: { gap: 3 },
  ruleSectionDivider: { borderTopWidth: 1, paddingTop: 8 },
  selection: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  availTitle: { fontSize: 14, fontWeight: '700' },
  playerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  playerTopRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  statsStrip: {
    flexDirection: 'row',
    gap: 6,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  statChipBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  statChipText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  playerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3 },
  playerName: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  teeOrderBar: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  teeOrderLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  teeOrderList: { fontSize: 13, fontWeight: '700' },
  boxPill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  boxPillText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  relPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  relPillText: { fontSize: 11, fontWeight: '800' },
  stepperGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 21, fontWeight: '800' },
  scoreBox: {
    borderRadius: 11,
    borderWidth: 1.5,
    minWidth: 48,
    height: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  score: { fontSize: 19, fontWeight: '800' },
  ghostScore: { fontSize: 16, fontWeight: '800', lineHeight: 18 },
  ghostParHint: { fontSize: 8, fontWeight: '800', letterSpacing: 0.6, lineHeight: 10 },
  nav: { flexDirection: 'row', gap: 10 },
  scrim: { flex: 1 },
  modalSafe: { flex: 1 },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 20 },
  modalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
    gap: 13,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  scoreInput: { flex: 0, fontSize: 30, textAlign: 'center', minHeight: 68 },
  liveToggleWrap: { gap: 8 },
  liveMiniBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  liveMiniBadge: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  liveMiniText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  holeStatsStrip: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 2,
  },
  holeStatsSummary: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sideGameBox: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  sideGameEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  sideGamePot: { fontSize: 11, fontWeight: '800' },
  sideGameLine: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bonusAceBanner: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  bonusAceTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  bonusAceText: { fontSize: 13, fontWeight: '700' },
  managePlayerRow: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  addLateSection: {
    gap: 8,
    marginTop: 4,
  },
  modalRemoveBtn: {
    minWidth: 34,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRemoveText: {
    fontSize: 22,
    fontWeight: '800',
  },
  holeMetaBadge: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  holeMetaText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  heroRightGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heroCollapseBtn: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  compactHeroBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  compactHeroMain: { fontSize: 15, fontWeight: '800' },
  compactHeroSub: { fontSize: 12, fontWeight: '600', marginTop: 1 },
  compactToggleText: { fontSize: 12, fontWeight: '800' },
  collapsedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  collapsedBarEyebrow: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },
  collapsedBarToggle: { fontSize: 12, fontWeight: '800' },
});
