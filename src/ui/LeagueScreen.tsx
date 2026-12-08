import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { BagTagCard, BagTagLeagueState } from '../bagTags';
import { courseReadiness, sampleCourse, type Course } from '../course';
import {
  applyTemplateToLeagueEvent,
  buildLeagueEventArchiveRecord,
  collectCtpReportsForCourse,
  createLeagueTemplate,
  defaultPriorityHoles,
  formatArchivedEventSummary,
  formatLeagueDrawSummary,
  runMasterShotgunDraw,
  sanitizePriorityHoles,
  type LeagueCard,
  type LeagueEventArchiveRecord,
  type LeagueEventState,
  type LeagueRole,
  type LeagueTemplate,
} from '../league';
import {
  formatSoloRuleLabel,
  formatTeamName,
  type Round,
  type RoundMode,
  type SoloRule,
} from '../round';
import {
  buildDoublesPublishPayload,
  mergeLiveCtpReports,
  normalizeLeagueCode,
  type DecodedLiveLeagueQr,
  type LiveCardParticipantScore,
  type LiveLeagueLocalState,
  type LiveLeagueStatus,
  type PublishLiveLeaguePayload,
} from '../liveLeague';
import { activeBonusAceHoleForCourse, type AcePotState } from '../sideGames';
import type { PuttingLeagueState } from '../puttingLeague';
import type { SeasonLeagueState } from '../season';
import { AcePotCard } from './AcePotCard';
import { BagTagPanel } from './BagTagPanel';
import { DirectorLiveControlsBox } from './DirectorLiveControlsBox';
import { LiveLeagueScanModal } from './LiveLeagueScanModal';
import { LiveLeagueStandingsPanel } from './LiveLeagueStandingsPanel';
import { PuttingLeaguePanel } from './PuttingLeaguePanel';
import { SeasonStandingsPanel } from './SeasonStandingsPanel';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type LeagueMode = 'doubles' | 'bag-tags' | 'putting' | 'season';

type Props = {
  courses: Course[];
  rounds: Round[];
  recentPlayers: string[];
  savedPriorityHoles: Record<string, number[]>;
  leagueEvent: LeagueEventState;
  bagTagState: BagTagLeagueState;
  leagueTemplates: LeagueTemplate[];
  leagueArchive: LeagueEventArchiveRecord[];
  acePot: AcePotState;
  seasonState: SeasonLeagueState;
  puttingState: PuttingLeagueState;
  liveLeagueState: LiveLeagueLocalState;
  liveConfigured: boolean;
  liveSyncing: boolean;
  hasActiveRound: boolean;
  locked: boolean;
  newId: () => string;
  rng?: () => number;
  onUpdateLeagueEvent: (updater: (current: LeagueEventState) => LeagueEventState) => void;
  onUpdateBagTagState: (updater: (current: BagTagLeagueState) => BagTagLeagueState) => void;
  onUpdateAcePot: (updater: (current: AcePotState) => AcePotState) => void;
  onUpdateSeasonState: (updater: (current: SeasonLeagueState) => SeasonLeagueState) => void;
  onUpdatePuttingState: (updater: (current: PuttingLeagueState) => PuttingLeagueState) => void;
  onSaveLeagueTemplate: (template: LeagueTemplate) => void;
  onDeleteLeagueTemplate: (templateId: string) => void;
  onArchiveLeagueEvent: (record: LeagueEventArchiveRecord) => void;
  onDeleteArchivedLeagueEvent: (recordId: string) => void;
  onSavePriorityHoles: (courseId: string, indices: number[]) => void;
  onStartCardRound: (
    course: Course,
    card: LeagueCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) => void;
  onStartBagTagCardRound: (
    course: Course,
    card: BagTagCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) => void;
  onPublishLiveEvent: (payload: PublishLiveLeaguePayload) => Promise<void>;
  onJoinLiveEvent: (eventCode: string) => Promise<void>;
  onClaimLiveCard: (eventCode: string, scorekeeperCode: string) => Promise<void>;
  onRefreshLiveEvent: (eventCode: string) => Promise<void>;
  onSyncLiveLeague: () => Promise<void>;
  onLeaveJoinedLiveEvent: () => void;
  onSyncLiveConfirmedCtpWinners: (winners: Record<string, string>) => void;
  onToggleLiveEventStatus: (nextStatus: LiveLeagueStatus) => Promise<void>;
  onReissueLiveCardCode: (cardId: string) => Promise<void>;
  onOverrideLiveCardScores: (
    cardId: string,
    scores: LiveCardParticipantScore[],
  ) => Promise<void>;
};

