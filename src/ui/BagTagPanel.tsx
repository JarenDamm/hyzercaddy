import React, { useMemo, useState } from 'react';
import { Keyboard, Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  applyTagSwapsToRoster,
  autofillBagTagScoresFromRounds,
  calculateEventTagSwaps,
  formBagTagCards,
  formatBagTagResultsSummary,
  issueBagTagMember,
  type BagTagCard,
  type BagTagCardGrouping,
  type BagTagEventRecord,
  type BagTagLeagueState,
  type BagTagPreferredCardSize,
  type BagTagRedistributionMode,
} from '../bagTags';
import type { Course } from '../course';
import type { LeagueRole } from '../league';
import {
  buildBagTagPublishPayload,
  extractLiveBagTagScores,
  formatLiveEventShareText,
  type HostedLiveLeague,
  type PublishLiveLeaguePayload,
} from '../liveLeague';
import type { Round, RoundMode } from '../round';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Props = {
  role: LeagueRole;
  course: Course;
  priorityHoles: number[];
  ctpHoleIndices: number[];
  roundMode: RoundMode;
  rounds: Round[];
  bagTagState: BagTagLeagueState;
  liveHosted: HostedLiveLeague | null;
  liveConfigured: boolean;
  liveSyncing: boolean;
  liveError: string | null;
  locked: boolean;
  newId: () => string;
  rng?: () => number;
  onSwitchRole: (role: LeagueRole) => void;
  onUpdateBagTagState: (updater: (current: BagTagLeagueState) => BagTagLeagueState) => void;
  onStartBagTagCardRound: (
    course: Course,
    card: BagTagCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) => void;
  onPublishLiveEvent: (payload: PublishLiveLeaguePayload) => Promise<void>;
  onRefreshLiveEvent: (eventCode: string) => Promise<void>;
};

