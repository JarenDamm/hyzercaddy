import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LeagueRole } from '../league';
import {
  buildPuttingArchiveRecord,
  checkTargetReached,
  completePuttingMatch,
  computeFramePoints,
  computePuttingPlacements,
  formatPuttingBracketSummary,
  generatePuttingBracket,
  recordPuttingFrame,
  undoLastPuttingFrame,
  type PuttingBracketType,
  type PuttingLeagueState,
  type PuttingMatch,
  type PuttingSeedingMode,
} from '../puttingLeague';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Props = {
  role: LeagueRole;
  recentPlayers: string[];
  puttingState: PuttingLeagueState;
  locked: boolean;
  newId: () => string;
  rng?: () => number;
  onUpdatePuttingState: (updater: (current: PuttingLeagueState) => PuttingLeagueState) => void;
};

export function PuttingLeaguePanel({
  role,
  recentPlayers,
  puttingState,
  locked,
  newId,
  rng = Math.random,
  onUpdatePuttingState,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [newPlayerText, setNewPlayerText] = useState('');
  const [setupError, setSetupError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [makesA, setMakesA] = useState(0);
  const [makesB, setMakesB] = useState(0);

  const { settings, checkIns, activeBracket, archive } = puttingState;

  const buyInAmount = useMemo(() => {
    const n = Number(settings.buyInText.trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [settings.buyInText]);

  const paidCount = checkIns.filter((p) => p.paid).length;
  const potSummary =
    checkIns.length > 0
      ? buyInAmount > 0
        ? `${paidCount}/${checkIns.length} paid ($${(paidCount * buyInAmount).toFixed(0)} pot)`
        : `${paidCount}/${checkIns.length} paid`
      : '';

  const playerMap = useMemo(
    () => new Map((activeBracket?.players ?? []).map((p) => [p.id, p])),
    [activeBracket],
  );

  const placements = useMemo(
    () => (activeBracket ? computePuttingPlacements(activeBracket) : []),
    [activeBracket],
  );

  const champion =
    activeBracket?.championId ? playerMap.get(activeBracket.championId) ?? null : null;

  function addCheckIn(rawName: string) {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    setSetupError('');
    onUpdatePuttingState((curr) => ({
      ...curr,
      checkIns: [
        ...curr.checkIns,
        { id: newId(), name: trimmed, seed: curr.checkIns.length + 1, paid: false },
      ],
    }));
  }

  function moveSeed(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= checkIns.length) return;
    onUpdatePuttingState((curr) => {
      const copy = [...curr.checkIns];
      const tmp = copy[index]!;
      copy[index] = copy[target]!;
      copy[target] = tmp;
      return {
        ...curr,
        checkIns: copy.map((p, idx) => ({ ...p, seed: idx + 1 })),
      };
    });
  }

  function handleGenerateBracket() {
    try {
      setSetupError('');
      setNotice('');
      const bracket = generatePuttingBracket({
        title: puttingState.title,
        checkIns,
        settings,
        newId,
        rng,
      });
      onUpdatePuttingState((curr) => ({ ...curr, activeBracket: bracket }));
      setActiveMatchId(null);
      setNotice(
        `Generated ${settings.bracketType === 'double' ? 'double' : 'single'} elimination bracket for ${bracket.players.length} players.`,
      );
    } catch (error) {
      setSetupError((error as Error).message);
    }
  }

  function handleLogFrame(matchId: string) {
    if (!activeBracket) return;
    onUpdatePuttingState((curr) =>
      curr.activeBracket
        ? {
            ...curr,
            activeBracket: recordPuttingFrame(curr.activeBracket, matchId, makesA, makesB),
          }
        : curr,
    );
    setMakesA(0);
    setMakesB(0);
  }

  function handleUndoFrame(matchId: string) {
    if (!activeBracket) return;
    onUpdatePuttingState((curr) =>
      curr.activeBracket
        ? { ...curr, activeBracket: undoLastPuttingFrame(curr.activeBracket, matchId) }
        : curr,
    );
  }

  function handleCompleteMatch(matchId: string, winnerSlot: 'a' | 'b') {
    if (!activeBracket) return;
    onUpdatePuttingState((curr) =>
      curr.activeBracket
        ? {
            ...curr,
            activeBracket: completePuttingMatch(curr.activeBracket, matchId, winnerSlot),
          }
        : curr,
    );
    setActiveMatchId(null);
    setMakesA(0);
    setMakesB(0);
  }

  function handleArchiveBracket() {
    if (!activeBracket) return;
    const record = buildPuttingArchiveRecord(activeBracket, newId);
    onUpdatePuttingState((curr) => ({
      ...curr,
      activeBracket: null,
      archive: [record, ...curr.archive],
    }));
    setActiveMatchId(null);
    setNotice(`Archived "${record.title}" (${record.championName} won).`);
  }

  const renderMatchCard = (match: PuttingMatch) => {
    if (match.status === 'skipped') return null;
    if (match.status === 'bye') {
      const adv = match.winnerId ? playerMap.get(match.winnerId) : null;
      if (!adv) return null;
      return (
        <View
          key={match.id}
          style={[
            styles.matchCard,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <View style={shared.rowBetween}>
            <Text style={shared.caption}>{match.label}</Text>
            <Text style={[styles.statusBadge, { color: colors.muted }]}>BYE</Text>
          </View>
          <Text style={[styles.playerText, { color: colors.text }]}>
            #{adv.seed} {adv.name} advances via Bye
          </Text>
        </View>
      );
    }

    const pA = match.playerAId ? playerMap.get(match.playerAId) ?? null : null;
    const pB = match.playerBId ? playerMap.get(match.playerBId) ?? null : null;
    const isScoring = role === 'director' && activeMatchId === match.id && match.status === 'ready';
    const targetHit =
      activeBracket && match.status === 'ready'
        ? checkTargetReached(match.scoreA, match.scoreB, activeBracket.settings)
        : null;
    const previewPts = activeBracket
      ? computeFramePoints(makesA, makesB, activeBracket.settings)
      : { pointsA: 0, pointsB: 0 };

    return (
      <View
        key={match.id}
        style={[
          styles.matchCard,
          {
            backgroundColor: colors.surface,
            borderColor:
              match.status === 'ready'
                ? colors.primary
                : match.status === 'completed'
                  ? colors.birdieBorder
                  : colors.border,
          },
        ]}
      >
        <View style={shared.rowBetween}>
          <Text style={shared.eyebrow}>{match.label.toUpperCase()}</Text>
          <View
            style={[
              styles.statusPill,
              {
                backgroundColor:
                  match.status === 'completed'
                    ? colors.birdieBg
                    : match.status === 'ready'
                      ? colors.accentSoft
                      : colors.surfaceAlt,
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadge,
                {
                  color:
                    match.status === 'completed'
                      ? colors.birdieText
                      : match.status === 'ready'
                        ? colors.accentSoftText
                        : colors.muted,
                },
              ]}
            >
              {match.status === 'completed'
                ? 'FINAL'
                : match.status === 'ready'
                  ? match.frames.length > 0
                    ? `FRAME ${match.frames.length}`
                    : 'READY'
                  : 'WAITING'}
            </Text>
          </View>
        </View>

        {/* Slot A */}
        <View
          style={[
            styles.slotRow,
            {
              backgroundColor:
                match.winnerId && match.winnerId === match.playerAId
                  ? colors.birdieBg
                  : colors.surfaceAlt,
              borderColor:
                match.winnerId && match.winnerId === match.playerAId
                  ? colors.birdieBorder
                  : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.playerText,
              {
                color:
                  match.winnerId && match.winnerId === match.playerAId
                    ? colors.birdieText
                    : pA
                      ? colors.text
                      : colors.muted,
              },
            ]}
            numberOfLines={1}
          >
            {pA ? `#${pA.seed} ${pA.name}` : 'TBD'}
          </Text>
          <Text style={[styles.scoreVal, styles.tabular, { color: colors.text }]}>
            {match.scoreA}
          </Text>
        </View>

        {/* Slot B */}
        <View
          style={[
            styles.slotRow,
            {
              backgroundColor:
                match.winnerId && match.winnerId === match.playerBId
                  ? colors.birdieBg
                  : colors.surfaceAlt,
              borderColor:
                match.winnerId && match.winnerId === match.playerBId
                  ? colors.birdieBorder
                  : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.playerText,
              {
                color:
                  match.winnerId && match.winnerId === match.playerBId
                    ? colors.birdieText
                    : pB
                      ? colors.text
                      : colors.muted,
              },
            ]}
            numberOfLines={1}
          >
            {pB ? `#${pB.seed} ${pB.name}` : 'TBD'}
          </Text>
          <Text style={[styles.scoreVal, styles.tabular, { color: colors.text }]}>
            {match.scoreB}
          </Text>
        </View>

        {role === 'director' && match.status === 'ready' && pA && pB && (
          <>
            <Action
              label={isScoring ? 'Close match scorer' : 'Score match'}
              accessibilityLabel={`${isScoring ? 'Close scorer for' : 'Score'} ${match.label}`}
              variant={isScoring ? 'ghost' : 'secondary'}
              compact
              disabled={locked}
              onPress={() => {
                if (isScoring) {
                  setActiveMatchId(null);
                } else {
                  setActiveMatchId(match.id);
                  setMakesA(0);
                  setMakesB(0);
                }
              }}
            />

            {isScoring && activeBracket && (
              <View
                style={[
                  styles.scorerBox,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <Text style={shared.eyebrow}>
                  FRAME {match.frames.length + 1} · FIRST TO {activeBracket.settings.targetPoints}
                </Text>

                <Text style={[styles.scorerLabel, { color: colors.text }]}>
                  {pA.name} makes (out of {activeBracket.settings.puttsPerFrame}):
                </Text>
                <View style={shared.wrapRow}>
                  {Array.from({ length: activeBracket.settings.puttsPerFrame + 1 }, (_, n) => (
                    <Chip
                      key={n}
                      label={`${n} made`}
                      accessibilityLabel={`${pA.name} made ${n}`}
                      selected={makesA === n}
                      disabled={locked}
                      onPress={() => setMakesA(n)}
                    />
                  ))}
                </View>

                <Text style={[styles.scorerLabel, { color: colors.text }]}>
                  {pB.name} makes (out of {activeBracket.settings.puttsPerFrame}):
                </Text>
                <View style={shared.wrapRow}>
                  {Array.from({ length: activeBracket.settings.puttsPerFrame + 1 }, (_, n) => (
                    <Chip
                      key={n}
                      label={`${n} made`}
                      accessibilityLabel={`${pB.name} made ${n}`}
                      selected={makesB === n}
                      disabled={locked}
                      onPress={() => setMakesB(n)}
                    />
                  ))}
                </View>

                <Text style={[shared.caption, styles.tabular]}>
                  Frame points: {pA.name} +{previewPts.pointsA} · {pB.name} +{previewPts.pointsB}
                  {activeBracket.settings.cancellationScoring ? ' (cancellation)' : ''}
                </Text>

                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Log frame"
                      accessibilityLabel={`Log putting frame for ${match.label}`}
                      compact
                      disabled={locked}
                      onPress={() => handleLogFrame(match.id)}
                    />
                  </View>
                  {match.frames.length > 0 && (
                    <Action
                      label="Undo"
                      accessibilityLabel={`Undo last frame for ${match.label}`}
                      variant="secondary"
                      compact
                      disabled={locked}
                      onPress={() => handleUndoFrame(match.id)}
                    />
                  )}
                </View>

                {targetHit && (
                  <View
                    style={[
                      styles.targetBanner,
                      { backgroundColor: colors.birdieBg, borderColor: colors.birdieBorder },
                    ]}
                  >
                    <Text style={[styles.scorerLabel, { color: colors.birdieText }]}>
                      Target reached! {targetHit === 'a' ? pA.name : pB.name} leads{' '}
                      {match.scoreA}–{match.scoreB}.
                    </Text>
                  </View>
                )}

                <Text style={shared.caption}>Finish &amp; advance winner:</Text>
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label={`${pA.name} wins`}
                      accessibilityLabel={`Advance ${pA.name} in ${match.label}`}
                      variant={targetHit === 'a' ? 'primary' : 'amber'}
                      compact
                      disabled={locked}
                      onPress={() => handleCompleteMatch(match.id, 'a')}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action
                      label={`${pB.name} wins`}
                      accessibilityLabel={`Advance ${pB.name} in ${match.label}`}
                      variant={targetHit === 'b' ? 'primary' : 'amber'}
                      compact
                      disabled={locked}
                      onPress={() => handleCompleteMatch(match.id, 'b')}
                    />
                  </View>
                </View>
              </View>
            )}
          </>
        )}
      </View>
    );
  };

  const finalMatches = (activeBracket?.matches ?? []).filter(
    (m) => m.section === 'final' || m.section === 'reset',
  );
  const winnersMatches = (activeBracket?.matches ?? []).filter((m) => m.section === 'winners');
  const losersMatches = (activeBracket?.matches ?? []).filter((m) => m.section === 'losers');

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>HEAD-TO-HEAD 1V1 · PUTTING LEAGUE</Text>
        <Text style={shared.heroTitle}>
          {activeBracket ? activeBracket.title : puttingState.title}
        </Text>
        <Text style={shared.heroBody}>
          {activeBracket
            ? `${activeBracket.settings.bracketType === 'double' ? 'Double' : 'Single'} elimination · ${activeBracket.players.length} players · First to ${activeBracket.settings.targetPoints}`
            : 'Run 1v1 seeded or random single & double elimination putting brackets with frame-by-frame scoring.'}
        </Text>
      </View>

      {!!notice && (
        <View style={shared.noteBox}>
          <Text style={shared.noteText}>{notice}</Text>
        </View>
      )}

      {/* Champion Banner */}
      {activeBracket && champion && (
        <View
          style={[
            styles.championCard,
            { backgroundColor: colors.accentSoft, borderColor: colors.accent },
          ]}
        >
          <Text style={[styles.championEyebrow, { color: colors.accentSoftText }]}>
            ★ PUTTING LEAGUE CHAMPION
          </Text>
          <Text style={[styles.championName, { color: colors.text }]}>{champion.name}</Text>
          {placements.slice(0, 3).map((pl) => (
            <Text key={pl.player.id} style={[shared.caption, { color: colors.text }]}>
              #{pl.rank} {pl.player.name} ({pl.wins}W–{pl.losses}L)
            </Text>
          ))}
          <View style={shared.row}>
            <View style={shared.flex}>
              <Action
                label="Share results"
                accessibilityLabel="Share putting bracket results"
                variant="secondary"
                compact
                onPress={() => {
                  void Share.share({
                    message: formatPuttingBracketSummary(activeBracket),
                  }).catch(() => undefined);
                }}
              />
            </View>
            {role === 'director' && (
              <View style={shared.flex}>
                <Action
                  label="Archive night"
                  accessibilityLabel="Archive completed putting bracket"
                  compact
                  disabled={locked}
                  onPress={handleArchiveBracket}
                />
              </View>
            )}
          </View>
        </View>
      )}

      {/* Director Setup & Check-In Card (shown when no active bracket) */}
      {role === 'director' && !activeBracket && (
        <View style={shared.card}>
          <Text style={shared.eyebrow}>DIRECTOR SETUP</Text>
          <Text style={shared.sectionTitle}>Putting bracket setup</Text>

          <TextInput
            accessibilityLabel="Putting league title"
            placeholder="e.g. Tuesday Putting League"
            placeholderTextColor={colors.muted}
            value={puttingState.title}
            editable={!locked}
            style={shared.input}
            onChangeText={(title) => onUpdatePuttingState((curr) => ({ ...curr, title }))}
          />

          <SegmentedControl<PuttingBracketType>
            options={[
              { value: 'double', label: 'Double Elim' },
              { value: 'single', label: 'Single Elim' },
            ]}
            value={settings.bracketType}
            disabled={locked}
            onChange={(bracketType) =>
              onUpdatePuttingState((curr) => ({
                ...curr,
                settings: { ...curr.settings, bracketType },
              }))
            }
          />

          <SegmentedControl<PuttingSeedingMode>
            options={[
              { value: 'random', label: 'Random draw' },
              { value: 'seeded', label: 'Seeded order' },
            ]}
            value={settings.seedingMode}
            disabled={locked}
            onChange={(seedingMode) =>
              onUpdatePuttingState((curr) => ({
                ...curr,
                settings: { ...curr.settings, seedingMode },
              }))
            }
          />

          <Text style={shared.caption}>Target score &amp; frame rules:</Text>
          <View style={shared.wrapRow}>
            {[11, 15, 21].map((pts) => (
              <Chip
                key={pts}
                label={`First to ${pts}`}
                accessibilityLabel={`Set putting target ${pts} points`}
                selected={settings.targetPoints === pts}
                disabled={locked}
                onPress={() =>
                  onUpdatePuttingState((curr) => ({
                    ...curr,
                    settings: { ...curr.settings, targetPoints: pts },
                  }))
                }
              />
            ))}
            {[2, 3].map((putts) => (
              <Chip
                key={putts}
                label={`${putts} putts/frame`}
                accessibilityLabel={`Set ${putts} putts per frame`}
                selected={settings.puttsPerFrame === putts}
                disabled={locked}
                onPress={() =>
                  onUpdatePuttingState((curr) => ({
                    ...curr,
                    settings: { ...curr.settings, puttsPerFrame: putts },
                  }))
                }
              />
            ))}
          </View>

          <View style={shared.wrapRow}>
            <Chip
              label={settings.bothMadeBonus ? 'All-made bonus ✓' : 'All-made bonus'}
              accessibilityLabel="Toggle all-made frame bonus"
              selected={settings.bothMadeBonus}
              disabled={locked}
              onPress={() =>
                onUpdatePuttingState((curr) => ({
                  ...curr,
                  settings: { ...curr.settings, bothMadeBonus: !curr.settings.bothMadeBonus },
                }))
              }
            />
            <Chip
              label={settings.cancellationScoring ? 'Cancellation ✓' : 'Cancellation'}
              accessibilityLabel="Toggle cancellation scoring"
              selected={settings.cancellationScoring}
              disabled={locked}
              onPress={() =>
                onUpdatePuttingState((curr) => ({
                  ...curr,
                  settings: {
                    ...curr.settings,
                    cancellationScoring: !curr.settings.cancellationScoring,
                  },
                }))
              }
            />
            <Chip
              label={settings.mustWinByTwo ? 'Win by 2 ✓' : 'Win by 2'}
              accessibilityLabel="Toggle win by two"
              selected={settings.mustWinByTwo}
              disabled={locked}
              onPress={() =>
                onUpdatePuttingState((curr) => ({
                  ...curr,
                  settings: { ...curr.settings, mustWinByTwo: !curr.settings.mustWinByTwo },
                }))
              }
            />
          </View>

          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Putting league buy-in"
              placeholder="Buy-in $ (Director only)"
              placeholderTextColor={colors.muted}
              keyboardType="decimal-pad"
              value={settings.buyInText}
              editable={!locked}
              style={[shared.input, styles.buyInInput]}
              onChangeText={(buyInText) =>
                onUpdatePuttingState((curr) => ({
                  ...curr,
                  settings: { ...curr.settings, buyInText },
                }))
              }
            />
            {!!potSummary && <Text style={[shared.caption, shared.flex]}>{potSummary}</Text>}
          </View>

          <Text style={[shared.sectionTitle, styles.sectionGap]}>
            Check-in ({checkIns.length})
          </Text>

          {recentPlayers.filter(
            (rp) => !checkIns.some((c) => c.name.trim().toLowerCase() === rp.trim().toLowerCase()),
          ).length > 0 && (
            <View style={shared.wrapRow}>
              {recentPlayers
                .filter(
                  (rp) =>
                    !checkIns.some((c) => c.name.trim().toLowerCase() === rp.trim().toLowerCase()),
                )
                .slice(0, 8)
                .map((rp) => (
                  <Chip
                    key={rp}
                    label={`+ ${rp}`}
                    accessibilityLabel={`Quick check in ${rp} for putting league`}
                    disabled={locked}
                    onPress={() => addCheckIn(rp)}
                  />
                ))}
            </View>
          )}

          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Putting player name"
              placeholder="Player name…"
              placeholderTextColor={colors.muted}
              autoCapitalize="words"
              returnKeyType="done"
              value={newPlayerText}
              editable={!locked}
              style={shared.input}
              onChangeText={setNewPlayerText}
              onSubmitEditing={() => {
                addCheckIn(newPlayerText);
                setNewPlayerText('');
              }}
            />
            <Action
              label="Add"
              accessibilityLabel="Add player to putting league"
              variant="secondary"
              compact
              disabled={locked || !newPlayerText.trim()}
              onPress={() => {
                addCheckIn(newPlayerText);
                setNewPlayerText('');
              }}
            />
          </View>

          {checkIns.map((p, idx) => (
            <View
              key={p.id}
              style={[
                styles.checkInRow,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.playerText, shared.flex, { color: colors.text }]} numberOfLines={1}>
                #{idx + 1} {p.name}
              </Text>
              {settings.seedingMode === 'seeded' && (
                <View style={shared.row}>
                  <Chip
                    label="↑"
                    accessibilityLabel={`Move ${p.name} seed up`}
                    disabled={locked || idx === 0}
                    onPress={() => moveSeed(idx, -1)}
                  />
                  <Chip
                    label="↓"
                    accessibilityLabel={`Move ${p.name} seed down`}
                    disabled={locked || idx === checkIns.length - 1}
                    onPress={() => moveSeed(idx, 1)}
                  />
                </View>
              )}
              <Chip
                label={p.paid ? 'Paid ✓' : 'Unpaid'}
                accessibilityLabel={`Toggle paid for ${p.name}`}
                selected={p.paid}
                disabled={locked}
                onPress={() =>
                  onUpdatePuttingState((curr) => ({
                    ...curr,
                    checkIns: curr.checkIns.map((item) =>
                      item.id === p.id ? { ...item, paid: !item.paid } : item,
                    ),
                  }))
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${p.name} from putting check-in`}
                disabled={locked}
                onPress={() =>
                  onUpdatePuttingState((curr) => ({
                    ...curr,
                    checkIns: curr.checkIns
                      .filter((item) => item.id !== p.id)
                      .map((item, i) => ({ ...item, seed: i + 1 })),
                  }))
                }
                style={styles.removeBtn}
              >
                <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
              </Pressable>
            </View>
          ))}

          {!!setupError && (
            <Text accessibilityRole="alert" style={shared.error}>
              {setupError}
            </Text>
          )}

          <Action
            label="Generate putting bracket"
            accessibilityLabel="Generate putting bracket"
            variant="amber"
            disabled={locked || checkIns.length < 2}
            onPress={handleGenerateBracket}
          />
        </View>
      )}

      {/* Player Empty State when no bracket is active */}
      {role === 'player' && !activeBracket && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No active putting bracket yet</Text>
          <Text style={shared.body}>
            Once the Director checks everyone in and generates the 1v1 bracket, matchups and live
            scores will appear here.
          </Text>
        </View>
      )}

      {/* Active Bracket Display (Both Player & Director) */}
      {activeBracket && (
        <>
          {finalMatches.some((m) => m.status !== 'skipped') && (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>Championship</Text>
              {finalMatches.map(renderMatchCard)}
            </View>
          )}

          {winnersMatches.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>
                {activeBracket.settings.bracketType === 'double' ? 'Winners bracket' : 'Bracket'}
              </Text>
              {winnersMatches.map(renderMatchCard)}
            </View>
          )}

          {losersMatches.length > 0 && (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>Losers bracket</Text>
              {losersMatches.map(renderMatchCard)}
            </View>
          )}

          <Action
            label="Share bracket summary"
            variant="secondary"
            compact
            onPress={() => {
              void Share.share({ message: formatPuttingBracketSummary(activeBracket) }).catch(
                () => undefined,
              );
            }}
          />

          {role === 'director' && !champion && (
            <Action
              label="Reset bracket & edit roster"
              accessibilityLabel="Reset putting bracket"
              variant="danger"
              compact
              disabled={locked}
              onPress={() => {
                setActiveMatchId(null);
                onUpdatePuttingState((curr) => ({ ...curr, activeBracket: null }));
              }}
            />
          )}
        </>
      )}

      {/* Putting Nights Archive */}
      {archive.length > 0 && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>
            Past putting nights ({archive.length})
          </Text>
          {archive.map((rec) => (
            <View
              key={rec.id}
              style={[styles.archiveRow, { borderBottomColor: colors.border }]}
            >
              <View style={shared.rowBetween}>
                <Text style={[styles.playerText, { color: colors.text }]}>{rec.title}</Text>
                <Text style={shared.caption}>
                  {rec.bracketType === 'double' ? 'Double Elim' : 'Single Elim'} · {rec.playerCount}p
                </Text>
              </View>
              <Text style={shared.caption}>
                Champion: {rec.championName}
                {rec.runnerUpName ? ` · 2nd: ${rec.runnerUpName}` : ''}
                {role === 'director' && rec.totalPot > 0
                  ? ` · ${rec.paidCount}/${rec.playerCount} paid ($${rec.totalPot.toFixed(0)} pot)`
                  : ''}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  tabular: { fontVariant: ['tabular-nums'] },
  sectionGap: { marginTop: 4 },
  buyInInput: { maxWidth: 165 },
  checkInRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  playerText: { fontSize: 14, fontWeight: '700' },
  removeBtn: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 21, fontWeight: '700' },
  matchCard: {
    borderWidth: 1.2,
    borderRadius: 13,
    padding: 10,
    gap: 7,
  },
  statusPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  statusBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  scoreVal: { fontSize: 16, fontWeight: '900' },
  scorerBox: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 8,
    marginTop: 2,
  },
  scorerLabel: { fontSize: 13, fontWeight: '700' },
  targetBanner: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  championCard: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  championEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  championName: { fontSize: 22, fontWeight: '900' },
  archiveRow: { paddingVertical: 8, borderBottomWidth: 1, gap: 2 },
});
