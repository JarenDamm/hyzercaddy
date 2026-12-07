import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  computeLiveStandings,
  formatLiveSyncStatus,
  type LiveCardParticipantScore,
  type LiveLeagueEventSnapshot,
} from '../liveLeague';
import { formatRelativePar } from '../round';
import { Action, makeSharedStyles, relativeTone, useTheme } from './theme';

type Props = {
  snapshot: LiveLeagueEventSnapshot;
  myCardId?: string | null;
  localOverlay?: { cardId: string; scores: LiveCardParticipantScore[]; unsynced: boolean } | null;
  pendingSyncCount: number;
  lastSyncError: string | null;
  syncing: boolean;
  onRefresh: () => void;
  onSyncNow?: () => void;
};

export function LiveLeagueStandingsPanel({
  snapshot,
  myCardId = null,
  localOverlay = null,
  pendingSyncCount,
  lastSyncError,
  syncing,
  onRefresh,
  onSyncNow,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const rows = useMemo(
    () =>
      computeLiveStandings(snapshot, {
        myCardId,
        localOverlay,
      }),
    [snapshot, myCardId, localOverlay],
  );

  const syncStatus = formatLiveSyncStatus(snapshot.fetchedAt, pendingSyncCount, lastSyncError);
  const allFinished = rows.length > 0 && rows.every((r) => r.finished);

  const ctpLatestByHole = useMemo(() => {
    const map = new Map<number, { playerName: string; count: number }>();
    for (const report of snapshot.ctpReports) {
      const prev = map.get(report.holeIndex);
      map.set(report.holeIndex, {
        playerName: report.playerName,
        count: (prev?.count ?? 0) + 1,
      });
    }
    return map;
  }, [snapshot.ctpReports]);

  const statusToneBg =
    syncStatus.tone === 'live'
      ? colors.birdieBg
      : syncStatus.tone === 'offline'
        ? colors.bogeyBg
        : colors.surfaceAlt;
  const statusToneBorder =
    syncStatus.tone === 'live'
      ? colors.birdieBorder
      : syncStatus.tone === 'offline'
        ? colors.bogeyBorder
        : colors.border;
  const statusToneText =
    syncStatus.tone === 'live'
      ? colors.birdieText
      : syncStatus.tone === 'offline'
        ? colors.bogeyText
        : colors.muted;

  return (
    <View style={styles.container}>
      {/* Event Header & Sync Status Banner */}
      <View style={shared.card}>
        <View style={styles.headerRow}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>
              {snapshot.format === 'doubles' ? 'LIVE DOUBLES' : 'LIVE BAG TAGS'} ·{' '}
              {snapshot.status === 'finalized' || allFinished ? 'FINAL' : 'PROVISIONAL'}
            </Text>
            <Text style={shared.sectionTitle}>{snapshot.title}</Text>
            <Text style={shared.caption}>
              {snapshot.courseName} · Code {snapshot.eventCode} · {snapshot.cards.length}{' '}
              {snapshot.cards.length === 1 ? 'card' : 'cards'}
            </Text>
          </View>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: statusToneBg, borderColor: statusToneBorder },
            ]}
          >
            <Text style={[styles.statusPillText, { color: statusToneText }]}>
              {syncStatus.badge}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.syncNoteBox,
            { backgroundColor: statusToneBg, borderColor: statusToneBorder },
          ]}
        >
          <Text style={[styles.syncNoteText, { color: statusToneText }]}>{syncStatus.detail}</Text>
          {lastSyncError ? (
            <Text style={[styles.syncErrorText, { color: statusToneText }]}>{lastSyncError}</Text>
          ) : null}
        </View>

        <View style={shared.row}>
          <View style={shared.flex}>
            <Action
              label={syncing ? 'Refreshing…' : 'Refresh scores'}
              variant="secondary"
              compact
              disabled={syncing}
              onPress={onRefresh}
            />
          </View>
          {pendingSyncCount > 0 && onSyncNow && (
            <View style={shared.flex}>
              <Action
                label={syncing ? 'Syncing…' : `Sync now (${pendingSyncCount})`}
                compact
                disabled={syncing}
                onPress={onSyncNow}
              />
            </View>
          )}
        </View>
      </View>

      {/* Standings Table */}
      <View style={shared.card}>
        <View style={styles.tableHeader}>
          <Text style={[styles.colPos, { color: colors.muted }]}>POS</Text>
          <Text style={[styles.colName, { color: colors.muted }]}>
            {snapshot.format === 'doubles' ? 'TEAM' : 'PLAYER'}
          </Text>
          <Text style={[styles.colThru, { color: colors.muted }]}>THRU</Text>
          <Text style={[styles.colPar, { color: colors.muted }]}>PAR</Text>
          <Text style={[styles.colTot, { color: colors.muted }]}>TOT</Text>
        </View>

        {rows.length === 0 ? (
          <Text style={shared.caption}>No cards are active in this event yet.</Text>
        ) : (
          rows.map((row) => {
            const relColor =
              row.holesCompleted > 0 ? relativeTone(colors, row.relativePar).text : colors.muted;
            return (
              <View
                key={row.key}
                style={[
                  styles.standingRow,
                  {
                    borderColor: row.isMyCard ? colors.primary : colors.border,
                    backgroundColor: row.isMyCard ? colors.secondaryBg : colors.surfaceAlt,
                  },
                ]}
              >
                <Text style={[styles.rankText, { color: colors.text }]}>{row.rankLabel}</Text>
                <View style={shared.flex}>
                  <View style={styles.nameLine}>
                    <Text numberOfLines={1} style={[styles.playerName, { color: colors.text }]}>
                      {typeof row.startingTag === 'number' ? `#${row.startingTag} ` : ''}
                      {row.participantName}
                    </Text>
                    {row.isMyCard && (
                      <View style={[styles.myCardBadge, { backgroundColor: colors.primary }]}>
                        <Text style={[styles.myCardBadgeText, { color: colors.primaryText }]}>
                          MY CARD
                        </Text>
                      </View>
                    )}
                    {row.localUnsynced && (
                      <View
                        style={[
                          styles.unsyncedBadge,
                          { backgroundColor: colors.bogeyBg, borderColor: colors.bogeyBorder },
                        ]}
                      >
                        <Text style={[styles.unsyncedBadgeText, { color: colors.bogeyText }]}>
                          UNSYNCED
                        </Text>
                      </View>
                    )}
                  </View>
                  <Text style={[styles.rowSub, { color: colors.muted }]}>
                    Start H{row.cardHoleNumber}
                  </Text>
                </View>

                <Text style={[styles.thruText, { color: colors.muted }]}>
                  {row.finished
                    ? 'F'
                    : row.holesCompleted > 0
                      ? `${row.holesCompleted}/${row.totalHoles}`
                      : '—'}
                </Text>
                <Text style={[styles.relText, { color: relColor }]}>
                  {row.holesCompleted > 0 ? formatRelativePar(row.relativePar) : '—'}
                </Text>
                <Text style={[styles.totText, { color: colors.text }]}>
                  {row.holesCompleted > 0 ? String(row.strokes) : '—'}
                </Text>
              </View>
            );
          })
        )}

        <Text style={shared.caption}>
          Standings are provisional while cards are on different holes. Final results, CTP winners,
          and bag tag swaps are confirmed by the director.
        </Text>
      </View>

      {/* Live CTP Summary across all cards */}
      {snapshot.ctpHoleIndices.length > 0 && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>CTP Prize Holes</Text>
          {snapshot.ctpHoleIndices.map((holeIdx) => {
            const holeNum = snapshot.courseSnapshot.holes[holeIdx]?.number ?? holeIdx + 1;
            const latest = ctpLatestByHole.get(holeIdx);
            const confirmed = snapshot.confirmedCtpWinners[String(holeIdx)];
            return (
              <View
                key={holeIdx}
                style={[
                  styles.ctpRow,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <View style={shared.flex}>
                  <Text style={[styles.ctpHole, { color: colors.text }]}>⚑ Hole {holeNum}</Text>
                  <Text style={[styles.rowSub, { color: colors.muted }]}>
                    {confirmed
                      ? `Confirmed winner: ${confirmed}`
                      : latest
                        ? `Latest flag: ${latest.playerName} (${latest.count} ${latest.count === 1 ? 'claim' : 'claims'})`
                        : 'No flag claims reported yet'}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  syncNoteBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 2,
  },
  syncNoteText: {
    fontSize: 12,
    fontWeight: '700',
  },
  syncErrorText: {
    fontSize: 11,
    fontWeight: '600',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 2,
    gap: 6,
  },
  colPos: {
    width: 30,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  colName: {
    flex: 1,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  colThru: {
    width: 44,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  colPar: {
    width: 38,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  colTot: {
    width: 34,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  standingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 6,
  },
  rankText: {
    width: 28,
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  playerName: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 1,
  },
  myCardBadge: {
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  myCardBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  unsyncedBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  unsyncedBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  rowSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  thruText: {
    width: 44,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  relText: {
    width: 38,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  totText: {
    width: 34,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  ctpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  ctpHole: {
    fontSize: 14,
    fontWeight: '800',
  },
});
