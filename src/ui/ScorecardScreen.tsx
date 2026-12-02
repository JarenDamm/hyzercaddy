import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { resolveCombinationPar } from '../course';
import {
  drawHoleSelection,
  finishRound,
  formatRelativePar,
  hasRecordedScores,
  isRoundComplete,
  moveToHole,
  parseStrokes,
  setHoleAvailableBaskets,
  setHolePar,
  setScore,
  skipHoleForGroup,
  substituteHoleBasket,
  totals,
  unskipHoleForGroup,
  type Round,
  type Score,
} from '../round';
import { Action, Chip, colors, sharedStyles } from './theme';

type Editor = { playerId: string; holeIndex: number; text: string; error?: string };

type Props = {
  round: Round;
  busy: boolean;
  locked: boolean;
  hasPending: boolean;
  saveProblem: React.ReactNode;
  rng?: () => number;
  onCommitRound: (next: Round, onSuccess?: () => void) => void;
  onFinishSuccess: () => void;
  onBackHome: () => void;
};

export function ScorecardScreen({
  round,
  busy,
  locked,
  hasPending,
  saveProblem,
  rng = Math.random,
  onCommitRound,
  onFinishSuccess,
  onBackHome,
}: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [showParEditor, setShowParEditor] = useState(false);
  const [showAvailability, setShowAvailability] = useState(false);
  const [subState, setSubState] = useState<{ basketId: string; par: number } | null>(null);
  const [showFinishConfirm, setShowFinishConfirm] = useState(false);
  const [actionError, setActionError] = useState('');

  const hole = round.holes[round.currentHole];
  if (!hole) return null;

  const scored = hasRecordedScores(hole);
  const hasSelection = hole.tee !== null && hole.basket !== null;
  const canRandomize = round.mode === 'random' && !scored;
  const canSubstitute = round.mode === 'fixed' && !scored && hole.baskets.length > 1 && !hole.groupSkipped;
  const availableCount = hole.availableBasketIds.length;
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

  return (
    <>
      <View style={styles.roundHeader}>
        <View style={sharedStyles.flex}>
          <Text style={sharedStyles.eyebrow}>
            {round.layout
              ? round.layout.name.toUpperCase()
              : round.mode === 'random'
                ? 'RANDOMIZED'
                : 'FIXED'}{' '}
            · {round.course.name.toUpperCase()}
          </Text>
          <Text style={sharedStyles.title}>
            Hole {round.currentHole + 1}
            <Text style={styles.of}> / {round.holes.length}</Text>
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Adjust par, currently par ${hole.par}`}
          disabled={locked}
          onPress={() => setShowParEditor((v) => !v)}
          style={({ pressed }) => [styles.parBadge, (locked || pressed) && sharedStyles.dim]}
        >
          <Text style={styles.parText}>PAR {hole.par}</Text>
          <Text style={styles.parHint}>{hole.parAdjusted ? 'Adjusted' : 'Tap to edit'}</Text>
        </Pressable>
      </View>

      {showParEditor && (
        <View style={sharedStyles.card}>
          <View style={sharedStyles.rowBetween}>
            <View style={sharedStyles.flex}>
              <Text style={sharedStyles.sectionTitle}>Round par for Hole {hole.number}</Text>
              <Text style={sharedStyles.caption}>Changes this round only, not course defaults.</Text>
            </View>
            <View style={sharedStyles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease hole par"
                disabled={locked || hole.par <= 1}
                onPress={() => safeUpdate(() => setHolePar(round, round.currentHole, Math.max(1, hole.par - 1)))}
                style={[styles.stepBtn, (locked || hole.par <= 1) && sharedStyles.dim]}
              >
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.parEditValue}>{hole.par}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase hole par"
                disabled={locked || hole.par >= 20}
                onPress={() => safeUpdate(() => setHolePar(round, round.currentHole, Math.min(20, hole.par + 1)))}
                style={[styles.stepBtn, (locked || hole.par >= 20) && sharedStyles.dim]}
              >
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      <View style={sharedStyles.hero}>
        <Text style={sharedStyles.heroTitle}>{hole.label}</Text>

        {hole.groupSkipped ? (
          <>
            <Text style={sharedStyles.heroTag}>HOLE SKIPPED FOR GROUP</Text>
            <Text style={sharedStyles.heroBody}>
              Excluded from strokes and par totals for everyone.
            </Text>
            <Action
              label="Undo group skip"
              variant="amber"
              disabled={locked}
              onPress={() => safeUpdate(() => unskipHoleForGroup(round, round.currentHole))}
            />
          </>
        ) : hasSelection ? (
          <>
            <View style={styles.selectionRow}>
              <View style={sharedStyles.flex}>
                <Text style={sharedStyles.heroTag}>TEE</Text>
                <Text style={styles.selection}>{hole.tee!.label}</Text>
              </View>
              <Text style={styles.arrow}>→</Text>
              <View style={sharedStyles.flex}>
                <Text style={sharedStyles.heroTag}>BASKET</Text>
                <Text style={styles.selection}>{hole.basket!.label}</Text>
              </View>
            </View>
            <Text style={sharedStyles.heroBody}>Same selection for everyone.</Text>
            {hole.substituted && hole.plannedBasket && (
              <Text style={sharedStyles.heroTag}>
                SUBSTITUTED FOR EMPTY {hole.plannedBasket.label.toUpperCase()} · SAVED LAYOUT UNCHANGED
              </Text>
            )}
            {round.mode === 'random' && (
              <View style={styles.heroActions}>
                {canRandomize ? (
                  <Action
                    label="Reroll hole"
                    variant="amber"
                    disabled={locked || availableCount === 0}
                    onPress={() => safeUpdate(() => drawHoleSelection(round, round.currentHole, rng))}
                  />
                ) : (
                  <Text style={sharedStyles.heroBody}>
                    Selection locked while scores are recorded. Clear scores to reroll.
                  </Text>
                )}
              </View>
            )}
            {canSubstitute && (
              <View style={styles.heroActions}>
                <Action
                  label={subState ? 'Close substitution' : hole.substituted ? 'Change substituted basket' : 'Basket empty? Substitute'}
                  variant="amber"
                  disabled={locked}
                  onPress={() => {
                    if (subState) {
                      setSubState(null);
                    } else {
                      const alternate =
                        hole.baskets.find((b) => b.id !== hole.basket?.id) ?? hole.baskets[0]!;
                      setSubState({ basketId: alternate.id, par: hole.par });
                    }
                  }}
                />
              </View>
            )}
          </>
        ) : (
          <>
            <Text style={sharedStyles.heroTag}>READY TO DRAW</Text>
            <Text style={sharedStyles.heroBody}>
              {availableCount > 0
                ? `${hole.tees.length} ${hole.tees.length === 1 ? 'tee' : 'tees'} × ${availableCount} available ${availableCount === 1 ? 'basket' : 'baskets'} (${hole.tees.length * availableCount} equal-odds combinations).`
                : 'No baskets are marked installed on this hole.'}
            </Text>
            {availableCount > 0 ? (
              <Action
                label="Randomize hole"
                variant="amber"
                disabled={locked}
                onPress={() => safeUpdate(() => drawHoleSelection(round, round.currentHole, rng))}
              />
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

      {!!hole.notes.trim() && (
        <View style={sharedStyles.noteBox}>
          <Text style={sharedStyles.noteTitle}>HOLE NOTES</Text>
          <Text style={sharedStyles.noteText}>{hole.notes}</Text>
        </View>
      )}

      {subState && canSubstitute && hole.tee && (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Substitute occupied basket</Text>
          <Text style={sharedStyles.caption}>
            Records the actual basket played for this round without changing your saved layout.
          </Text>
          <View style={sharedStyles.wrapRow}>
            {hole.baskets.map((basket) => (
              <Chip
                key={basket.id}
                label={`Substitute basket ${basket.label}`}
                selected={subState.basketId === basket.id}
                disabled={locked}
                onPress={() => setSubState((current) => current && { ...current, basketId: basket.id })}
              />
            ))}
          </View>
          <View style={sharedStyles.rowBetween}>
            <View style={sharedStyles.flex}>
              <Text style={styles.availTitle}>Optional par adjustment</Text>
              <Text style={sharedStyles.caption}>
                Keeps current Par {hole.par} unless adjusted (combo default: Par{' '}
                {resolveCombinationPar(hole, hole.tee.id, subState.basketId)}).
              </Text>
            </View>
            <View style={sharedStyles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease substitution par"
                disabled={locked || subState.par <= 1}
                onPress={() =>
                  setSubState((c) => c && { ...c, par: Math.max(1, c.par - 1) })
                }
                style={styles.stepBtn}
              >
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.parEditValue}>{subState.par}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase substitution par"
                disabled={locked || subState.par >= 20}
                onPress={() =>
                  setSubState((c) => c && { ...c, par: Math.min(20, c.par + 1) })
                }
                style={styles.stepBtn}
              >
                <Text style={styles.stepText}>+</Text>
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
            variant="secondary"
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

      {round.mode === 'random' && !scored && hole.baskets.length > 0 && (
        <View style={sharedStyles.card}>
          <View style={sharedStyles.rowBetween}>
            <View style={sharedStyles.flex}>
              <Text style={styles.availTitle}>
                {hole.movableBaskets ? 'Installed baskets (movable)' : 'Basket availability'}
              </Text>
              <Text style={sharedStyles.caption}>
                Toggle occupied sleeves for this round before drawing.
              </Text>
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
              <View style={sharedStyles.wrapRow}>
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
                  disabled={locked}
                  onPress={() => safeUpdate(() => skipHoleForGroup(round, round.currentHole))}
                />
              )}
            </>
          )}
        </View>
      )}

      {!!actionError && (
        <Text accessibilityRole="alert" style={sharedStyles.error}>
          {actionError}
        </Text>
      )}

      <View style={styles.sectionRow}>
        <Text style={sharedStyles.sectionTitle}>Your scorecard</Text>
        <Text accessibilityLiveRegion="polite" style={sharedStyles.caption}>
          {busy ? 'Saving…' : hasPending ? 'Not saved' : 'Saved on this device'}
        </Text>
      </View>
      <Text style={sharedStyles.body}>
        {hasSelection
          ? 'Tap − / + or the score box for quick entry, or tap a player name for Skip / Clear / exact strokes.'
          : 'Randomize the hole above (or skip it for the group) before entering strokes.'}
      </Text>

      {round.players.map((player) => {
        const score = hole.scores[player.id];
        const total = totals(round, player.id);
        const relative = formatRelativePar(total.relative);
        const scoreLabel =
          score === null ? 'unplayed' : score === 'skipped' ? 'skipped' : `${score} strokes`;

        return (
          <View key={player.id} style={styles.playerCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Edit ${player.name} score, hole ${round.currentHole + 1}, ${scoreLabel}`}
              accessibilityState={{ disabled: locked }}
              disabled={locked}
              onPress={() =>
                setEditor({
                  playerId: player.id,
                  holeIndex: round.currentHole,
                  text: typeof score === 'number' ? String(score) : '',
                })
              }
              style={({ pressed }) => [sharedStyles.flex, pressed && sharedStyles.dim]}
            >
              <Text style={styles.playerName}>{player.name}</Text>
              <Text style={sharedStyles.caption}>
                {total.played
                  ? `${total.strokes} strokes · ${relative} on ${total.played} played`
                  : 'No scored holes yet'}
                {total.skipped ? ` · ${total.skipped} skipped` : ''}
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
                  (locked || !hasSelection || pressed) && sharedStyles.dim,
                ]}
              >
                <Text style={styles.stepText}>−</Text>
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
                  typeof score === 'number' && styles.scoreBoxFilled,
                  (locked || !hasSelection || pressed) && sharedStyles.dim,
                ]}
              >
                <Text
                  style={[
                    styles.score,
                    typeof score === 'number' && styles.scoreFilled,
                  ]}
                >
                  {typeof score === 'number' ? score : score === 'skipped' ? 'Skip' : '—'}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Increase ${player.name} strokes`}
                accessibilityState={{ disabled: locked || !hasSelection }}
                disabled={locked || !hasSelection}
                onPress={() => handleQuickStep(player.id, 1)}
                style={({ pressed }) => [
                  styles.stepBtn,
                  (locked || !hasSelection || pressed) && sharedStyles.dim,
                ]}
              >
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
          </View>
        );
      })}

      <View style={styles.nav}>
        <View style={sharedStyles.flex}>
          <Action
            label="Previous hole"
            variant="secondary"
            disabled={locked || round.currentHole === 0}
            onPress={() => safeUpdate(() => moveToHole(round, round.currentHole - 1))}
          />
        </View>
        <View style={sharedStyles.flex}>
          <Action
            label="Next hole"
            disabled={locked || round.currentHole === round.holes.length - 1}
            onPress={() => safeUpdate(() => moveToHole(round, round.currentHole + 1))}
          />
        </View>
      </View>

      <Text style={sharedStyles.caption}>
        {complete
          ? 'All holes scored. Finish the round to archive it in Round History.'
          : 'Round incomplete · Unplayed and skipped holes do not count toward totals.'}
      </Text>

      <View style={styles.nav}>
        <View style={sharedStyles.flex}>
          <Action
            label="Finish round"
            variant={complete ? 'primary' : 'secondary'}
            disabled={locked}
            onPress={() => setShowFinishConfirm(true)}
          />
        </View>
        <View style={sharedStyles.flex}>
          <Action label="Back to home" variant="secondary" disabled={locked} onPress={onBackHome} />
        </View>
      </View>

      {!editor && saveProblem}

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
          style={styles.scrim}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <SafeAreaView style={styles.modalSafe}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalScroll}>
              <View style={styles.modalCard} accessibilityViewIsModal>
                <Text style={sharedStyles.eyebrow}>HOLE {(editor?.holeIndex ?? 0) + 1}</Text>
                <Text style={sharedStyles.sectionTitle}>{editedPlayer?.name}’s strokes</Text>
                <Text style={sharedStyles.body}>
                  Include penalty strokes. Leave a hole unplayed with “Clear score”, or mark it skipped.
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
                  style={[sharedStyles.input, styles.scoreInput]}
                  onChangeText={(text) =>
                    setEditor((current) => current && { ...current, text, error: undefined })
                  }
                  onSubmitEditing={() => enterModalScore()}
                />
                {!!editor?.error && (
                  <Text accessibilityRole="alert" style={sharedStyles.error}>
                    {editor.error}
                  </Text>
                )}
                <Action
                  label={busy ? 'Saving…' : 'Save score'}
                  disabled={locked}
                  onPress={() => enterModalScore()}
                />
                <View style={styles.nav}>
                  <View style={sharedStyles.flex}>
                    <Action
                      label="Skip hole"
                      variant="secondary"
                      disabled={locked}
                      onPress={() => enterModalScore('skipped')}
                    />
                  </View>
                  <View style={sharedStyles.flex}>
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
                  variant="secondary"
                  disabled={locked}
                  onPress={() => setEditor(null)}
                />
                {saveProblem}
              </View>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Finish Round Confirmation Modal */}
      <Modal
        visible={showFinishConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!locked) setShowFinishConfirm(false);
        }}
      >
        <View style={styles.scrim}>
          <SafeAreaView style={styles.modalSafe}>
            <ScrollView contentContainerStyle={styles.modalScroll}>
              <View style={styles.modalCard} accessibilityViewIsModal>
                <Text style={sharedStyles.eyebrow}>FINISH ROUND</Text>
                <Text style={sharedStyles.sectionTitle}>
                  {complete ? 'Save completed scorecard?' : 'Finish incomplete round?'}
                </Text>
                <Text style={sharedStyles.body}>
                  {complete
                    ? 'This scorecard will be archived in Round History so you can start a new round.'
                    : 'Some holes are unplayed or skipped. Finishing preserves those entries as-is without inventing scores, and marks the round incomplete in Round History.'}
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
  roundHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  of: { fontSize: 20, color: colors.muted, fontWeight: '400' },
  parBadge: {
    backgroundColor: colors.amber,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
  },
  parText: { fontWeight: '800', color: colors.forest, fontSize: 15 },
  parHint: { fontSize: 10, fontWeight: '700', color: colors.amberInk },
  parEditValue: { fontSize: 22, fontWeight: '800', color: colors.forest, minWidth: 32, textAlign: 'center' },
  selectionRow: { flexDirection: 'row', gap: 14, alignItems: 'center', marginVertical: 4 },
  selection: { color: colors.white, fontSize: 22, fontWeight: '700', marginTop: 4 },
  arrow: { fontSize: 24, color: '#AFC4AE' },
  heroActions: { marginTop: 6 },
  availTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  sectionRow: { gap: 4 },
  playerCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  playerName: { color: colors.ink, fontSize: 18, fontWeight: '700', marginBottom: 4 },
  stepperGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontSize: 22, fontWeight: '800', color: colors.forest },
  scoreBox: {
    backgroundColor: colors.cream,
    borderRadius: 12,
    minWidth: 50,
    height: 48,
    paddingHorizontal: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scoreBoxFilled: {
    backgroundColor: colors.forest,
  },
  score: { fontSize: 20, color: colors.forest, fontWeight: '800' },
  scoreFilled: { color: colors.white },
  nav: { flexDirection: 'row', gap: 10 },
  scrim: { flex: 1, backgroundColor: '#10281FDB' },
  modalSafe: { flex: 1 },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  modalCard: {
    backgroundColor: colors.cream,
    borderRadius: 24,
    padding: 24,
    gap: 14,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  scoreInput: { flex: 0, fontSize: 32, textAlign: 'center', minHeight: 72 },
});
