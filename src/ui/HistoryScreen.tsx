import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  computeHistoryTrend,
  filterFinishedRounds,
  formatAvgRelative,
  formatRoundsCsv,
  listHistoryCourses,
  type HistoryFormatFilter,
} from '../history';
import {
  formatHolePlayerStatsTags,
  formatRelativePar,
  formatRoundSummary,
  isRoundComplete,
  roundScoreStats,
  roundThrowStats,
  totals,
  type Round,
} from '../round';
import { computeMatchPlayStandings, computeSkinsStandings } from '../sideGames';
import {
  Action,
  Chip,
  makeSharedStyles,
  relativeTone,
  scoreTone,
  SegmentedControl,
  useTheme,
} from './theme';

type Props = {
  rounds: Round[];
  playerDisplayName?: string;
  locked: boolean;
  onDeleteRound: (roundId: string) => void;
};

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' });
}

export function HistoryScreen({
  rounds,
  playerDisplayName = '',
  locked,
  onDeleteRound,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<HistoryFormatFilter>('all');
  const [courseFilterId, setCourseFilterId] = useState<string | null>(null);

  const selected = rounds.find((r) => r.id === selectedId) ?? null;

  const courseOptions = useMemo(() => listHistoryCourses(rounds), [rounds]);
  const activeCourseId =
    courseFilterId && courseOptions.some((c) => c.id === courseFilterId) ? courseFilterId : null;

  const filteredRounds = useMemo(
    () =>
      filterFinishedRounds(rounds, {
        query: searchQuery,
        format: formatFilter,
        courseId: activeCourseId,
      }),
    [rounds, searchQuery, formatFilter, activeCourseId],
  );

  const trend = useMemo(
    () => computeHistoryTrend(filteredRounds, playerDisplayName),
    [filteredRounds, playerDisplayName],
  );

  if (selected) {
    const complete = isRoundComplete(selected);
    const skinsResult =
      selected.sideGame?.type === 'skins'
        ? computeSkinsStandings(selected, selected.sideGame.skinValue)
        : null;
    const matchPlayResult =
      selected.sideGame?.type === 'match-play' ? computeMatchPlayStandings(selected) : null;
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
          {skinsResult && (
            <View
              style={[
                styles.sideGameSummary,
                { backgroundColor: colors.accentSoft, borderColor: colors.accent },
              ]}
            >
              <Text style={[styles.badgeText, { color: colors.accentSoftText }]}>
                SKINS RESULT{skinsResult.skinValue > 0 ? ` · $${skinsResult.skinValue}/SKIN` : ''}
              </Text>
              <Text style={[styles.holeHeading, { color: colors.text }]}>
                {skinsResult.perPlayer
                  .map(
                    (p) =>
                      `${p.playerName}: ${p.skins}${skinsResult.skinValue > 0 ? ` ($${p.value.toFixed(0)})` : ''}`,
                  )
                  .join(' · ')}
              </Text>
            </View>
          )}
          {matchPlayResult && (
            <View
              style={[
                styles.sideGameSummary,
                { backgroundColor: colors.secondaryBg, borderColor: colors.primary },
              ]}
            >
              <Text style={[styles.badgeText, { color: colors.primary }]}>MATCH PLAY RESULT</Text>
              <Text style={[styles.holeHeading, { color: colors.text }]}>
                {matchPlayResult.statusText}
              </Text>
            </View>
          )}
          {selected.players.map((player) => {
            const total = totals(selected, player.id);
            const stats = roundScoreStats(selected, player.id);
            const throwStats = roundThrowStats(selected, player.id);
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
                {throwStats.holesWithStats > 0 && (
                  <View style={shared.wrapRow}>
                    {throwStats.fairwayPct !== null && (
                      <View style={[styles.statPill, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={[styles.statPillText, { color: colors.text }]}>
                          FWY {throwStats.fairwayPct}% ({throwStats.fairwayHits}/{throwStats.fairwayAttempts})
                        </Text>
                      </View>
                    )}
                    {throwStats.c1Pct !== null && (
                      <View style={[styles.statPill, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={[styles.statPillText, { color: colors.text }]}>
                          C1 {throwStats.c1Pct}% ({throwStats.c1Makes}/{throwStats.c1Attempts})
                        </Text>
                      </View>
                    )}
                    {throwStats.c2Pct !== null && (
                      <View style={[styles.statPill, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={[styles.statPillText, { color: colors.text }]}>
                          C2 {throwStats.c2Pct}% ({throwStats.c2Makes}/{throwStats.c2Attempts})
                        </Text>
                      </View>
                    )}
                    {throwStats.obTotal > 0 && (
                      <View style={[styles.statPill, { backgroundColor: colors.dangerSoft }]}>
                        <Text style={[styles.statPillText, { color: colors.danger }]}>
                          OB {throwStats.obTotal}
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
                  const tone =
                    typeof score === 'number'
                      ? scoreTone(colors, score, hole.par)
                      : { bg: colors.surfaceAlt, text: colors.text, border: colors.border };
                  const statTags = formatHolePlayerStatsTags(hole.stats?.[player.id]);
                  return (
                    <View
                      key={player.id}
                      style={[
                        styles.holeScorePill,
                        { backgroundColor: tone.bg, borderColor: tone.border },
                      ]}
                    >
                      <Text style={[styles.holeScoreText, { color: tone.text }]}>
                        {player.name}: {label}
                        {statTags.length > 0 ? ` · ${statTags.join(' ')}` : ''}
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
      <View style={shared.rowBetween}>
        <Text style={shared.title}>Round history</Text>
        {filteredRounds.length > 0 && (
          <Action
            label="Export CSV"
            accessibilityLabel="Export round history CSV"
            variant="ghost"
            compact
            onPress={() => {
              void Share.share({
                message: formatRoundsCsv(filteredRounds),
                title: 'HyzerCaddy Round History (CSV)',
              }).catch(() => undefined);
            }}
          />
        )}
      </View>

      {rounds.length === 0 ? (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No finished rounds yet</Text>
          <Text style={shared.body}>
            Finish an active round from its scorecard to archive it here offline.
          </Text>
        </View>
      ) : (
        <>
          {/* Search & Filters */}
          <View style={shared.card}>
            <TextInput
              accessibilityLabel="Search round history"
              placeholder="Search course, layout, or player…"
              placeholderTextColor={colors.muted}
              value={searchQuery}
              returnKeyType="search"
              style={shared.input}
              onChangeText={setSearchQuery}
            />

            <SegmentedControl<HistoryFormatFilter>
              options={[
                { value: 'all', label: `All (${rounds.length})` },
                { value: 'singles', label: 'Singles' },
                { value: 'doubles', label: 'Doubles' },
              ]}
              value={formatFilter}
              onChange={setFormatFilter}
            />

            {courseOptions.length >= 2 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.courseFilterStrip}
              >
                <Chip
                  label="All courses"
                  accessibilityLabel="Filter history all courses"
                  selected={activeCourseId === null}
                  onPress={() => setCourseFilterId(null)}
                />
                {courseOptions.map((c) => (
                  <Chip
                    key={c.id}
                    label={`${c.name} (${c.count})`}
                    accessibilityLabel={`Filter history course ${c.name}`}
                    selected={activeCourseId === c.id}
                    onPress={() => setCourseFilterId(activeCourseId === c.id ? null : c.id)}
                  />
                ))}
              </ScrollView>
            )}
          </View>

          {/* Filtered Progression & Trend Card */}
          {trend && (
            <View style={shared.card}>
              <View style={shared.rowBetween}>
                <Text style={shared.eyebrow}>
                  SCORE TREND · {activeCourseId ? courseOptions.find((c) => c.id === activeCourseId)?.name.toUpperCase() : 'FILTERED ROUNDS'}
                </Text>
                {trend.deltaFromAvg !== null && (
                  <Text
                    style={[
                      styles.deltaText,
                      {
                        color:
                          trend.deltaFromAvg <= 0 ? colors.birdieText : colors.bogeyText,
                      },
                    ]}
                  >
                    Latest {trend.deltaFromAvg <= 0 ? trend.deltaFromAvg.toFixed(1) : `+${trend.deltaFromAvg.toFixed(1)}`} vs avg
                  </Text>
                )}
              </View>

              <View style={styles.statGrid}>
                <View
                  style={[
                    styles.statTile,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.statVal, { color: colors.text }]}>{trend.roundsCount}</Text>
                  <Text style={shared.caption}>Rounds</Text>
                </View>
                <View
                  style={[
                    styles.statTile,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text
                    style={[
                      styles.statVal,
                      { color: relativeTone(colors, trend.averageRelative).text },
                    ]}
                  >
                    {formatAvgRelative(trend.averageRelative)}
                  </Text>
                  <Text style={shared.caption}>Avg +/-</Text>
                </View>
                <View
                  style={[
                    styles.statTile,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text
                    style={[
                      styles.statVal,
                      { color: relativeTone(colors, trend.bestRelative).text },
                    ]}
                  >
                    {formatRelativePar(trend.bestRelative)}
                  </Text>
                  <Text style={shared.caption}>Best ({trend.bestStrokes})</Text>
                </View>
              </View>

              <View style={styles.sparkRow}>
                {trend.recentPoints.map((pt) => {
                  const tone = relativeTone(colors, pt.relative);
                  return (
                    <Pressable
                      key={pt.roundId}
                      accessibilityRole="button"
                      accessibilityLabel={`Open round from ${formatShortDate(pt.dateIso)}`}
                      onPress={() => setSelectedId(pt.roundId)}
                      style={styles.sparkCol}
                    >
                      <View
                        style={[
                          styles.sparkPill,
                          { backgroundColor: tone.bg, borderColor: colors.border },
                        ]}
                      >
                        <Text style={[styles.sparkVal, { color: tone.text }]}>
                          {formatRelativePar(pt.relative)}
                        </Text>
                      </View>
                      <Text style={[styles.sparkDate, { color: colors.muted }]}>
                        {formatShortDate(pt.dateIso)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )}

          {filteredRounds.length === 0 ? (
            <View style={shared.card}>
              <Text style={shared.sectionTitle}>No matching rounds</Text>
              <Text style={shared.caption}>
                Try clearing your search or switching the course/format filter above.
              </Text>
              <Action
                label="Clear filters"
                variant="secondary"
                compact
                onPress={() => {
                  setSearchQuery('');
                  setFormatFilter('all');
                  setCourseFilterId(null);
                }}
              />
            </View>
          ) : (
            filteredRounds.map((round) => {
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
  holeScorePill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1 },
  holeScoreText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  courseFilterStrip: { gap: 8, paddingVertical: 2 },
  deltaText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statGrid: { flexDirection: 'row', gap: 8 },
  statTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 11,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  statVal: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  sparkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  sparkCol: { alignItems: 'center', gap: 3, minWidth: 38 },
  sparkPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
    minWidth: 36,
    alignItems: 'center',
  },
  sparkVal: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  sparkDate: { fontSize: 10, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sideGameSummary: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
});