export function BagTagPanel({
  role,
  course,
  priorityHoles,
  ctpHoleIndices,
  roundMode,
  rounds,
  bagTagState,
  liveHosted,
  liveConfigured,
  liveSyncing,
  liveError,
  locked,
  newId,
  rng = Math.random,
  onSwitchRole,
  onUpdateBagTagState,
  onStartBagTagCardRound,
  onPublishLiveEvent,
  onRefreshLiveEvent,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [newName, setNewName] = useState('');
  const [newTagText, setNewTagText] = useState('');
  const [formError, setFormError] = useState('');
  const [swapNotice, setSwapNotice] = useState('');

  const { settings, members, checkIns, scores, assignment, history } = bagTagState;
  const checkInLocked = assignment !== null;
  const activeBagTagLive =
    liveHosted && liveHosted.snapshot.format === 'bag-tags' ? liveHosted : null;

  const eligibleCount = useMemo(
    () =>
      members.filter((m) => {
        const ci = checkIns[m.id];
        if (!ci) return false;
        return settings.requirePhysicalTag ? ci.broughtTag : true;
      }).length,
    [members, checkIns, settings.requirePhysicalTag],
  );

  const swapCalc = useMemo(
    () =>
      assignment
        ? calculateEventTagSwaps(assignment, scores, settings.redistributionMode)
        : { swaps: [], missingNames: [] },
    [assignment, scores, settings.redistributionMode],
  );

  function handleIssueTag() {
    Keyboard.dismiss();
    try {
      setFormError('');
      const parsedTag = Number(newTagText.trim());
      const nextMembers = issueBagTagMember(members, newName, parsedTag, newId);
      onUpdateBagTagState((curr) => ({ ...curr, members: nextMembers }));
      setNewName('');
      setNewTagText('');
    } catch (error) {
      setFormError((error as Error).message);
    }
  }

  function toggleMemberCheckIn(memberId: string, broughtTag: boolean) {
    if (checkInLocked) return;
    setFormError('');
    onUpdateBagTagState((curr) => {
      const existing = curr.checkIns[memberId];
      const nextCheckIns = { ...curr.checkIns };
      if (existing && existing.broughtTag === broughtTag) {
        delete nextCheckIns[memberId];
      } else {
        nextCheckIns[memberId] = { memberId, broughtTag };
      }
      return { ...curr, checkIns: nextCheckIns };
    });
  }

  function handleGenerateCards() {
    Keyboard.dismiss();
    try {
      setFormError('');
      setSwapNotice('');
      const nextAssignment = formBagTagCards({
        members,
        checkIns,
        settings,
        priorityHoleIndices: priorityHoles,
        holeCount: course.holes.length,
        holeNumbers: course.holes.map((h) => h.number),
        rng,
      });
      onUpdateBagTagState((curr) => ({
        ...curr,
        assignment: nextAssignment,
        scores: {},
      }));
    } catch (error) {
      setFormError((error as Error).message);
    }
  }

  function handleApplySwaps() {
    Keyboard.dismiss();
    if (!assignment || swapCalc.missingNames.length > 0 || swapCalc.swaps.length === 0) return;
    const record: BagTagEventRecord = {
      id: newId(),
      courseName: course.name,
      dateIso: new Date().toISOString(),
      mode: settings.redistributionMode,
      entries: swapCalc.swaps,
    };
    onUpdateBagTagState((curr) => ({
      ...curr,
      members: applyTagSwapsToRoster(curr.members, swapCalc.swaps),
      checkIns: {},
      scores: {},
      assignment: null,
      history: [record, ...curr.history].slice(0, 20),
    }));
    setSwapNotice(`Applied ${swapCalc.swaps.length} tag updates and saved to Tag History.`);
  }

  if (role === 'player') {
    const publishedCards = assignment?.published ? assignment.cards : null;
    return (
      <>
        <View style={shared.hero}>
          <Text style={shared.heroTag}>BAG TAG LEAGUE · PLAYER VIEW</Text>
          <Text style={shared.heroTitle}>{course.name}</Text>
          <Text style={shared.heroBody}>
            {members.length} {members.length === 1 ? 'tag holder' : 'tag holders'} ·{' '}
            {settings.redistributionMode === 'within-card' ? 'Within-card swap' : 'Event-wide swap'}
            {settings.requirePhysicalTag ? ' · Physical tag required' : ''}
          </Text>
        </View>

        {publishedCards ? (
          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Published bag tag cards</Text>
            {publishedCards.map((card) => (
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
                  <Text style={shared.caption}>
                    {card.players.length} {card.players.length === 1 ? 'player' : 'players'}
                  </Text>
                </View>
                {card.players.map((p) => (
                  <View key={p.memberId} style={styles.memberLine}>
                    <View style={[styles.tagPill, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.tagPillText, { color: colors.accentSoftText }]}>
                        {p.startingTag !== null ? `#${p.startingTag}` : 'Guest'}
                      </Text>
                    </View>
                    <Text style={[styles.memberName, { color: colors.text }]}>{p.name}</Text>
                  </View>
                ))}
                <Action
                  label={`Start Hole ${card.startingHoleNumber} bag tag card`}
                  compact
                  disabled={locked}
                  onPress={() =>
                    onStartBagTagCardRound(course, card, roundMode, ctpHoleIndices)
                  }
                />
              </View>
            ))}
          </View>
        ) : (
          <View style={shared.card}>
            <Text style={shared.sectionTitle}>No published bag tag cards yet</Text>
            <Text style={shared.body}>
              Cards appear here once the League Director checks in players and selects Publish
              assignments.
            </Text>
            <Action
              label="Open Director bag tag setup"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() => onSwitchRole('director')}
            />
          </View>
        )}

        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Current tag standings ({members.length})</Text>
          {members.length === 0 ? (
            <Text style={shared.caption}>No bag tags issued yet.</Text>
          ) : (
            members.map((m) => (
              <View
                key={m.id}
                style={[styles.standingRow, { borderBottomColor: colors.border }]}
              >
                <View style={[styles.tagPill, { backgroundColor: colors.secondaryBg }]}>
                  <Text style={[styles.tagPillText, { color: colors.secondaryText }]}>
                    #{m.currentTag}
                  </Text>
                </View>
                <Text style={[styles.memberName, { color: colors.text }]}>{m.name}</Text>
              </View>
            ))
          )}
        </View>

        {history.length > 0 && (
          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Recent tag history</Text>
            {history.slice(0, 5).map((rec) => (
              <View
                key={rec.id}
                style={[
                  styles.cardBox,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <View style={shared.rowBetween}>
                  <Text style={[styles.cardHoleTitle, { color: colors.text }]}>
                    {rec.courseName}
                  </Text>
                  <Action
                    label="Share"
                    accessibilityLabel={`Share tag results for ${rec.courseName}`}
                    variant="ghost"
                    compact
                    onPress={() => {
                      void Share.share({ message: formatBagTagResultsSummary(rec) }).catch(
                        () => undefined,
                      );
                    }}
                  />
                </View>
                {rec.entries.map((entry) => (
                  <Text key={entry.memberId} style={shared.caption}>
                    {entry.name} ({entry.score}): #{entry.startingTag} → #{entry.newTag}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        )}
      </>
    );
  }

  return (
    <>
      <View style={shared.hero}>
        <Text style={shared.heroTag}>BAG TAG LEAGUE · DIRECTOR CONSOLE</Text>
        <Text style={shared.heroTitle}>Bag Tag Events</Text>
        <Text style={shared.heroBody}>
          Issue physical tags, check players in, preview &amp; publish cards, and calculate exact
          tie-broken tag swaps.
        </Text>
      </View>

      {!!swapNotice && (
        <View style={shared.noteBox}>
          <Text style={shared.noteText}>{swapNotice}</Text>
        </View>
      )}

      {/* Configurable Bag Tag Settings */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>League tag rules (saved defaults)</Text>

        <Text style={shared.caption}>Tag redistribution</Text>
        <SegmentedControl<BagTagRedistributionMode>
          options={[
            { value: 'within-card', label: 'Within card' },
            { value: 'event-wide', label: 'Event-wide' },
          ]}
          value={settings.redistributionMode}
          disabled={locked || checkInLocked}
          onChange={(redistributionMode) =>
            onUpdateBagTagState((curr) => ({
              ...curr,
              settings: {
                ...curr.settings,
                redistributionMode,
                cardGrouping: redistributionMode === 'event-wide' ? 'random' : 'by-tag',
              },
            }))
          }
        />

        <Text style={shared.caption}>Card grouping</Text>
        <SegmentedControl<BagTagCardGrouping>
          options={[
            { value: 'by-tag', label: 'By tag order' },
            { value: 'random', label: 'Random cards' },
          ]}
          value={settings.cardGrouping}
          disabled={locked || checkInLocked}
          onChange={(cardGrouping) =>
            onUpdateBagTagState((curr) => ({
              ...curr,
              settings: { ...curr.settings, cardGrouping },
            }))
          }
        />

        <Text style={shared.caption}>Preferred card size</Text>
        <SegmentedControl<string>
          options={[
            { value: '3', label: '3 players' },
            { value: '4', label: '4 players' },
          ]}
          value={String(settings.preferredCardSize)}
          disabled={locked || checkInLocked}
          onChange={(val) =>
            onUpdateBagTagState((curr) => ({
              ...curr,
              settings: {
                ...curr.settings,
                preferredCardSize: (val === '3' ? 3 : 4) as BagTagPreferredCardSize,
              },
            }))
          }
        />

        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={[styles.subLabel, { color: colors.text }]}>Require physical tag</Text>
            <Text style={shared.caption}>
              When on, players without their physical tag cannot join tonight’s event.
            </Text>
          </View>
          <Chip
            label={settings.requirePhysicalTag ? 'Required' : 'Optional'}
            accessibilityLabel="Toggle require physical tag"
            selected={settings.requirePhysicalTag}
            disabled={locked || checkInLocked}
            onPress={() =>
              onUpdateBagTagState((curr) => ({
                ...curr,
                settings: {
                  ...curr.settings,
                  requirePhysicalTag: !curr.settings.requirePhysicalTag,
                },
              }))
            }
          />
        </View>
      </View>

      {/* Issue Physical Tag & Check-In */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <Text style={shared.sectionTitle}>Tag roster &amp; check-in</Text>
          <Text style={shared.caption}>{eligibleCount} eligible</Text>
        </View>

        <Text style={shared.caption}>Issue a physical tag number to a new member:</Text>
        <View style={shared.row}>
          <TextInput
            accessibilityLabel="New bag tag player name"
            placeholder="Player name"
            placeholderTextColor={colors.muted}
            value={newName}
            editable={!locked}
            autoCapitalize="words"
            returnKeyType="done"
            style={shared.input}
            onChangeText={(text) => {
              setNewName(text);
              setFormError('');
            }}
          />
          <TextInput
            accessibilityLabel="Issued tag number"
            placeholder="Tag #"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            returnKeyType="done"
            value={newTagText}
            editable={!locked}
            style={[shared.input, styles.tagInput]}
            onChangeText={(text) => {
              setNewTagText(text);
              setFormError('');
            }}
          />
          <Action
            label="Issue"
            accessibilityLabel="Issue bag tag"
            variant="secondary"
            compact
            disabled={locked || !newName.trim() || !newTagText.trim()}
            onPress={handleIssueTag}
          />
        </View>

        {checkInLocked && (
          <Text style={shared.caption}>
            Check-in closed after card draw (clear cards below to reopen check-in).
          </Text>
        )}

        {members.map((member) => {
          const ci = checkIns[member.id];
          const checkedWithTag = ci?.broughtTag === true;
          const markedNoTag = ci?.broughtTag === false;
          return (
            <View
              key={member.id}
              style={[styles.memberRow, { borderBottomColor: colors.border }]}
            >
              <View style={[styles.tagPill, { backgroundColor: colors.secondaryBg }]}>
                <Text style={[styles.tagPillText, { color: colors.secondaryText }]}>
                  #{member.currentTag}
                </Text>
              </View>
              <View style={shared.flex}>
                <Text style={[styles.memberName, { color: colors.text }]} numberOfLines={1}>
                  {member.name}
                </Text>
                {markedNoTag && settings.requirePhysicalTag && (
                  <Text style={[styles.ineligibleText, { color: colors.danger }]}>
                    No physical tag — ineligible
                  </Text>
                )}
              </View>
              <View style={shared.row}>
                <Chip
                  label={checkedWithTag ? 'Tag ✓' : 'Check in'}
                  accessibilityLabel={`Check in ${member.name} with tag`}
                  selected={checkedWithTag}
                  disabled={locked || checkInLocked}
                  onPress={() => toggleMemberCheckIn(member.id, true)}
                />
                <Chip
                  label="No tag"
                  accessibilityLabel={`Mark ${member.name} without tag`}
                  selected={markedNoTag}
                  disabled={locked || checkInLocked}
                  onPress={() => toggleMemberCheckIn(member.id, false)}
                />
                {!checkInLocked && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${member.name} from tag roster`}
                    disabled={locked}
                    onPress={() =>
                      onUpdateBagTagState((curr) => {
                        const nextCheckIns = { ...curr.checkIns };
                        delete nextCheckIns[member.id];
                        return {
                          ...curr,
                          members: curr.members.filter((m) => m.id !== member.id),
                          checkIns: nextCheckIns,
                        };
                      })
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

        {!!formError && (
          <Text accessibilityRole="alert" style={shared.error}>
            {formError}
          </Text>
        )}

        {!checkInLocked && (
          <Action
            label="Generate bag tag cards"
            variant="amber"
            disabled={locked || eligibleCount < 2}
            onPress={handleGenerateCards}
          />
        )}
      </View>

      {/* Generated Card Preview & Publication */}
      {assignment && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.eyebrow}>
                {assignment.published ? 'PUBLISHED TO PLAYERS' : 'CARD PREVIEW · NOT PUBLISHED'}
              </Text>
              <Text style={shared.sectionTitle}>
                {assignment.cards.length} {assignment.cards.length === 1 ? 'card' : 'cards'}
              </Text>
            </View>
            {assignment.hasUnevenCards && (
              <View style={[styles.tagPill, { backgroundColor: colors.accentSoft }]}>
                <Text style={[styles.tagPillText, { color: colors.accentSoftText }]}>
                  UNEVEN CARDS
                </Text>
              </View>
            )}
          </View>

          {assignment.cards.map((card, idx) => (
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
                  {settings.cardGrouping === 'by-tag' && idx === 0 ? ' · Top Card' : ''}
                </Text>
                <Text style={shared.caption}>
                  {card.players.length} {card.players.length === 1 ? 'player' : 'players'}
                </Text>
              </View>
              {card.players.map((p) => (
                <View key={p.memberId} style={styles.memberLine}>
                  <View style={[styles.tagPill, { backgroundColor: colors.secondaryBg }]}>
                    <Text style={[styles.tagPillText, { color: colors.secondaryText }]}>
                      {p.startingTag !== null ? `#${p.startingTag}` : 'Guest'}
                    </Text>
                  </View>
                  <Text style={[styles.memberName, { color: colors.text }]}>{p.name}</Text>
                </View>
              ))}
              <Action
                label={`Start Hole ${card.startingHoleNumber} bag tag card`}
                compact
                disabled={locked}
                onPress={() =>
                  onStartBagTagCardRound(course, card, roundMode, ctpHoleIndices)
                }
              />
            </View>
          ))}

          {!assignment.published && (
            <Action
              label="Publish assignments"
              disabled={locked}
              onPress={() =>
                onUpdateBagTagState((curr) =>
                  curr.assignment
                    ? { ...curr, assignment: { ...curr.assignment, published: true } }
                    : curr,
                )
              }
            />
          )}

          {assignment.published && liveConfigured && (
            <View
              style={[
                styles.cardBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={shared.rowBetween}>
                <View style={shared.flex}>
                  <Text style={shared.eyebrow}>LIVE MULTI-CARD SYNC</Text>
                  <Text style={[styles.cardHoleTitle, { color: colors.text }]}>
                    {activeBagTagLive
                      ? `Live Code: ${activeBagTagLive.snapshot.eventCode}`
                      : 'Go live for multi-phone scoring'}
                  </Text>
                </View>
              </View>
              {activeBagTagLive ? (
                <>
                  <Text style={shared.caption}>
                    Share Event Code {activeBagTagLive.snapshot.eventCode} for live standings and
                    each hole’s 4-character scorekeeper code below:
                  </Text>
                  {activeBagTagLive.snapshot.cards.map((liveCard) => (
                    <Text key={liveCard.id} style={shared.caption}>
                      • Hole {liveCard.startingHoleNumber}: Code{' '}
                      {activeBagTagLive.cardCodes[liveCard.id] ?? '—'} (
                      {liveCard.participants.map((p) => p.name).join(', ')})
                    </Text>
                  ))}
                  {!!liveError && <Text style={shared.error}>{liveError}</Text>}
                  <View style={shared.row}>
                    <View style={shared.flex}>
                      <Action
                        label="Share codes"
                        accessibilityLabel="Share live bag tag codes"
                        variant="secondary"
                        compact
                        disabled={locked}
                        onPress={() => {
                          void Share.share({
                            message: formatLiveEventShareText(
                              activeBagTagLive.snapshot,
                              activeBagTagLive.cardCodes,
                            ),
                          }).catch(() => undefined);
                        }}
                      />
                    </View>
                    <View style={shared.flex}>
                      <Action
                        label={liveSyncing ? 'Refreshing…' : 'Refresh live'}
                        accessibilityLabel="Refresh live bag tag scores"
                        variant="secondary"
                        compact
                        disabled={locked || liveSyncing}
                        onPress={() => {
                          void onRefreshLiveEvent(activeBagTagLive.snapshot.eventCode);
                        }}
                      />
                    </View>
                  </View>
                </>
              ) : (
                <>
                  <Text style={shared.caption}>
                    Publish to cloud so every card can keep score on their own phone and toggle
                    live league standings without creating accounts.
                  </Text>
                  {!!liveError && <Text style={shared.error}>{liveError}</Text>}
                  <Action
                    label={liveSyncing ? 'Going live…' : 'Go live (Event & Card codes)'}
                    accessibilityLabel="Go live with bag tag event"
                    variant="secondary"
                    compact
                    disabled={locked || liveSyncing}
                    onPress={() => {
                      const payload = buildBagTagPublishPayload({
                        course,
                        cards: assignment.cards,
                        roundMode,
                        ctpHoleIndices,
                      });
                      void onPublishLiveEvent(payload);
                    }}
                  />
                </>
              )}
            </View>
          )}

          <Action
            label="Clear cards & reopen check-in"
            variant="ghost"
            compact
            disabled={locked}
            onPress={() =>
              onUpdateBagTagState((curr) => ({ ...curr, assignment: null, scores: {} }))
            }
          />
        </View>
      )}

      {/* Post-Round Bag Tag Swap Calculator */}
      {assignment && (
        <View style={shared.card}>
          <View style={shared.rowBetween}>
            <View style={shared.flex}>
              <Text style={shared.sectionTitle}>Tag swap calculator</Text>
              <Text style={shared.caption}>
                Lowest score wins lowest tag; ties break by lower starting tag.
              </Text>
            </View>
            <Action
              label="Auto-fill"
              accessibilityLabel="Auto-fill bag tag scores from rounds"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() =>
                onUpdateBagTagState((curr) => {
                  const fromRounds = autofillBagTagScoresFromRounds(
                    assignment,
                    course.id,
                    rounds,
                    curr.scores,
                  );
                  const fromLive = activeBagTagLive
                    ? extractLiveBagTagScores(activeBagTagLive.snapshot)
                    : {};
                  return {
                    ...curr,
                    scores: { ...fromRounds, ...fromLive },
                  };
                })
              }
            />
          </View>

          {assignment.cards.map((card) => (
            <View key={card.startingHoleIndex} style={styles.scoreCardGroup}>
              <Text style={shared.eyebrow}>HOLE {card.startingHoleNumber} CARD</Text>
              {card.players.map((player) => (
                <View key={player.memberId} style={shared.row}>
                  <View style={[styles.tagPill, { backgroundColor: colors.secondaryBg }]}>
                    <Text style={[styles.tagPillText, { color: colors.secondaryText }]}>
                      {player.startingTag !== null ? `#${player.startingTag}` : 'Guest'}
                    </Text>
                  </View>
                  <Text style={[styles.memberName, shared.flex, { color: colors.text }]}>
                    {player.name}
                  </Text>
                  {player.startingTag !== null ? (
                    <TextInput
                      accessibilityLabel={`Round score for ${player.name}`}
                      placeholder="Score"
                      placeholderTextColor={colors.muted}
                      keyboardType="number-pad"
                      returnKeyType="done"
                      value={scores[player.memberId] ?? ''}
                      editable={!locked}
                      style={[shared.input, styles.scoreInput]}
                      onChangeText={(text) =>
                        onUpdateBagTagState((curr) => ({
                          ...curr,
                          scores: { ...curr.scores, [player.memberId]: text },
                        }))
                      }
                    />
                  ) : (
                    <Text style={shared.caption}>No swap</Text>
                  )}
                </View>
              ))}
            </View>
          ))}

          {swapCalc.swaps.length > 0 && (
            <View
              style={[
                styles.cardBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={shared.eyebrow}>NEW TAG ASSIGNMENTS PREVIEW</Text>
              {swapCalc.swaps.map((entry) => (
                <View key={entry.memberId} style={shared.rowBetween}>
                  <Text style={[styles.memberName, { color: colors.text }]}>
                    {entry.name} ({entry.score})
                  </Text>
                  <Text
                    style={[
                      styles.swapArrow,
                      {
                        color:
                          entry.newTag < entry.startingTag
                            ? colors.birdieText
                            : entry.newTag > entry.startingTag
                              ? colors.bogeyText
                              : colors.muted,
                      },
                    ]}
                  >
                    #{entry.startingTag} → #{entry.newTag}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {swapCalc.missingNames.length > 0 && (
            <Text style={shared.caption}>
              Enter scores for: {swapCalc.missingNames.join(', ')}
            </Text>
          )}

          <Action
            label="Apply tag swaps & save history"
            disabled={locked || swapCalc.missingNames.length > 0 || swapCalc.swaps.length === 0}
            onPress={handleApplySwaps}
          />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  subLabel: { fontSize: 14, fontWeight: '700' },
  tagInput: { maxWidth: 82, textAlign: 'center' },
  scoreInput: { maxWidth: 82, textAlign: 'center', minHeight: 40 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  memberLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  memberName: { fontSize: 15, fontWeight: '700' },
  ineligibleText: { fontSize: 11, fontWeight: '700' },
  tagPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  tagPillText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  removeBtn: { minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 21 },
  cardBox: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  cardHoleTitle: { fontSize: 16, fontWeight: '800' },
  scoreCardGroup: { gap: 8, paddingTop: 4 },
  swapArrow: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
