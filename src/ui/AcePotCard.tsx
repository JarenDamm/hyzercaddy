import React, { useMemo, useState } from 'react';
import { Share, StyleSheet, Text, TextInput, View } from 'react-native';
import type { LeagueRole } from '../league';
import {
  addAcePotContribution,
  adjustAcePotBalance,
  formatAcePotClaimSummary,
  recordAcePotPayout,
  type AcePotState,
} from '../sideGames';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  role: LeagueRole;
  courseName: string;
  attendeeNames: string[];
  paidAttendeeCount: number;
  acePot: AcePotState;
  locked: boolean;
  newId: () => string;
  onUpdateAcePot: (updater: (current: AcePotState) => AcePotState) => void;
};

export function AcePotCard({
  role,
  courseName,
  attendeeNames,
  paidAttendeeCount,
  acePot,
  locked,
  newId,
  onUpdateAcePot,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [showPayout, setShowPayout] = useState(false);
  const [selectedWinners, setSelectedWinners] = useState<string[]>([]);
  const [customWinner, setCustomWinner] = useState('');
  const [holeText, setHoleText] = useState('');
  const [payoutPercent, setPayoutPercent] = useState<50 | 100>(100);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const contributorCount = paidAttendeeCount > 0 ? paidAttendeeCount : attendeeNames.length;
  const tonightAddAmount = Math.round(contributorCount * acePot.buyInPerPlayer * 100) / 100;

  function toggleWinner(name: string) {
    setSelectedWinners((curr) =>
      curr.includes(name) ? curr.filter((n) => n !== name) : [...curr, name],
    );
    setError('');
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
    const parsedHole = Number(holeText.trim());
    const holeNumber =
      Number.isSafeInteger(parsedHole) && parsedHole >= 1 ? parsedHole : undefined;

    try {
      setError('');
      const next = recordAcePotPayout(acePot, {
        winners,
        courseName,
        holeNumber,
        payoutPercent,
        newId,
      });
      onUpdateAcePot(() => next);
      const claim = next.history[0];
      setNotice(claim ? formatAcePotClaimSummary(claim) : 'Ace payout recorded.');
      setSelectedWinners([]);
      setCustomWinner('');
      setHoleText('');
      setShowPayout(false);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  if (role === 'player') {
    if (acePot.balance <= 0 && acePot.history.length === 0) return null;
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

      <Action
        label={showPayout ? 'Cancel Ace payout' : 'Record Ace hit & payout'}
        accessibilityLabel={showPayout ? 'Cancel Ace payout' : 'Record Ace payout'}
        variant={showPayout ? 'ghost' : 'amber'}
        compact
        disabled={locked || (!showPayout && acePot.balance <= 0)}
        onPress={() => {
          setShowPayout((v) => !v);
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
              onChangeText={setHoleText}
            />
          </View>
          <View style={shared.row}>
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
  payoutBox: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  historyWrap: { gap: 4 },
  noticeText: { fontSize: 12, fontWeight: '700' },
});
