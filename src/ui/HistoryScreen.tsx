import React, { useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import {
  formatRelativePar,
  formatRoundSummary,
  isRoundComplete,
  roundScoreStats,
  totals,
  type Round,
} from '../round';
import { Action, makeSharedStyles, relativeTone, useTheme } from './theme';

type Props = {
  rounds: Round[];
  locked: boolean;
  onDeleteRound: (roundId: string) => void;
};

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function HistoryScreen({ rounds, locked, onDeleteRound }: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = rounds.find((r) => r.id === selectedId) ?? null;

  if (selected) {
    const complete = isRoundComplete(selected);
    return (
      <>
        <View style={shared.hero}>
          <Text style={shared.heroTag}>
            SAVED SCORECARD · {selected.format === 'doubles' ? 'DOUBLES · ' : ''}
            {selected.layout
              ? selected.layout.name.toUpperCase()
              : selected.mode === 'random'
                ? 'RANDOMIZED'
                : 'FIXED'}
          </Text>
          <Text style={shared.heroTitle}>{selected.course.name}</Text>
          <Text style={shared.heroBody}>
            {formatDate(selected.finishedAt ?? selected.createdAt)} ·{' '}
            {complete ? 'Complete round' : 'Incomplete round'}
          </Text>
        </View>

        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Final totals</Text>
          {selected.players.map((player) => {
            const total = totals(selected, player.id);
            const stats = roundScoreStats(selected, player.id);
            const relColors = relativeTone(colors, total.relative);
            return (
              <View key={player.id} style={[styles.summaryBlock, { borderBottomColor: colors.border }]}>
                <View style={styles.summaryRow}>
                  <View style={shared.flex}>
                    <Text style={[styles.playerName, { color: colors.text }]}>{player.name}</Text>
                    <Text style={shared.caption}>
                      {total.played} played{total.skipped ? ` · ${total.skipped} skipped` : ''}
                    </Text>
                  </View>
                  <View style={[styles.totalPill, { backgroundColor: total.played ? relColors.bg : colors.surfaceAlt }]}>
                    <Text
                      style={[
                        styles.totalValue,
                        { color: total.played ? relColors.text : colors.muted },
                      ]}
                    >
                      {total.played ? `${total.strokes} (${formatRelativePar(total.relative)})` : '—'}
                    </Text>
                  </View>
                </View>
                {stats.played > 0 && (
                  <View style={shared.wrapRow}>
                    {stats.aces > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.accentSoft }]}>
                        <Text style={[styles.statPillText, { color: colors.accentSoftText }]}>
                          {stats.aces} {stats.aces === 1 ? 'Ace' : 'Aces'}
                        </Text>
                      </View>
                    )}
                    {stats.eaglesOrBetter > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.birdieBg }]}>
                        <Text style={[styles.statPillText, { color: colors.birdieText }]}>
                          {stats.eaglesOrBetter} {stats.eaglesOrBetter === 1 ? 'Eagle+' : 'Eagles+'}
                        </Text>
                      </View>
                    )}
                    {stats.birdies > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.birdieBg }]}>
                        <Text style={[styles.statPillText, { color: colors.birdieText }]}>
                          {stats.birdies} {stats.birdies === 1 ? 'Birdie' : 'Birdies'}
                        </Text>
                      </View>
                    )}
                    {stats.pars > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.parBg }]}>
                        <Text style={[styles.statPillText, { color: colors.parText }]}>
                          {stats.pars} {stats.pars === 1 ? 'Par' : 'Pars'}
                        </Text>
                      </View>
                    )}
                    {stats.bogeys > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.bogeyBg }]}>
                        <Text style={[styles.statPillText, { color: colors.bogeyText }]}>
                          {stats.bogeys} {stats.bogeys === 1 ? 'Bogey' : 'Bogeys'}
                        </Text>
                      </View>
                    )}
                    {stats.doubleBogeyPlus > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.dangerSoft }]}>
                        <Text style={[styles.statPillText, { color: colors.danger }]}>
                          {stats.doubleBogeyPlus} Double+
                        </Text>
                      </View>
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Hole-by-hole</Text>
          {selected.holes.map((hole) => (
            <View key={hole.id} style={[styles.holeRow, { borderBottomColor: colors.border }]}>
              <View style={shared.rowBetween}>
                <Text style={[styles.holeHeading, { color: colors.text }]}>
                  Hole {hole.number} · {hole.label}
                </Text>
                <Text style={shared.caption}>Par {hole.par}</Text>
              </View>
              <Text style={shared.caption}>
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
              <View style={shared.wrapRow}>
                {selected.players.map((player) => {
                  const score = hole.scores[player.id];
                  const label =
                    typeof score === 'number' ? String(score) : score === 'skipped' ? 'Skip' : '—';
                  return (
                    <View
                      key={player.id}
                      style={[styles.holeScorePill, { backgroundColor: colors.surfaceAlt }]}
                    >
                      <Text style={[styles.holeScoreText, { color: colors.text }]}>
                        {player.name}: {label}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ))}
        </View>

        {selected.ctpReports.length > 0 && (
          <View style={shared.card}>
            <Text style={shared.sectionTitle}>CTP flag reports</Text>
            {selected.ctpHoleIndices.map((holeIdx) => {
              const reports = selected.ctpReports.filter((r) => r.holeIndex === holeIdx);
              if (reports.length === 0) return null;
              const latest = reports[reports.length - 1]!;
              return (
                <Text key={holeIdx} style={shared.body}>
                  Hole {latest.holeNumber}: {reports.map((r) => r.playerName).join(' → ')}
                </Text>
              );
            })}
          </View>
        )}

        <Action
          label="Share scorecard"
          onPress={() => {
            void Share.share({ message: formatRoundSummary(selected) }).catch(() => undefined);
          }}
        />
        <Action label="Back to history" variant="secondary" compact onPress={() => setSelectedId(null)} />
        <Action
          label="Delete saved scorecard"
          variant="danger"
          compact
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
      <Text style={shared.title}>Round history</Text>

      {rounds.length === 0 ? (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No finished rounds yet</Text>
          <Text style={shared.body}>
            Finish an active round from its scorecard to archive it here offline.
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
              style={({ pressed }) => [shared.card, pressed && shared.dim]}
            >
              <View style={shared.rowBetween}>
                <Text style={shared.eyebrow}>
                  {round.format === 'doubles' ? 'DOUBLES · ' : ''}
                  {round.layout
                    ? round.layout.name.toUpperCase()
                    : round.mode === 'random'
                      ? 'RANDOMIZED'
                      : 'FIXED'}{' '}
                  · {formatDate(round.finishedAt ?? round.createdAt)}
                </Text>
                <View
                  style={[
                    styles.badge,
                    { backgroundColor: complete ? colors.birdieBg : colors.accentSoft },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      { color: complete ? colors.birdieText : colors.accentSoftText },
                    ]}
                  >
                    {complete ? 'COMPLETE' : 'INCOMPLETE'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.courseName, { color: colors.text }]}>{round.course.name}</Text>
              <Text style={shared.caption}>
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
    </>
  );
}

const styles = StyleSheet.create({
  courseName: { fontSize: 18, fontWeight: '800' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  summaryBlock: { gap: 8, paddingVertical: 10, borderBottomWidth: 1 },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
  statPillText: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  playerName: { fontSize: 15, fontWeight: '700' },
  totalPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9 },
  totalValue: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
  holeRow: { gap: 4, paddingVertical: 10, borderBottomWidth: 1 },
  holeHeading: { fontSize: 14, fontWeight: '700' },
  holeScorePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  holeScoreText: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
