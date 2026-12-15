import React, { useMemo } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatRelativePar, totals, type Round } from '../round';
import { Action, makeSharedStyles, relativeTone, scoreTone, useTheme } from './theme';

type Props = {
  visible: boolean;
  round: Round;
  locked: boolean;
  onSelectHole: (holeIndex: number) => void;
  onShare: () => void;
  onClose: () => void;
};

export function ScorecardGridModal({
  visible,
  round,
  locked,
  onSelectHole,
  onShare,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const totalPar = round.holes.reduce((sum, hole) => sum + hole.par, 0);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.centerWrap}>
            <View
              style={[
                styles.sheet,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              accessibilityViewIsModal
            >
              <View style={shared.rowBetween}>
                <View style={shared.flex}>
                  <Text style={shared.eyebrow}>FULL SCORECARD</Text>
                  <Text style={shared.sectionTitle}>{round.course.name}</Text>
                </View>
                <Action label="Share scorecard" variant="secondary" compact onPress={onShare} />
              </View>

              <Text style={shared.caption}>
                Tap any hole number to jump directly to that hole.
                {round.startingHole > 0
                  ? ` Started on Hole ${round.holes[round.startingHole]?.number ?? round.startingHole + 1}.`
                  : ''}
              </Text>

              <ScrollView
                style={styles.verticalScroll}
                nestedScrollEnabled
                showsVerticalScrollIndicator={false}
              >
                <ScrollView
                  horizontal
                  nestedScrollEnabled
                  showsHorizontalScrollIndicator
                  contentContainerStyle={styles.tableScrollContent}
                >
                  <View style={styles.table}>
                  {/* Hole Header Row */}
                  <View style={[styles.row, { borderBottomColor: colors.border }]}>
                    <View style={styles.nameCell}>
                      <Text style={[styles.headerText, { color: colors.muted }]}>HOLE</Text>
                    </View>
                    {round.holes.map((hole, idx) => {
                      const active = idx === round.currentHole;
                      return (
                        <Pressable
                          key={hole.id}
                          accessibilityRole="button"
                          accessibilityLabel={`Jump to hole ${hole.number}`}
                          disabled={locked}
                          onPress={() => onSelectHole(idx)}
                          style={[
                            styles.holeHeaderCell,
                            {
                              backgroundColor: active ? colors.primary : colors.surfaceAlt,
                              borderColor: active ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.holeNum,
                              { color: active ? colors.primaryText : colors.text },
                            ]}
                          >
                            {hole.number}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <View style={styles.totalCell}>
                      <Text style={[styles.headerText, { color: colors.muted }]}>TOT</Text>
                    </View>
                  </View>

                  {/* Par Row */}
                  <View style={[styles.row, { borderBottomColor: colors.border }]}>
                    <View style={styles.nameCell}>
                      <Text style={[styles.headerText, { color: colors.muted }]}>PAR</Text>
                    </View>
                    {round.holes.map((hole) => (
                      <View key={hole.id} style={styles.parCell}>
                        <Text style={[styles.parText, { color: colors.muted }]}>{hole.par}</Text>
                      </View>
                    ))}
                    <View style={styles.totalCell}>
                      <Text style={[styles.parText, { color: colors.muted }]}>{totalPar}</Text>
                    </View>
                  </View>

                  {/* Player Rows */}
                  {round.players.map((player) => {
                    const total = totals(round, player.id);
                    const rel = formatRelativePar(total.relative);
                    const relColors = relativeTone(colors, total.relative);

                    return (
                      <View
                        key={player.id}
                        style={[styles.row, { borderBottomColor: colors.border }]}
                      >
                        <View style={styles.nameCell}>
                          <Text
                            numberOfLines={1}
                            style={[styles.playerName, { color: colors.text }]}
                          >
                            {player.name}
                          </Text>
                        </View>
                        {round.holes.map((hole, idx) => {
                          const score = hole.scores[player.id];
                          const tone =
                            typeof score === 'number'
                              ? scoreTone(colors, score, hole.par)
                              : {
                                  bg: colors.surfaceAlt,
                                  text: colors.muted,
                                  border: colors.border,
                                };
                          const active = idx === round.currentHole;
                          return (
                            <Pressable
                              key={hole.id}
                              disabled={locked}
                              onPress={() => onSelectHole(idx)}
                              style={[
                                styles.scoreCell,
                                {
                                  backgroundColor: tone.bg,
                                  borderColor: active ? colors.primary : tone.border,
                                  borderWidth: active ? 1.8 : 1,
                                },
                              ]}
                            >
                              <Text style={[styles.scoreText, { color: tone.text }]}>
                                {typeof score === 'number'
                                  ? score
                                  : score === 'skipped'
                                    ? 'S'
                                    : '—'}
                              </Text>
                            </Pressable>
                          );
                        })}
                        <View style={styles.totalCell}>
                          <View
                            style={[
                              styles.totalBadge,
                              {
                                backgroundColor: total.played ? relColors.bg : colors.surfaceAlt,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.totalText,
                                { color: total.played ? relColors.text : colors.muted },
                              ]}
                            >
                              {total.played ? `${total.strokes} (${rel})` : '—'}
                            </Text>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                  </View>
                </ScrollView>
              </ScrollView>

              {/* Color Legend */}
              <View style={styles.legendRow}>
                <View style={[styles.legendDot, { backgroundColor: colors.birdieBg, borderColor: colors.birdieBorder }]} />
                <Text style={shared.caption}>Under par</Text>
                <View style={[styles.legendDot, { backgroundColor: colors.parBg, borderColor: colors.parBorder }]} />
                <Text style={shared.caption}>Par</Text>
                <View style={[styles.legendDot, { backgroundColor: colors.bogeyBg, borderColor: colors.bogeyBorder }]} />
                <Text style={shared.caption}>Over par</Text>
              </View>

              <Action label="Close grid" variant="secondary" compact onPress={onClose} />
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1 },
  modalSafe: { flex: 1 },
  centerWrap: { flex: 1, justifyContent: 'center', padding: 16 },
  sheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 12,
    maxWidth: 660,
    maxHeight: '90%',
    width: '100%',
    alignSelf: 'center',
  },
  verticalScroll: { flexGrow: 0 },
  tableScrollContent: { flexGrow: 1 },
  table: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    borderBottomWidth: 1,
    gap: 6,
  },
  nameCell: { width: 92, paddingRight: 6 },
  headerText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  holeHeaderCell: {
    width: 36,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeNum: { fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  parCell: { width: 36, alignItems: 'center', justifyContent: 'center' },
  parText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  playerName: { fontSize: 14, fontWeight: '700' },
  scoreCell: {
    width: 36,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreText: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  totalCell: { minWidth: 74, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: 4 },
  totalBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  totalText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  legendDot: { width: 12, height: 12, borderRadius: 4, borderWidth: 1, marginLeft: 4 },
});
