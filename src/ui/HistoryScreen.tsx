import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatRelativePar, isRoundComplete, totals, type Round } from '../round';
import { Action, colors, sharedStyles } from './theme';

type Props = {
  rounds: Round[];
  locked: boolean;
  onDeleteRound: (roundId: string) => void;
  onBack: () => void;
};

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function HistoryScreen({ rounds, locked, onDeleteRound, onBack }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = rounds.find((r) => r.id === selectedId) ?? null;

  if (selected) {
    const complete = isRoundComplete(selected);
    return (
      <>
        <View style={sharedStyles.hero}>
          <Text style={sharedStyles.heroTag}>
            SAVED SCORECARD ·{' '}
            {selected.layout
              ? selected.layout.name.toUpperCase()
              : selected.mode === 'random'
                ? 'RANDOMIZED'
                : 'FIXED'}
          </Text>
          <Text style={sharedStyles.heroTitle}>{selected.course.name}</Text>
          <Text style={sharedStyles.heroBody}>
            {formatDate(selected.finishedAt ?? selected.createdAt)} ·{' '}
            {complete ? 'Complete round' : 'Incomplete round'}
          </Text>
        </View>

        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Final totals</Text>
          {selected.players.map((player) => {
            const total = totals(selected, player.id);
            return (
              <View key={player.id} style={styles.summaryRow}>
                <View style={sharedStyles.flex}>
                  <Text style={styles.playerName}>{player.name}</Text>
                  <Text style={sharedStyles.caption}>
                    {total.played} played{total.skipped ? ` · ${total.skipped} skipped` : ''}
                  </Text>
                </View>
                <Text style={styles.totalValue}>
                  {total.played ? `${total.strokes} (${formatRelativePar(total.relative)})` : '—'}
                </Text>
              </View>
            );
          })}
        </View>

        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Hole-by-hole</Text>
          {selected.holes.map((hole) => (
            <View key={hole.id} style={styles.holeRow}>
              <View style={sharedStyles.rowBetween}>
                <Text style={styles.holeHeading}>
                  Hole {hole.number} · {hole.label}
                </Text>
                <Text style={sharedStyles.caption}>Par {hole.par}</Text>
              </View>
              <Text style={sharedStyles.caption}>
                {hole.groupSkipped
                  ? 'Skipped for group'
                  : hole.tee && hole.basket
                    ? `${hole.tee.label} → ${hole.basket.label}${
                        hole.substituted && hole.plannedBasket
                          ? ` (substituted for ${hole.plannedBasket.label})`
                          : ''
                      }`
                    : 'Not drawn'}
              </Text>
              <View style={sharedStyles.wrapRow}>
                {selected.players.map((player) => {
                  const score = hole.scores[player.id];
                  const label =
                    typeof score === 'number' ? String(score) : score === 'skipped' ? 'Skip' : '—';
                  return (
                    <Text key={player.id} style={styles.holeScorePill}>
                      {player.name}: {label}
                    </Text>
                  );
                })}
              </View>
            </View>
          ))}
        </View>

        <Action label="Back to history" variant="secondary" onPress={() => setSelectedId(null)} />
        <Action
          label="Delete saved scorecard"
          variant="danger"
          disabled={locked}
          onPress={() => {
            onDeleteRound(selected.id);
            setSelectedId(null);
          }}
        />
      </>
    );
  }

  return (
    <>
      <Text style={sharedStyles.eyebrow}>OFFLINE ARCHIVE</Text>
      <Text style={sharedStyles.title}>Round history</Text>
      <Text style={sharedStyles.body}>
        Completed scorecards keep their exact course snapshot, tees, baskets, and pars.
      </Text>

      {rounds.length === 0 ? (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>No finished rounds yet</Text>
          <Text style={sharedStyles.body}>
            Finish an active round from its scorecard to archive it here.
          </Text>
        </View>
      ) : (
        rounds.map((round) => {
          const complete = isRoundComplete(round);
          return (
            <Pressable
              key={round.id}
              accessibilityRole="button"
              accessibilityLabel={`View saved scorecard for ${round.course.name}`}
              onPress={() => setSelectedId(round.id)}
              style={({ pressed }) => [sharedStyles.card, pressed && sharedStyles.dim]}
            >
              <View style={sharedStyles.rowBetween}>
                <Text style={sharedStyles.eyebrow}>
                  {round.layout
                    ? round.layout.name.toUpperCase()
                    : round.mode === 'random'
                      ? 'RANDOMIZED'
                      : 'FIXED'}{' '}
                  · {formatDate(round.finishedAt ?? round.createdAt)}
                </Text>
                <Text style={complete ? styles.completeBadge : styles.incompleteBadge}>
                  {complete ? 'COMPLETE' : 'INCOMPLETE'}
                </Text>
              </View>
              <Text style={styles.courseName}>{round.course.name}</Text>
              <Text style={sharedStyles.caption}>
                {round.players
                  .map((p) => {
                    const t = totals(round, p.id);
                    return `${p.name}: ${t.played ? `${t.strokes} (${formatRelativePar(t.relative)})` : '—'}`;
                  })
                  .join(' · ')}
              </Text>
            </Pressable>
          );
        })
      )}

      <Action label="Back to home" variant="secondary" onPress={onBack} />
    </>
  );
}

const styles = StyleSheet.create({
  courseName: { fontSize: 19, fontWeight: '700', color: colors.forest },
  completeBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.forest,
    backgroundColor: colors.sage,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  incompleteBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.amberInk,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.cream,
  },
  playerName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  totalValue: { fontSize: 18, fontWeight: '800', color: colors.forest },
  holeRow: {
    gap: 4,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.cream,
  },
  holeHeading: { fontSize: 14, fontWeight: '700', color: colors.ink },
  holeScorePill: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.forest,
    backgroundColor: colors.cream,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    overflow: 'hidden',
  },
});
