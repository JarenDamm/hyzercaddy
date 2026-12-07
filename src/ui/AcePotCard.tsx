import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Course } from '../course';
import type { LeagueRole } from '../league';
import {
  activeBonusAceHoleForCourse,
  addAcePotContribution,
  adjustAcePotBalance,
  adjustBonusAcePotBalance,
  drawBonusAceHole,
  formatAcePotClaimSummary,
  recordAcePotPayout,
  setBonusAceHole,
  toggleBonusAceEligibleHole,
  type AcePotState,
} from '../sideGames';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  role: LeagueRole;
  course: Course;
  attendeeNames: string[];
  paidAttendeeCount: number;
  acePot: AcePotState;
  locked: boolean;
  newId: () => string;
  rng?: () => number;
  onUpdateAcePot: (updater: (current: AcePotState) => AcePotState) => void;
};

export function AcePotCard({
  role,
  course,
  attendeeNames,
  paidAttendeeCount,
  acePot,
  locked,
  newId,
  rng = Math.random,
  onUpdateAcePot,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [showPayout, setShowPayout] = useState(false);
  const [showEligiblePicker, setShowEligiblePicker] = useState(false);
  const [selectedWinners, setSelectedWinners] = useState<string[]>([]);
  const [customWinner, setCustomWinner] = useState('');
  const [holeText, setHoleText] = useState('');
  const [payoutPercent, setPayoutPercent] = useState<50 | 100>(100);
  const [includeBonusOverride, setIncludeBonusOverride] = useState<boolean | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const contributorCount = paidAttendeeCount > 0 ? paidAttendeeCount : attendeeNames.length;
  const tonightAddAmount = Math.round(contributorCount * acePot.buyInPerPlayer * 100) / 100;
  const activeBonusHole = activeBonusAceHoleForCourse(acePot, course.id);
  const eligiblePool = useMemo(() => {
    const saved = acePot.bonusEligibleByCourse[course.id];
    if (saved && saved.length > 0) {
      return saved.filter((i) => i >= 0 && i < course.holes.length);
    }
    return course.holes.map((_, i) => i);
  }, [acePot.bonusEligibleByCourse, course]);

  const parsedPayoutHole = Number(holeText.trim());
  const autoMatchesBonusHole =
    Number.isSafeInteger(parsedPayoutHole) &&
    activeBonusHole !== null &&
    parsedPayoutHole === activeBonusHole.holeNumber;
  const effectiveIncludeBonus =
    includeBonusOverride !== null ? includeBonusOverride : autoMatchesBonusHole;

  function toggleWinner(name: string) {
    setSelectedWinners((curr) =>
      curr.includes(name) ? curr.filter((n) => n !== name) : [...curr, name],
    );
    setError('');
  }

  function handleRandomizeBonusHole() {
    try {
      setError('');
      const next = drawBonusAceHole(acePot, course, rng);
      onUpdateAcePot(() => next);
      setNotice(
        `Tonight’s Bonus Ace Hole: Hole ${next.bonusHoleNumber}${
          next.bonusBalance > 0 ? ` (+$${next.bonusBalance.toFixed(0)} bonus)` : ''
        }!`,
      );
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function handleRecordPayout() {
    const winners = Array.from(
      new Set([
        ...selectedWinners,
        ...customWinner
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ]),
    );
    const holeNumber =
      Number.isSafeInteger(parsedPayoutHole) && parsedPayoutHole >= 1
        ? parsedPayoutHole
        : undefined;

    try {
      setError('');
      const next = recordAcePotPayout(acePot, {
        winners,
        courseName: course.name,
        holeNumber,
        payoutPercent,
        includeBonusPot: effectiveIncludeBonus,
        newId,
      });
      onUpdateAcePot(() => next);
      const claim = next.history[0];
      setNotice(claim ? formatAcePotClaimSummary(claim) : 'Ace payout recorded.');
      setSelectedWinners([]);
      setCustomWinner('');
      setHoleText('');
      setIncludeBonusOverride(null);
      setShowPayout(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (role === 'player') {
    if (
      acePot.balance <= 0 &&
      acePot.bonusBalance <= 0 &&
      !activeBonusHole &&
      acePot.history.length === 0
    ) {
      return null;
    }
    return (
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>LEAGUE ACE POT</Text>
            <Text style={[styles.balanceText, { color: colors.primary }]}>
              ${acePot.balance.toFixed(0)}
            </Text>
          </View>
          <View style={[styles.ratePill, { backgroundColor: colors.accentSoft }]}>
            <Text style={[styles.ratePillText, { color: colors.accentSoftText }]}>
              ${acePot.buyInPerPlayer}/player
            </Text>
          </View>
        </View>

        {activeBonusHole && (
          <View
            style={[
              styles.bonusBanner,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <Text style={[styles.bonusBannerTitle, { color: colors.accentSoftText }]}>
              ★ BONUS ACE HOLE · HOLE {activeBonusHole.holeNumber}
            </Text>
            <Text style={[styles.bonusBannerSub, { color: colors.text }]}>
              {acePot.bonusBalance > 0
                ? `Ace Hole ${activeBonusHole.holeNumber} tonight for an extra +$${acePot.bonusBalance.toFixed(0)} ($${(acePot.balance + acePot.bonusBalance).toFixed(0)} total)!`
                : `Bigger Ace payout active on Hole ${activeBonusHole.holeNumber} tonight!`}
            </Text>
          </View>
        )}

        {acePot.history.length > 0 && (
          <View style={styles.historyWrap}>
            <Text style={shared.caption}>Recent aces:</Text>
            {acePot.history.slice(0, 3).map((claim) => (
              <Text key={claim.id} style={shared.caption}>
                • {formatAcePotClaimSummary(claim)}
              </Text>
            ))}
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={shared.card}>
      <View style={shared.rowBetween}>
        <View style={shared.flex}>
          <Text style={shared.eyebrow}>CARRY-OVER ACE POT</Text>
          <Text style={[styles.balanceText, { color: colors.primary }]}>
            ${acePot.balance.toFixed(0)}
          </Text>
        </View>
        <View style={shared.row}>
          <Action
            label="-$5"
            accessibilityLabel="Subtract 5 from Ace Pot"
            variant="ghost"
            compact
            disabled={locked || acePot.balance <= 0}
            onPress={() => onUpdateAcePot((curr) => adjustAcePotBalance(curr, -5))}
          />
          <Action
            label="+$5"
            accessibilityLabel="Add 5 to Ace Pot"
            variant="secondary"
            compact
            disabled={locked}
            onPress={() => onUpdateAcePot((curr) => adjustAcePotBalance(curr, 5))}
          />
        </View>
      </View>

      <View style={shared.row}>
        <TextInput
          accessibilityLabel="Ace pot buy-in per player"
          placeholder="$/player"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          returnKeyType="done"
          value={acePot.buyInPerPlayer > 0 ? String(acePot.buyInPerPlayer) : ''}
          editable={!locked}
          style={[shared.input, styles.rateInput]}
          onChangeText={(text) => {
            const parsed = Number(text.trim());
            const nextRate = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
            onUpdateAcePot((curr) => ({ ...curr, buyInPerPlayer: nextRate }));
          }}
        />
        <View style={shared.flex}>
          <Action
            label={
              contributorCount > 0
                ? `Add ${contributorCount} players (+$${tonightAddAmount.toFixed(0)})`
                : 'Add tonight’s players'
            }
            accessibilityLabel="Add tonight's players to Ace Pot"
            variant="secondary"
            compact
            disabled={locked || contributorCount === 0 || acePot.buyInPerPlayer <= 0}
            onPress={() => {
              onUpdateAcePot((curr) => addAcePotContribution(curr, contributorCount));
              setNotice(
                `Added $${tonightAddAmount.toFixed(0)} (${contributorCount} × $${acePot.buyInPerPlayer}) to Ace Pot.`,
              );
              setError('');
            }}
          />
        </View>
      </View>

      {/* Random Bonus Ace Pot Hole Section */}
      <View
        style={[
          styles.bonusBox,
          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
        ]}
      >
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>★ BONUS ACE POT HOLE</Text>
            <Text style={[styles.bonusTitle, { color: colors.text }]}>
              {activeBonusHole
                ? `Hole ${activeBonusHole.holeNumber}${
                    acePot.bonusBalance > 0 ? ` · +$${acePot.bonusBalance.toFixed(0)} bonus` : ''
                  }`
                : acePot.bonusBalance > 0
                  ? `Bonus Pool: $${acePot.bonusBalance.toFixed(0)} (No hole drawn)`
                  : 'Optional bigger Ace payout hole'}
            </Text>
          </View>
          <View style={shared.row}>
            <Action
              label="-$5"
              accessibilityLabel="Subtract 5 from Bonus Ace Pot"
              variant="ghost"
              compact
              disabled={locked || acePot.bonusBalance <= 0}
              onPress={() => onUpdateAcePot((curr) => adjustBonusAcePotBalance(curr, -5))}
            />
            <Action
              label="+$5"
              accessibilityLabel="Add 5 to Bonus Ace Pot"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() => onUpdateAcePot((curr) => adjustBonusAcePotBalance(curr, 5))}
            />
          </View>
        </View>

        <View style={shared.row}>
          <View style={shared.flex}>
            <Action
              label={activeBonusHole ? 'Redraw bonus hole' : 'Randomize bonus hole'}
              accessibilityLabel="Randomize bonus ace hole"
              variant="amber"
              compact
              disabled={locked}
              onPress={handleRandomizeBonusHole}
            />
          </View>
          {activeBonusHole && (
            <Action
              label="Clear"
              accessibilityLabel="Clear bonus ace hole"
              variant="ghost"
              compact
              disabled={locked}
              onPress={() => {
                onUpdateAcePot((curr) => setBonusAceHole(curr, course, null));
                setNotice('');
              }}
            />
          )}
        </View>

        <View style={shared.rowBetween}>
          <Text style={shared.caption}>
            Eligible pool: {eligiblePool.length}/{course.holes.length} holes
          </Text>
          <Chip
            label={showEligiblePicker ? 'Hide holes' : 'Filter holes'}
            accessibilityLabel="Filter eligible bonus ace holes"
            selected={showEligiblePicker}
            disabled={locked}
            onPress={() => setShowEligiblePicker((v) => !v)}
          />
        </View>

        {showEligiblePicker && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.holeStrip}
          >
            {course.holes.map((hole, idx) => {
              const eligible = eligiblePool.includes(idx);
              const isDrawn = activeBonusHole?.holeIndex === idx;
              return (
                <Pressable
                  key={hole.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Toggle bonus ace eligibility hole ${hole.number}`}
                  accessibilityState={{ selected: eligible, disabled: locked }}
                  disabled={locked}
                  onPress={() =>
                    onUpdateAcePot((curr) => toggleBonusAceEligibleHole(curr, course, idx))
                  }
                  style={[
                    styles.holePill,
                    {
                      backgroundColor: isDrawn
                        ? colors.accent
                        : eligible
                          ? colors.primary
                          : colors.surface,
                      borderColor: isDrawn
                        ? colors.accent
                        : eligible
                          ? colors.primary
                          : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.holePillText,
                      {
                        color: isDrawn
                          ? colors.accentText
                          : eligible
                            ? colors.primaryText
                            : colors.muted,
                      },
                    ]}
                  >
                    H{hole.number}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      <Action
        label={showPayout ? 'Cancel Ace payout' : 'Record Ace hit & payout'}
        accessibilityLabel={showPayout ? 'Cancel Ace payout' : 'Record Ace payout'}
        variant={showPayout ? 'ghost' : 'secondary'}
        compact
        disabled={locked || (!showPayout && acePot.balance <= 0 && acePot.bonusBalance <= 0)}
        onPress={() => {
          setShowPayout((v) => !v);
          setIncludeBonusOverride(null);
          setError('');
        }}
      />

      {showPayout && (
        <View
          style={[
            styles.payoutBox,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Text style={shared.caption}>Select Ace hitter(s) — splits evenly for multiple aces:</Text>
          {attendeeNames.length > 0 && (
            <View style={shared.wrapRow}>
              {attendeeNames.map((name) => (
                <Chip
                  key={name}
                  label={selectedWinners.includes(name) ? `${name} ✓` : name}
                  accessibilityLabel={`Select Ace winner ${name}`}
                  selected={selectedWinners.includes(name)}
                  disabled={locked}
                  onPress={() => toggleWinner(name)}
                />
              ))}
            </View>
          )}
          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Ace winner name"
              placeholder="Or type name(s)"
              placeholderTextColor={colors.muted}
              value={customWinner}
              editable={!locked}
              style={shared.input}
              onChangeText={(t) => {
                setCustomWinner(t);
                setError('');
              }}
            />
            <TextInput
              accessibilityLabel="Ace hole number"
              placeholder="Hole #"
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              returnKeyType="done"
              value={holeText}
              editable={!locked}
              style={[shared.input, styles.holeInput]}
              onChangeText={(t) => {
                setHoleText(t);
                setIncludeBonusOverride(null);
              }}
            />
          </View>
          <View style={shared.wrapRow}>
            <Chip
              label="100% pot"
              accessibilityLabel="Payout 100 percent of Ace Pot"
              selected={payoutPercent === 100}
              disabled={locked}
              onPress={() => setPayoutPercent(100)}
            />
            <Chip
              label="50% pot"
              accessibilityLabel="Payout 50 percent of Ace Pot"
              selected={payoutPercent === 50}
              disabled={locked}
              onPress={() => setPayoutPercent(50)}
            />
            {acePot.bonusBalance > 0 && (
              <Chip
                label={
                  effectiveIncludeBonus
                    ? `Bonus +$${acePot.bonusBalance.toFixed(0)} ✓`
                    : `Include bonus (+$${acePot.bonusBalance.toFixed(0)})`
                }
                accessibilityLabel="Include bonus ace pot in payout"
                selected={effectiveIncludeBonus}
                disabled={locked}
                onPress={() => setIncludeBonusOverride(!effectiveIncludeBonus)}
              />
            )}
          </View>
          <Action
            label="Confirm Ace payout"
            accessibilityLabel="Confirm Ace pot payout"
            compact
            disabled={locked}
            onPress={handleRecordPayout}
          />
        </View>
      )}

      {!!notice && <Text style={[styles.noticeText, { color: colors.primary }]}>{notice}</Text>}
      {!!error && (
        <Text accessibilityRole="alert" style={shared.error}>
          {error}
        </Text>
      )}

      {acePot.history.length > 0 && (
        <View style={styles.historyWrap}>
          <Text style={shared.caption}>Ace Pot payout history:</Text>
          {acePot.history.slice(0, 5).map((claim) => (
            <View key={claim.id} style={shared.rowBetween}>
              <Text style={[shared.caption, shared.flex]}>
                • {formatAcePotClaimSummary(claim)}
              </Text>
              <Action
                label="Share"
                variant="ghost"
                compact
                onPress={() => {
                  void Share.share({ message: formatAcePotClaimSummary(claim) }).catch(
                    () => undefined,
                  );
                }}
              />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  balanceText: { fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'] },
  ratePill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  ratePillText: { fontSize: 12, fontWeight: '800' },
  rateInput: { maxWidth: 92 },
  holeInput: { maxWidth: 82 },
  bonusBanner: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 3 },
  bonusBannerTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  bonusBannerSub: { fontSize: 13, fontWeight: '700' },
  bonusBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  bonusTitle: { fontSize: 14, fontWeight: '800' },
  holeStrip: { gap: 6, paddingVertical: 2 },
  holePill: {
    minWidth: 42,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  holePillText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  payoutBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  historyWrap: { gap: 4 },
  noticeText: { fontSize: 12, fontWeight: '700' },
});