export function LeagueScreen({
  courses,
  rounds,
  recentPlayers,
  savedPriorityHoles,
  leagueEvent,
  bagTagState,
  leagueTemplates,
  leagueArchive,
  acePot,
  seasonState,
  puttingState,
  liveLeagueState,
  liveConfigured,
  liveSyncing,
  hasActiveRound,
  locked,
  newId,
  rng = Math.random,
  onUpdateLeagueEvent,
  onUpdateBagTagState,
  onUpdateAcePot,
  onUpdateSeasonState,
  onUpdatePuttingState,
  onSaveLeagueTemplate,
  onDeleteLeagueTemplate,
  onArchiveLeagueEvent,
  onDeleteArchivedLeagueEvent,
  onSavePriorityHoles,
  onStartCardRound,
  onStartBagTagCardRound,
  onPublishLiveEvent,
  onJoinLiveEvent,
  onClaimLiveCard,
  onRefreshLiveEvent,
  onSyncLiveLeague,
  onLeaveJoinedLiveEvent,
  onSyncLiveConfirmedCtpWinners,
  onToggleLiveEventStatus,
  onReissueLiveCardCode,
  onOverrideLiveCardScores,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const playableCourses = useMemo(
    () => [sampleCourse, ...courses].filter((c) => courseReadiness(c).isComplete),
    [courses],
  );

  const selectedCourse =
    playableCourses.find((c) => c.id === leagueEvent.courseId) ?? playableCourses[0] ?? sampleCourse;

  const [role, setRole] = useState<LeagueRole>('player');
  const [leagueMode, setLeagueMode] = useState<LeagueMode>('doubles');
  const [playerSearch, setPlayerSearch] = useState('');
  const [newPlayerName, setNewPlayerName] = useState('');
  const [drawError, setDrawError] = useState('');
  const [joinEventCode, setJoinEventCode] = useState('');
  const [joinCardCode, setJoinCardCode] = useState('');
  const [showQrScanner, setShowQrScanner] = useState(false);
  const [useSkillPools, setUseSkillPools] = useState(false);
  const [liveActionError, setLiveActionError] = useState('');
  const [templateName, setTemplateName] = useState('');
  const [activeTemplateTitle, setActiveTemplateTitle] = useState('');
  const [templateNotice, setTemplateNotice] = useState('');
  const [archiveNotice, setArchiveNotice] = useState('');

  const activeDoublesLive =
    liveLeagueState.hosted && liveLeagueState.hosted.snapshot.format === 'doubles'
      ? liveLeagueState.hosted
      : null;
  const activeStandingsSnapshot =
    liveLeagueState.joined?.snapshot ?? liveLeagueState.hosted?.snapshot ?? null;

  const priorityHoles = useMemo(() => {
    const saved = savedPriorityHoles[selectedCourse.id];
    if (saved && saved.length > 0) {
      const cleaned = sanitizePriorityHoles(saved, selectedCourse.holes.length);
      if (cleaned.length > 0) return cleaned;
    }
    return defaultPriorityHoles(selectedCourse.holes.length);
  }, [savedPriorityHoles, selectedCourse]);

  const validCtpHoles = useMemo(
    () =>
      leagueEvent.ctpHoleIndices
        .filter((idx) => idx >= 0 && idx < selectedCourse.holes.length)
        .sort((a, b) => a - b),
    [leagueEvent.ctpHoleIndices, selectedCourse.holes.length],
  );

  const ctpReportsByHole = useMemo(
    () =>
      mergeLiveCtpReports(
        collectCtpReportsForCourse(selectedCourse.id, rounds),
        liveLeagueState.hosted?.snapshot ?? null,
      ),
    [selectedCourse.id, rounds, liveLeagueState.hosted?.snapshot],
  );

  const buyInAmount = useMemo(() => {
    const n = Number(leagueEvent.buyInText.trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [leagueEvent.buyInText]);

  const paidCount = leagueEvent.attendees.filter((a) => a.paid).length;
  const buyInSummary =
    leagueEvent.attendees.length > 0
      ? buyInAmount > 0
        ? `${paidCount}/${leagueEvent.attendees.length} paid ($${(paidCount * buyInAmount).toFixed(0)} pot)`
        : `${paidCount}/${leagueEvent.attendees.length} paid`
      : '';

  function addAttendee(rawName: string) {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    onUpdateLeagueEvent((curr) => ({
      ...curr,
      courseId: selectedCourse.id,
      attendees: [...curr.attendees, { id: newId(), name: trimmed, paid: false }],
      drawResult: null,
    }));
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
    onUpdateLeagueEvent((curr) => ({ ...curr, drawResult: null }));
  }

  function toggleCtpHole(holeIndex: number) {
    onUpdateLeagueEvent((curr) => {
      const exists = curr.ctpHoleIndices.includes(holeIndex);
      const next = exists
        ? curr.ctpHoleIndices.filter((idx) => idx !== holeIndex)
        : [...curr.ctpHoleIndices, holeIndex].sort((a, b) => a - b);
      return { ...curr, courseId: selectedCourse.id, ctpHoleIndices: next };
    });
  }

  function handleMasterRandomize() {
    const roster = leagueEvent.attendees.map((a) => a.name.trim()).filter(Boolean);
    if (roster.length < 2) {
      setDrawError('Check in at least 2 players before running the shotgun draw.');
      return;
    }
    try {
      setDrawError('');
      const poolA = useSkillPools
        ? leagueEvent.attendees
            .filter((a) => (a.pool ?? 'A') === 'A')
            .map((a) => a.name.trim())
            .filter(Boolean)
        : undefined;
      const poolB = useSkillPools
        ? leagueEvent.attendees
            .filter((a) => a.pool === 'B')
            .map((a) => a.name.trim())
            .filter(Boolean)
        : undefined;
      const result = runMasterShotgunDraw({
        roster,
        poolA,
        poolB,
        priorityHoleIndices: priorityHoles,
        holeCount: selectedCourse.holes.length,
        holeNumbers: selectedCourse.holes.map((h) => h.number),
        rng,
      });
      onUpdateLeagueEvent((curr) => ({
        ...curr,
        courseId: selectedCourse.id,
        drawResult: result,
      }));
    } catch (error) {
      setDrawError((error as Error).message);
    }
  }

  function setSoloRule(cardIdx: number, teamIdx: number, rule: SoloRule) {
    onUpdateLeagueEvent((curr) => {
      if (!curr.drawResult) return curr;
      return {
        ...curr,
        drawResult: {
          ...curr.drawResult,
          cards: curr.drawResult.cards.map((card, cIdx) =>
            cIdx === cardIdx
              ? {
                  ...card,
                  teams: card.teams.map((team, tIdx) =>
                    tIdx === teamIdx ? { ...team, soloRule: rule } : team,
                  ),
                }
              : card,
          ),
        },
      };
    });
  }

  function confirmCtpWinner(holeIndex: number, winnerName: string | null) {
    onUpdateLeagueEvent((curr) => {
      const nextWinners = { ...curr.confirmedCtpWinners };
      if (winnerName && winnerName.trim()) {
        nextWinners[String(holeIndex)] = winnerName.trim();
      } else {
        delete nextWinners[String(holeIndex)];
      }
      onSyncLiveConfirmedCtpWinners(nextWinners);
      return { ...curr, confirmedCtpWinners: nextWinners };
    });
  }

  async function handleJoinSubmit() {
    const code = normalizeLeagueCode(joinEventCode);
    if (code.length < 4) {
      setLiveActionError('Enter the 6-character Event Code from your League Director.');
      return;
    }
    setLiveActionError('');
    try {
      await onJoinLiveEvent(code);
    } catch (error) {
      setLiveActionError((error as Error).message);
    }
  }

  async function handleClaimSubmit() {
    const code = normalizeLeagueCode(joinEventCode);
    const cardCode = normalizeLeagueCode(joinCardCode);
    if (code.length < 4 || cardCode.length < 4) {
      setLiveActionError('Enter both the Event Code and your 4-character Card Scorekeeper Code.');
      return;
    }
    setLiveActionError('');
    try {
      await onClaimLiveCard(code, cardCode);
    } catch (error) {
      setLiveActionError((error as Error).message);
    }
  }

  async function handleQrDetected(decoded: DecodedLiveLeagueQr) {
    setJoinEventCode(decoded.eventCode);
    setJoinCardCode(decoded.cardCode ?? '');
    setLiveActionError('');
    try {
      if (decoded.cardCode) {
        await onClaimLiveCard(decoded.eventCode, decoded.cardCode);
      } else {
        await onJoinLiveEvent(decoded.eventCode);
      }
    } catch (error) {
      setLiveActionError((error as Error).message);
    }
  }

  async function handleGoLive(payload: PublishLiveLeaguePayload) {
    setLiveActionError('');
    try {
      await onPublishLiveEvent(payload);
    } catch (error) {
      setLiveActionError((error as Error).message);
    }
  }

  function handleSaveCurrentTemplate() {
    try {
      const tpl = createLeagueTemplate(
        {
          name: templateName,
          format: leagueMode === 'bag-tags' ? 'bag-tags' : 'doubles',
          courseId: selectedCourse.id,
          priorityHoleIndices: priorityHoles,
          ctpHoleIndices: validCtpHoles,
          buyInText: leagueEvent.buyInText,
          roundMode: leagueEvent.roundMode,
          ...(leagueMode === 'bag-tags' ? { bagTagSettings: bagTagState.settings } : {}),
        },
        newId,
      );
      onSaveLeagueTemplate(tpl);
      setActiveTemplateTitle(tpl.name);
      setTemplateName('');
      setTemplateNotice(`Saved “${tpl.name}” defaults. Event edits stay separate from this template.`);
    } catch (error) {
      setTemplateNotice((error as Error).message);
    }
  }

  function handleApplyTemplate(tpl: LeagueTemplate) {
    const targetCourse = playableCourses.find((c) => c.id === tpl.courseId) ?? selectedCourse;
    if (tpl.priorityHoleIndices.length > 0) {
      onSavePriorityHoles(
        targetCourse.id,
        sanitizePriorityHoles(tpl.priorityHoleIndices, targetCourse.holes.length),
      );
    }
    onUpdateLeagueEvent((curr) =>
      applyTemplateToLeagueEvent({ ...tpl, courseId: targetCourse.id }, curr),
    );
    if (tpl.format === 'bag-tags' && tpl.bagTagSettings) {
      onUpdateBagTagState((curr) => ({
        ...curr,
        settings: { ...tpl.bagTagSettings! },
      }));
    }
    setLeagueMode(tpl.format);
    setActiveTemplateTitle(tpl.name);
    setTemplateNotice(
      `Loaded “${tpl.name}” into tonight’s event. Any adjustments below only apply to tonight.`,
    );
    setArchiveNotice('');
  }

  function handleArchiveCurrentDoublesEvent() {
    try {
      const record = buildLeagueEventArchiveRecord({
        title: activeTemplateTitle || `${selectedCourse.name} Doubles`,
        course: selectedCourse,
        event: leagueEvent,
        liveEventCode: activeDoublesLive?.snapshot.eventCode,
        newId,
      });
      onArchiveLeagueEvent(record);
      onUpdateLeagueEvent((curr) => ({
        ...curr,
        drawResult: null,
        confirmedCtpWinners: {},
        attendees: curr.attendees.map((a) => ({ ...a, paid: false })),
      }));
      setArchiveNotice(
        `Archived “${record.title}” (${record.attendeeCount} players${
          record.totalPot > 0 ? ` · $${record.totalPot.toFixed(0)} pot` : ''
        }${record.ctpWinners.length > 0 ? ` · ${record.ctpWinners.length} CTP` : ''}).`,
      );
    } catch (error) {
      setDrawError((error as Error).message);
    }
  }

  const drawResult = leagueEvent.drawResult;
  const searchTerm = playerSearch.trim().toLowerCase();
  const visiblePlayerCards = useMemo(() => {
    if (!drawResult) return [];
    if (!searchTerm) return drawResult.cards;
    return drawResult.cards.filter((card) =>
      card.teams.some((team) =>
        team.members.some((member) => member.toLowerCase().includes(searchTerm)),
      ),
    );
  }, [drawResult, searchTerm]);

  const ctpHoleNumbers = validCtpHoles.map(
    (idx) => selectedCourse.holes[idx]?.number ?? idx + 1,
  );

  const seasonAttendeeNames = useMemo(() => {
    const bagTagCheckedIn = Object.values(bagTagState.checkIns)
      .map((ci) => bagTagState.members.find((m) => m.id === ci.memberId)?.name ?? '')
      .filter(Boolean);
    const doublesNames = leagueEvent.attendees.map((a) => a.name.trim()).filter(Boolean);
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const name of [...doublesNames, ...bagTagCheckedIn]) {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(name);
      }
    }
    return combined;
  }, [leagueEvent.attendees, bagTagState.checkIns, bagTagState.members]);

  return (
    <>
      <SegmentedControl<LeagueRole>
        options={[
          { value: 'player', label: 'Player' },
          { value: 'director', label: 'Director' },
        ]}
        value={role}
        disabled={locked}
        onChange={setRole}
      />

      <SegmentedControl<LeagueMode>
        options={[
          { value: 'doubles', label: 'Doubles' },
          { value: 'bag-tags', label: 'Bag Tags' },
          { value: 'putting', label: 'Putting' },
          { value: 'season', label: 'Season' },
        ]}
        value={leagueMode}
        disabled={locked}
        onChange={setLeagueMode}
      />

      {leagueMode !== 'season' && leagueMode !== 'putting' && (
        <AcePotCard
          role={role}
          course={selectedCourse}
          attendeeNames={leagueEvent.attendees.map((a) => a.name.trim()).filter(Boolean)}
          paidAttendeeCount={paidCount}
          acePot={acePot}
          locked={locked}
          newId={newId}
          rng={rng}
          onUpdateAcePot={onUpdateAcePot}
        />
      )}

      {role === 'director' && leagueMode !== 'season' && leagueMode !== 'putting' && (
        <View style={shared.card}>
          <Text style={shared.eyebrow}>REUSABLE LEAGUE DEFAULTS</Text>
          <Text style={shared.sectionTitle}>League templates</Text>
          <Text style={shared.caption}>
            Save recurring setups (course, starting holes, CTPs, buy-in, tag rules). Loading a
            template starts a fresh event without overwriting saved defaults.
          </Text>

          {leagueTemplates.length > 0 && (
            <View style={styles.templateList}>
              {leagueTemplates.map((tpl) => {
                const tplCourse = playableCourses.find((c) => c.id === tpl.courseId);
                return (
                  <View
                    key={tpl.id}
                    style={[
                      styles.templateRow,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <View style={shared.flex}>
                      <Text style={[styles.teamLabel, { color: colors.text }]} numberOfLines={1}>
                        {tpl.name}
                      </Text>
                      <Text style={shared.caption}>
                        {tpl.format === 'bag-tags' ? 'Bag Tags' : 'Doubles'} ·{' '}
                        {tplCourse?.name ?? 'Course'}
                        {tpl.ctpHoleIndices.length > 0 ? ` · ${tpl.ctpHoleIndices.length} CTP` : ''}
                        {tpl.buyInText ? ` · $${tpl.buyInText}` : ''}
                      </Text>
                    </View>
                    <Action
                      label="Load"
                      accessibilityLabel={`Load league template ${tpl.name}`}
                      variant="secondary"
                      compact
                      disabled={locked}
                      onPress={() => handleApplyTemplate(tpl)}
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Delete league template ${tpl.name}`}
                      disabled={locked}
                      onPress={() => onDeleteLeagueTemplate(tpl.id)}
                      style={styles.removeBtn}
                    >
                      <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
          )}

          <View style={shared.row}>
            <TextInput
              accessibilityLabel="League template name"
              placeholder={
                leagueMode === 'bag-tags' ? 'e.g. Sunday Bag Tags' : 'e.g. Thursday Doubles'
              }
              placeholderTextColor={colors.muted}
              value={templateName}
              editable={!locked}
              returnKeyType="done"
              style={shared.input}
              onChangeText={(text) => {
                setTemplateName(text);
                setTemplateNotice('');
              }}
              onSubmitEditing={handleSaveCurrentTemplate}
            />
            <Action
              label="Save"
              accessibilityLabel="Save league template"
              variant="secondary"
              compact
              disabled={locked || !templateName.trim()}
              onPress={handleSaveCurrentTemplate}
            />
          </View>

          {!!templateNotice && <Text style={shared.caption}>{templateNotice}</Text>}
        </View>
      )}

      {role === 'player' && liveConfigured && leagueMode !== 'season' && leagueMode !== 'putting' && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>LIVE MULTI-CARD LEAGUE</Text>
              <Text style={shared.sectionTitle}>Join live league event</Text>
            </View>
            <Action
              label="Scan QR"
              accessibilityLabel="Scan live league QR code"
              variant="secondary"
              compact
              disabled={locked || liveSyncing}
              onPress={() => setShowQrScanner(true)}
            />
          </View>
          <Text style={shared.caption}>
            Scan the Director’s QR code, or enter the Event Code below to follow live standings (add
            your 4-character Card Code if you’re keeping score).
          </Text>
          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Live event code"
              placeholder="Event code (e.g. HZ7K2M)"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              value={joinEventCode}
              editable={!locked && !liveSyncing}
              style={shared.input}
              onChangeText={(text) => {
                setJoinEventCode(text.toUpperCase());
                setLiveActionError('');
              }}
            />
            <TextInput
              accessibilityLabel="Card scorekeeper code"
              placeholder="Card code"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="done"
              value={joinCardCode}
              editable={!locked && !liveSyncing}
              style={[shared.input, styles.cardCodeInput]}
              onChangeText={(text) => {
                setJoinCardCode(text.toUpperCase());
                setLiveActionError('');
              }}
            />
          </View>
          {!!liveActionError && (
            <Text accessibilityRole="alert" style={shared.error}>
              {liveActionError}
            </Text>
          )}
          <View style={shared.row}>
            <View style={shared.flex}>
              <Action
                label={liveSyncing ? 'Loading…' : 'View live standings'}
                accessibilityLabel="View live standings"
                variant="secondary"
                compact
                disabled={locked || liveSyncing || normalizeLeagueCode(joinEventCode).length < 4}
                onPress={() => void handleJoinSubmit()}
              />
            </View>
            <View style={shared.flex}>
              <Action
                label={liveSyncing ? 'Claiming…' : 'Claim & score card'}
                accessibilityLabel="Claim and score live card"
                compact
                disabled={
                  locked ||
                  liveSyncing ||
                  normalizeLeagueCode(joinEventCode).length < 4 ||
                  normalizeLeagueCode(joinCardCode).length < 4
                }
                onPress={() => void handleClaimSubmit()}
              />
            </View>
          </View>
        </View>
      )}

      {role === 'player' && activeStandingsSnapshot && leagueMode !== 'season' && leagueMode !== 'putting' && (
        <>
          <LiveLeagueStandingsPanel
            snapshot={activeStandingsSnapshot}
            myCardId={liveLeagueState.joined?.claimedCardId ?? null}
            pendingSyncCount={liveLeagueState.pendingSyncs.length}
            lastSyncError={liveLeagueState.lastSyncError}
            syncing={liveSyncing}
            onRefresh={() => void onRefreshLiveEvent(activeStandingsSnapshot.eventCode)}
            onSyncNow={() => void onSyncLiveLeague()}
          />
          {liveLeagueState.joined && (
            <Action
              label="Leave joined live event"
              variant="ghost"
              compact
              disabled={locked}
              onPress={onLeaveJoinedLiveEvent}
            />
          )}
        </>
      )}

      {leagueMode === 'putting' ? (
        <PuttingLeaguePanel
          role={role}
          recentPlayers={recentPlayers}
          puttingState={puttingState}
          locked={locked}
          newId={newId}
          rng={rng}
          onUpdatePuttingState={onUpdatePuttingState}
        />
      ) : leagueMode === 'season' ? (
        <SeasonStandingsPanel
          role={role}
          course={selectedCourse}
          rounds={rounds}
          attendeeNames={seasonAttendeeNames}
          confirmedCtpWinners={leagueEvent.confirmedCtpWinners}
          liveSnapshot={activeStandingsSnapshot}
          seasonState={seasonState}
          locked={locked}
          newId={newId}
          onUpdateSeasonState={onUpdateSeasonState}
        />
      ) : leagueMode === 'bag-tags' ? (
        <BagTagPanel
          role={role}
          course={selectedCourse}
          priorityHoles={priorityHoles}
          ctpHoleIndices={validCtpHoles}
          roundMode={leagueEvent.roundMode}
          rounds={rounds}
          bagTagState={bagTagState}
          liveHosted={liveLeagueState.hosted}
          liveConfigured={liveConfigured}
          liveSyncing={liveSyncing}
          liveError={liveActionError || liveLeagueState.lastSyncError}
          locked={locked}
          newId={newId}
          rng={rng}
          onSwitchRole={setRole}
          onUpdateBagTagState={onUpdateBagTagState}
          onStartBagTagCardRound={onStartBagTagCardRound}
          onPublishLiveEvent={handleGoLive}
          onRefreshLiveEvent={onRefreshLiveEvent}
          onToggleLiveEventStatus={onToggleLiveEventStatus}
          onReissueLiveCardCode={onReissueLiveCardCode}
          onOverrideLiveCardScores={onOverrideLiveCardScores}
        />
      ) : role === 'player' ? (
        <>
          <View style={shared.hero}>
            <Text style={shared.heroTag}>LEAGUE NIGHT · PLAYER VIEW</Text>
            <Text style={shared.heroTitle}>{selectedCourse.name}</Text>
            <Text style={shared.heroBody}>
              {drawResult
                ? `${drawResult.cards.length} starting ${drawResult.cards.length === 1 ? 'card' : 'cards'} · ${drawResult.cards.reduce((s, c) => s + c.teams.length, 0)} teams${validCtpHoles.length > 0 ? ` · ${validCtpHoles.length} CTP ${validCtpHoles.length === 1 ? 'hole' : 'holes'}` : ''}`
                : 'Find your starting hole, partner, and active CTP holes once the director runs the draw.'}
            </Text>
          </View>

          {validCtpHoles.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>CTP prize holes</Text>
              <Text style={shared.caption}>
                Log individual flag claims right from your card’s scorecard when you reach a CTP hole.
              </Text>
              {validCtpHoles.map((holeIdx) => {
                const holeNum = selectedCourse.holes[holeIdx]?.number ?? holeIdx + 1;
                const reports = ctpReportsByHole[holeIdx] ?? [];
                const latest = reports[reports.length - 1];
                const confirmed = leagueEvent.confirmedCtpWinners[String(holeIdx)];
                return (
                  <View
                    key={holeIdx}
                    style={[
                      styles.ctpRow,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <View style={[styles.ctpBadge, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.ctpBadgeText, { color: colors.accentSoftText }]}>
                        CTP H{holeNum}
                      </Text>
                    </View>
                    <View style={shared.flex}>
                      <Text style={[styles.teamLabel, { color: colors.text }]}>
                        {confirmed
                          ? `Confirmed winner: ${confirmed}`
                          : latest
                            ? `Current flag: ${latest.playerName}`
                            : 'Open — no flag reported yet'}
                      </Text>
                      {reports.length > 0 && (
                        <Text style={shared.caption}>
                          {reports.length} flag {reports.length === 1 ? 'report' : 'reports'} logged
                        </Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {!drawResult ? (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>No league draw active yet</Text>
              <Text style={shared.body}>
                Once the League Director checks in players and runs Master Randomize, every card’s
                starting hole and team pairings will appear right here.
              </Text>
              <Action
                label="Open Director setup"
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => setRole('director')}
              />
            </View>
          ) : (
            <View style={shared.card}>
              <View style={shared.rowBetween}>
                <Text style={shared.sectionTitle}>Tonight’s cards</Text>
                <Text style={shared.caption}>
                  {leagueEvent.roundMode === 'random' ? 'Randomized holes' : 'Fixed layout'}
                </Text>
              </View>

              <TextInput
                accessibilityLabel="Find player in league cards"
                placeholder="Find your name…"
                placeholderTextColor={colors.muted}
                value={playerSearch}
                editable={!locked}
                style={shared.input}
                onChangeText={setPlayerSearch}
              />

              {visiblePlayerCards.length === 0 ? (
                <Text style={shared.caption}>No card matches “{playerSearch.trim()}”.</Text>
              ) : (
                visiblePlayerCards.map((card) => (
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
                          {
                            backgroundColor:
                              card.teams.length >= 3 ? colors.accentSoft : colors.parBg,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.cardBadgeText,
                            {
                              color:
                                card.teams.length >= 3 ? colors.accentSoftText : colors.parText,
                            },
                          ]}
                        >
                          {card.teams.length} {card.teams.length === 1 ? 'TEAM' : 'TEAMS'}
                        </Text>
                      </View>
                    </View>

                    {card.teams.map((team, tIdx) => (
                      <View key={tIdx} style={shared.rowBetween}>
                        <Text style={[styles.teamLabel, { color: colors.text }]}>
                          • {formatTeamName(team.members)}
                        </Text>
                        {team.members.length === 1 && (
                          <Text style={shared.caption}>
                            Solo · {formatSoloRuleLabel(team.soloRule ?? 'mulligan')}
                          </Text>
                        )}
                      </View>
                    ))}

                    <Action
                      label={`Start Hole ${card.startingHoleNumber} scorecard`}
                      compact
                      disabled={locked}
                      onPress={() =>
                        onStartCardRound(selectedCourse, card, leagueEvent.roundMode, validCtpHoles)
                      }
                    />
                  </View>
                ))
              )}
            </View>
          )}

          {leagueArchive.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.eyebrow}>PAST EVENTS</Text>
              <Text style={shared.sectionTitle}>League archive ({leagueArchive.length})</Text>
              {leagueArchive.slice(0, 8).map((rec) => (
                <View
                  key={rec.id}
                  style={[
                    styles.cardBox,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <View style={shared.rowBetween}>
                    <View style={shared.flex}>
                      <Text style={[styles.cardHoleTitle, { color: colors.text }]}>{rec.title}</Text>
                      <Text style={shared.caption}>
                        {new Date(rec.dateIso).toLocaleDateString()} · {rec.courseName} ·{' '}
                        {rec.attendeeCount} players
                      </Text>
                    </View>
                    <Action
                      label="Share"
                      accessibilityLabel={`Share archived event ${rec.title}`}
                      variant="ghost"
                      compact
                      onPress={() => {
                        void Share.share({
                          message: formatArchivedEventSummary(rec, false),
                        }).catch(() => undefined);
                      }}
                    />
                  </View>
                  {rec.ctpWinners.length > 0 && (
                    <Text style={shared.caption}>
                      CTP winners:{' '}
                      {rec.ctpWinners
                        .map((w) => `H${w.holeNumber} ${w.winnerName}`)
                        .join(' · ')}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </>
      ) : (
        <>
          <View style={shared.hero}>
            <Text style={shared.heroTag}>LEAGUE DIRECTOR · SETUP &amp; MANAGEMENT</Text>
            <Text style={shared.heroTitle}>Director Console</Text>
            <Text style={shared.heroBody}>
              Configure priority starting holes, mark CTP prize holes, check in players &amp;
              buy-ins, and run Master Randomize.
            </Text>
          </View>

          {hasActiveRound && (
            <View style={shared.noteBox}>
              <Text style={shared.noteTitle}>ACTIVE ROUND IN PROGRESS</Text>
              <Text style={shared.noteText}>
                Starting a card scorecard below will replace your current active round unless you
                finish it first.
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
                  onPress={() =>
                    onUpdateLeagueEvent((curr) => ({
                      ...curr,
                      courseId: course.id,
                      ctpHoleIndices: [],
                      drawResult: null,
                      confirmedCtpWinners: {},
                    }))
                  }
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
                  onSavePriorityHoles(
                    selectedCourse.id,
                    defaultPriorityHoles(selectedCourse.holes.length),
                  );
                  onUpdateLeagueEvent((curr) => ({ ...curr, drawResult: null }));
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

          {/* CTP Prize Hole Designation */}
          <View style={shared.card}>
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={shared.sectionTitle}>CTP prize holes (tonight)</Text>
                <Text style={shared.caption}>
                  Marked separately from shared course data. Players see the CTP notice regardless
                  of starting hole.
                </Text>
              </View>
              {validCtpHoles.length > 0 && (
                <Action
                  label="Clear"
                  accessibilityLabel="Clear CTP holes"
                  variant="ghost"
                  compact
                  disabled={locked}
                  onPress={() =>
                    onUpdateLeagueEvent((curr) => ({
                      ...curr,
                      ctpHoleIndices: [],
                      confirmedCtpWinners: {},
                    }))
                  }
                />
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.holeStrip}
            >
              {selectedCourse.holes.map((hole, idx) => {
                const isCtp = validCtpHoles.includes(idx);
                return (
                  <Pressable
                    key={hole.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Toggle CTP hole ${hole.number}`}
                    accessibilityState={{ selected: isCtp, disabled: locked }}
                    disabled={locked}
                    onPress={() => toggleCtpHole(idx)}
                    style={[
                      styles.holePill,
                      {
                        backgroundColor: isCtp ? colors.accent : colors.surfaceAlt,
                        borderColor: isCtp ? colors.accent : colors.border,
                      },
                      locked && shared.dim,
                    ]}
                  >
                    <Text
                      style={[
                        styles.holePillNum,
                        { color: isCtp ? colors.accentText : colors.text },
                      ]}
                    >
                      H{hole.number}
                    </Text>
                    {isCtp && (
                      <Text style={[styles.holePillRank, { color: colors.accentText }]}>CTP</Text>
                    )}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Attendance & Buy-In Check-In */}
          <View style={shared.card}>
            <View style={shared.rowBetween}>
              <Text style={shared.sectionTitle}>Attendance ({leagueEvent.attendees.length})</Text>
              {!!buyInSummary && <Text style={shared.caption}>{buyInSummary}</Text>}
            </View>

            <View style={shared.row}>
              <TextInput
                accessibilityLabel="Buy-in amount"
                keyboardType="decimal-pad"
                placeholder="Buy-in $ (optional)"
                placeholderTextColor={colors.muted}
                value={leagueEvent.buyInText}
                editable={!locked}
                style={[shared.input, styles.buyInInput]}
                onChangeText={(buyInText) =>
                  onUpdateLeagueEvent((curr) => ({ ...curr, buyInText }))
                }
              />
              <Text style={[shared.caption, shared.flex]}>
                Collect cash/Venmo outside the app and tap Paid below.
              </Text>
            </View>

            <SegmentedControl<string>
              options={[
                { value: 'open', label: 'Open random draw' },
                { value: 'ab', label: 'A / B skill pools' },
              ]}
              value={useSkillPools ? 'ab' : 'open'}
              disabled={locked}
              onChange={(val) => setUseSkillPools(val === 'ab')}
            />
            {useSkillPools && (
              <Text style={shared.caption}>
                A-pool players pair randomly with B-pool players. Odd solo player is still picked
                randomly across everyone.
              </Text>
            )}

            {recentPlayers.length > 0 && (
              <View style={styles.recentWrap}>
                <Text style={shared.caption}>Recent players (tap to check in):</Text>
                <View style={shared.wrapRow}>
                  {recentPlayers.map((recent) => {
                    const lower = recent.toLowerCase();
                    const checkedIn = leagueEvent.attendees.some(
                      (a) => a.name.trim().toLowerCase() === lower,
                    );
                    return (
                      <Chip
                        key={recent}
                        label={`Check in ${recent}`}
                        selected={checkedIn}
                        disabled={locked}
                        onPress={() => {
                          if (checkedIn) {
                            onUpdateLeagueEvent((curr) => ({
                              ...curr,
                              attendees: curr.attendees.filter(
                                (a) => a.name.trim().toLowerCase() !== lower,
                              ),
                              drawResult: null,
                            }));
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

            {leagueEvent.attendees.map((person) => (
              <View
                key={person.id}
                style={[styles.attendeeRow, { borderBottomColor: colors.border }]}
              >
                <Text style={[styles.attendeeName, { color: colors.text }]} numberOfLines={1}>
                  {person.name}
                </Text>
                <View style={shared.row}>
                  {useSkillPools && (
                    <Chip
                      label={`Pool ${person.pool ?? 'A'}`}
                      accessibilityLabel={`Toggle skill pool for ${person.name}`}
                      selected={(person.pool ?? 'A') === 'A'}
                      disabled={locked}
                      onPress={() =>
                        onUpdateLeagueEvent((curr) => ({
                          ...curr,
                          attendees: curr.attendees.map((item) =>
                            item.id === person.id
                              ? { ...item, pool: (item.pool ?? 'A') === 'A' ? 'B' : 'A' }
                              : item,
                          ),
                          drawResult: null,
                        }))
                      }
                    />
                  )}
                  <Chip
                    label={person.paid ? 'Paid ✓' : 'Unpaid'}
                    selected={person.paid}
                    disabled={locked}
                    onPress={() =>
                      onUpdateLeagueEvent((curr) => ({
                        ...curr,
                        attendees: curr.attendees.map((item) =>
                          item.id === person.id ? { ...item, paid: !item.paid } : item,
                        ),
                      }))
                    }
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${person.name} from check-in`}
                    disabled={locked}
                    onPress={() =>
                      onUpdateLeagueEvent((curr) => ({
                        ...curr,
                        attendees: curr.attendees.filter((item) => item.id !== person.id),
                        drawResult: null,
                      }))
                    }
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
              disabled={locked || leagueEvent.attendees.length < 2}
              onPress={handleMasterRandomize}
            />
          </View>

          {/* Generated Shotgun Cards (Director Controls) */}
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
                      message: formatLeagueDrawSummary(
                        selectedCourse.name,
                        drawResult,
                        buyInSummary,
                        ctpHoleNumbers,
                        activeBonusAceHoleForCourse(acePot, selectedCourse.id)?.holeNumber ?? null,
                      ),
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
                value={leagueEvent.roundMode}
                disabled={locked}
                onChange={(roundMode) =>
                  onUpdateLeagueEvent((curr) => ({ ...curr, roundMode }))
                }
              />

              {liveConfigured && (
                activeDoublesLive ? (
                  <DirectorLiveControlsBox
                    hosted={activeDoublesLive}
                    syncing={liveSyncing}
                    locked={locked}
                    error={liveActionError || liveLeagueState.lastSyncError}
                    onRefresh={onRefreshLiveEvent}
                    onToggleStatus={onToggleLiveEventStatus}
                    onReissueCardCode={onReissueLiveCardCode}
                    onOverrideCardScores={onOverrideLiveCardScores}
                  />
                ) : (
                  <View
                    style={[
                      styles.cardBox,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <Text style={shared.eyebrow}>LIVE MULTI-CARD SYNC</Text>
                    <Text style={shared.caption}>
                      Go live so every card can score on their own phone and view provisional league
                      standings from inside their scorecard.
                    </Text>
                    {!!liveActionError && <Text style={shared.error}>{liveActionError}</Text>}
                    <Action
                      label={liveSyncing ? 'Going live…' : 'Go live (Event & Card codes)'}
                      accessibilityLabel="Go live with doubles event"
                      variant="secondary"
                      compact
                      disabled={locked || liveSyncing}
                      onPress={() => {
                        const payload = buildDoublesPublishPayload({
                          course: selectedCourse,
                          cards: drawResult.cards,
                          roundMode: leagueEvent.roundMode,
                          ctpHoleIndices: validCtpHoles,
                        });
                        void handleGoLive(payload);
                      }}
                    />
                  </View>
                )
              )}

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
                              <View
                                style={[styles.soloBadge, { backgroundColor: colors.accentSoft }]}
                              >
                                <Text
                                  style={[styles.soloBadgeText, { color: colors.accentSoftText }]}
                                >
                                  SOLO
                                </Text>
                              </View>
                            )}
                          </View>
                          {isSolo && (
                            <View style={styles.soloOptions}>
                              <Text style={shared.caption}>
                                Solo choice (locked for round):{' '}
                                {formatSoloRuleLabel(team.soloRule ?? 'mulligan')}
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
                      onPress={() =>
                        onStartCardRound(
                          selectedCourse,
                          card,
                          leagueEvent.roundMode,
                          validCtpHoles,
                        )
                      }
                    />
                  </View>
                );
              })}

              <Action
                label="Archive event & start fresh"
                accessibilityLabel="Archive league event"
                variant="secondary"
                compact
                disabled={locked}
                onPress={handleArchiveCurrentDoublesEvent}
              />
            </View>
          )}

          {!!archiveNotice && (
            <View style={shared.noteBox}>
              <Text style={shared.noteText}>{archiveNotice}</Text>
            </View>
          )}

          {/* Director CTP Confirmation */}
          {validCtpHoles.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>CTP winner confirmation</Text>
              <Text style={shared.caption}>
                Review all individual flag reports from play and tap a player to confirm the final
                winner.
              </Text>
              {validCtpHoles.map((holeIdx) => {
                const holeNum = selectedCourse.holes[holeIdx]?.number ?? holeIdx + 1;
                const reports = ctpReportsByHole[holeIdx] ?? [];
                const confirmed = leagueEvent.confirmedCtpWinners[String(holeIdx)];
                const candidateNames = Array.from(
                  new Set([
                    ...reports.map((r) => r.playerName),
                    ...leagueEvent.attendees.map((a) => a.name.trim()).filter(Boolean),
                  ]),
                );

                return (
                  <View
                    key={holeIdx}
                    style={[
                      styles.cardBox,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <View style={shared.rowBetween}>
                      <Text style={[styles.cardHoleTitle, { color: colors.text }]}>
                        Hole {holeNum} CTP
                      </Text>
                      {confirmed && (
                        <View style={[styles.soloBadge, { backgroundColor: colors.birdieBg }]}>
                          <Text style={[styles.soloBadgeText, { color: colors.birdieText }]}>
                            CONFIRMED: {confirmed.toUpperCase()}
                          </Text>
                        </View>
                      )}
                    </View>
                    {reports.length === 0 ? (
                      <Text style={shared.caption}>No card flag reports recorded yet.</Text>
                    ) : (
                      <Text style={shared.caption}>
                        Reported flags ({reports.length}):{' '}
                        {reports.map((r) => r.playerName).join(' → ')}
                      </Text>
                    )}
                    {candidateNames.length > 0 && (
                      <View style={shared.wrapRow}>
                        {candidateNames.map((name) => {
                          const isWinner = confirmed === name;
                          return (
                            <Chip
                              key={name}
                              label={isWinner ? `${name} ✓` : `Confirm ${name}`}
                              accessibilityLabel={`Confirm Hole ${holeNum} CTP winner ${name}`}
                              selected={isWinner}
                              disabled={locked}
                              onPress={() => confirmCtpWinner(holeIdx, isWinner ? null : name)}
                            />
                          );
                        })}
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {/* Director Past Events Archive (includes private buy-in & pot totals) */}
          {leagueArchive.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.eyebrow}>EVENT ARCHIVE</Text>
              <Text style={shared.sectionTitle}>
                Past Doubles &amp; CTP nights ({leagueArchive.length})
              </Text>
              {leagueArchive.slice(0, 10).map((rec) => (
                <View
                  key={rec.id}
                  style={[
                    styles.cardBox,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <View style={shared.rowBetween}>
                    <View style={shared.flex}>
                      <Text style={[styles.cardHoleTitle, { color: colors.text }]}>{rec.title}</Text>
                      <Text style={shared.caption}>
                        {new Date(rec.dateIso).toLocaleDateString()} · {rec.courseName} ·{' '}
                        {rec.attendeeCount} players
                        {rec.buyInAmount > 0
                          ? ` · ${rec.paidCount}/${rec.attendeeCount} paid ($${rec.totalPot.toFixed(0)} pot)`
                          : ''}
                      </Text>
                    </View>
                    <View style={shared.row}>
                      <Action
                        label="Share"
                        accessibilityLabel={`Share archived event ${rec.title}`}
                        variant="ghost"
                        compact
                        onPress={() => {
                          void Share.share({
                            message: formatArchivedEventSummary(rec, true),
                          }).catch(() => undefined);
                        }}
                      />
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete archived event ${rec.title}`}
                        disabled={locked}
                        onPress={() => onDeleteArchivedLeagueEvent(rec.id)}
                        style={styles.removeBtn}
                      >
                        <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                      </Pressable>
                    </View>
                  </View>
                  {rec.ctpWinners.length > 0 && (
                    <Text style={shared.caption}>
                      CTP winners:{' '}
                      {rec.ctpWinners
                        .map((w) => `H${w.holeNumber} ${w.winnerName}`)
                        .join(' · ')}
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </>
      )}
      <LiveLeagueScanModal
        visible={showQrScanner}
        locked={locked}
        onDetected={(decoded) => void handleQrDetected(decoded)}
        onClose={() => setShowQrScanner(false)}
      />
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
  ctpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  ctpBadge: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8 },
  ctpBadgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  buyInInput: { maxWidth: 145 },
  cardCodeInput: { maxWidth: 120 },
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
  templateList: { gap: 8 },
  templateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
});
