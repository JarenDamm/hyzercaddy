import React, { useMemo, useState } from 'react';
import { Platform, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  formatLiveEventShareText,
  type HostedLiveLeague,
  type LiveCardParticipantScore,
  type LiveLeagueCardSnapshot,
  type LiveLeagueStatus,
} from '../liveLeague';
import { LiveLeagueQrModal, type LiveLeagueQrTarget } from './LiveLeagueQrModal';
import { Action, makeSharedStyles, useTheme } from './theme';

type Props = {
  hosted: HostedLiveLeague;
  syncing: boolean;
  locked: boolean;
  error: string | null;
  onRefresh: (eventCode: string) => Promise<void>;
  onToggleStatus: (nextStatus: LiveLeagueStatus) => Promise<void>;
  onReissueCardCode: (cardId: string) => Promise<void>;
  onOverrideCardScores: (cardId: string, scores: LiveCardParticipantScore[]) => Promise<void>;
};

export function DirectorLiveControlsBox({
  hosted,
  syncing,
  locked,
  error,
  onRefresh,
  onToggleStatus,
  onReissueCardCode,
  onOverrideCardScores,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [qrTarget, setQrTarget] = useState<LiveLeagueQrTarget | null>(null);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  const [draftStrokes, setDraftStrokes] = useState<Record<string, string>>({});
  const [draftRelPar, setDraftRelPar] = useState<Record<string, string>>({});
  const [draftThru, setDraftThru] = useState<Record<string, string>>({});
  const [localNotice, setLocalNotice] = useState('');
  const [localError, setLocalError] = useState('');

  const { snapshot, cardCodes } = hosted;
  const isFinalized = snapshot.status === 'finalized';
  const totalCourseHoles = snapshot.courseSnapshot.holes.length;

  function openCardEditor(card: LiveLeagueCardSnapshot) {
    if (editingCardId === card.id) {
      setEditingCardId(null);
      return;
    }
    const strokesMap: Record<string, string> = {};
    const relMap: Record<string, string> = {};
    const thruMap: Record<string, string> = {};
    const scoreByName = new Map(
      card.scores.map((s) => [s.participantName.trim().toLowerCase(), s]),
    );
    for (const p of card.participants) {
      const existing = scoreByName.get(p.name.trim().toLowerCase());
      strokesMap[p.name] = existing && existing.strokes > 0 ? String(existing.strokes) : '';
      relMap[p.name] = existing ? String(existing.relativePar) : '0';
      thruMap[p.name] = existing
        ? String(existing.holesCompleted || totalCourseHoles)
        : String(totalCourseHoles);
    }
    setDraftStrokes(strokesMap);
    setDraftRelPar(relMap);
    setDraftThru(thruMap);
    setLocalError('');
    setLocalNotice('');
    setEditingCardId(card.id);
  }

  async function saveCardOverride(card: LiveLeagueCardSnapshot) {
    setLocalError('');
    setLocalNotice('');
    const nextScores: LiveCardParticipantScore[] = [];
    for (const p of card.participants) {
      const rawStrokes = (draftStrokes[p.name] ?? '').trim();
      if (!rawStrokes) {
        nextScores.push({
          participantName: p.name,
          ...(p.memberId ? { memberId: p.memberId } : {}),
          ...(p.startingTag !== undefined ? { startingTag: p.startingTag } : {}),
          strokes: 0,
          relativePar: 0,
          holesCompleted: 0,
          totalHoles: totalCourseHoles,
          finished: false,
        });
        continue;
      }
      const strokes = Number(rawStrokes);
      const rel = Number((draftRelPar[p.name] ?? '0').trim() || '0');
      const thru = Number((draftThru[p.name] ?? String(totalCourseHoles)).trim() || '0');
      if (!Number.isSafeInteger(strokes) || strokes < 1) {
        setLocalError(`Enter a valid positive whole stroke total for ${p.name}.`);
        return;
      }
      if (!Number.isSafeInteger(rel)) {
        setLocalError(`Enter a whole number (+/- par) for ${p.name}.`);
        return;
      }
      const holesCompleted = Number.isSafeInteger(thru) && thru >= 1 ? Math.min(thru, totalCourseHoles) : totalCourseHoles;
      nextScores.push({
        participantName: p.name,
        ...(p.memberId ? { memberId: p.memberId } : {}),
        ...(p.startingTag !== undefined ? { startingTag: p.startingTag } : {}),
        strokes,
        relativePar: rel,
        holesCompleted,
        totalHoles: totalCourseHoles,
        finished: holesCompleted >= totalCourseHoles,
      });
    }

    try {
      await onOverrideCardScores(card.id, nextScores);
      setEditingCardId(null);
      setLocalNotice(`Saved director score correction for Hole ${card.startingHoleNumber}.`);
    } catch (err) {
      setLocalError((err as Error).message);
    }
  }

  async function handleReissue(card: LiveLeagueCardSnapshot) {
    setLocalError('');
    setLocalNotice('');
    try {
      await onReissueCardCode(card.id);
      setLocalNotice(
        `Reissued scorekeeper code for Hole ${card.startingHoleNumber}. Prior code revoked.`,
      );
    } catch (err) {
      setLocalError((err as Error).message);
    }
  }

  async function handleToggleFinalize() {
    setLocalError('');
    setLocalNotice('');
    try {
      const next: LiveLeagueStatus = isFinalized ? 'live' : 'finalized';
      await onToggleStatus(next);
      setLocalNotice(
        next === 'finalized'
          ? 'Event finalized — standings are official and card scorekeeper edits are locked.'
          : 'Event reopened — card scorekeepers can submit updates again.',
      );
    } catch (err) {
      setLocalError((err as Error).message);
    }
  }

  return (
    <View style={[styles.box, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <View style={shared.rowBetween}>
        <View style={shared.flex}>
          <Text style={shared.eyebrow}>LIVE MULTI-CARD SYNC</Text>
          <Text style={[styles.title, { color: colors.text }]}>
            Code: {snapshot.eventCode}
          </Text>
        </View>
        <View
          style={[
            styles.statusPill,
            {
              backgroundColor: isFinalized ? colors.accentSoft : colors.birdieBg,
              borderColor: isFinalized ? colors.accent : colors.birdieBorder,
            },
          ]}
        >
          <Text
            style={[
              styles.statusPillText,
              { color: isFinalized ? colors.accentSoftText : colors.birdieText },
            ]}
          >
            {isFinalized ? 'FINALIZED' : 'LIVE'}
          </Text>
        </View>
      </View>

      <View style={shared.row}>
        <View style={shared.flex}>
          <Action
            label="Event QR"
            accessibilityLabel="Show live event QR code"
            variant="secondary"
            compact
            disabled={locked}
            onPress={() =>
              setQrTarget({
                title: snapshot.title,
                eventCode: snapshot.eventCode,
              })
            }
          />
        </View>
        <View style={shared.flex}>
          <Action
            label="Share codes"
            accessibilityLabel={`Share live ${snapshot.format} codes`}
            variant="secondary"
            compact
            disabled={locked}
            onPress={() => {
              void Share.share({
                message: formatLiveEventShareText(snapshot, cardCodes),
              }).catch(() => undefined);
            }}
          />
        </View>
        <View style={shared.flex}>
          <Action
            label={syncing ? 'Syncing…' : 'Refresh'}
            accessibilityLabel={`Refresh live ${snapshot.format} scores`}
            variant="secondary"
            compact
            disabled={locked || syncing}
            onPress={() => void onRefresh(snapshot.eventCode)}
          />
        </View>
      </View>

      {/* Per-card QR, Reissue Code, and Score Override */}
      {snapshot.cards.map((card) => {
        const code = cardCodes[card.id] ?? '—';
        const participantsLabel = card.participants.map((p) => p.name).join(', ');
        const isEditing = editingCardId === card.id;
        return (
          <View
            key={card.id}
            style={[
              styles.cardRow,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  Hole {card.startingHoleNumber} · Code {code}
                </Text>
                <Text style={shared.caption} numberOfLines={2}>
                  {participantsLabel}
                </Text>
              </View>
            </View>
            <View style={shared.wrapRow}>
              <Action
                label="Card QR"
                accessibilityLabel={`Show Hole ${card.startingHoleNumber} card QR`}
                variant="secondary"
                compact
                disabled={locked || code === '—'}
                onPress={() =>
                  setQrTarget({
                    title: snapshot.title,
                    eventCode: snapshot.eventCode,
                    cardCode: code,
                    holeNumber: card.startingHoleNumber,
                    participantsLabel,
                  })
                }
              />
              <Action
                label="Reissue code"
                accessibilityLabel={`Reissue Hole ${card.startingHoleNumber} scorekeeper code`}
                variant="ghost"
                compact
                disabled={locked || syncing}
                onPress={() => void handleReissue(card)}
              />
              <Action
                label={isEditing ? 'Close edit' : 'Edit scores'}
                accessibilityLabel={`Edit Hole ${card.startingHoleNumber} live scores`}
                variant="ghost"
                compact
                disabled={locked || syncing}
                onPress={() => openCardEditor(card)}
              />
            </View>

            {isEditing && (
              <View style={styles.overrideBox}>
                <Text style={shared.caption}>
                  Director correction (bumps card version so stale offline submits won’t overwrite):
                </Text>
                {card.participants.map((p) => (
                  <View key={p.name} style={styles.overrideRow}>
                    <Text style={[styles.overrideName, { color: colors.text }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <TextInput
                      accessibilityLabel={`Director override strokes for ${p.name}`}
                      placeholder="Tot"
                      placeholderTextColor={colors.muted}
                      keyboardType="number-pad"
                      returnKeyType="done"
                      value={draftStrokes[p.name] ?? ''}
                      editable={!locked && !syncing}
                      style={[shared.input, styles.numInput]}
                      onChangeText={(v) => setDraftStrokes((curr) => ({ ...curr, [p.name]: v }))}
                    />
                    <TextInput
                      accessibilityLabel={`Director override relative par for ${p.name}`}
                      placeholder="+/-"
                      placeholderTextColor={colors.muted}
                      keyboardType={
                        Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'
                      }
                      returnKeyType="done"
                      value={draftRelPar[p.name] ?? ''}
                      editable={!locked && !syncing}
                      style={[shared.input, styles.numInput]}
                      onChangeText={(v) => setDraftRelPar((curr) => ({ ...curr, [p.name]: v }))}
                    />
                    <TextInput
                      accessibilityLabel={`Director override holes completed for ${p.name}`}
                      placeholder="Thru"
                      placeholderTextColor={colors.muted}
                      keyboardType="number-pad"
                      returnKeyType="done"
                      value={draftThru[p.name] ?? ''}
                      editable={!locked && !syncing}
                      style={[shared.input, styles.numInput]}
                      onChangeText={(v) => setDraftThru((curr) => ({ ...curr, [p.name]: v }))}
                    />
                  </View>
                ))}
                <Action
                  label={syncing ? 'Saving…' : 'Save score correction'}
                  accessibilityLabel={`Save director score correction for Hole ${card.startingHoleNumber}`}
                  compact
                  disabled={locked || syncing}
                  onPress={() => void saveCardOverride(card)}
                />
              </View>
            )}
          </View>
        );
      })}

      <Action
        label={isFinalized ? 'Reopen live event' : 'Finalize event (lock scores)'}
        accessibilityLabel={isFinalized ? 'Reopen live league event' : 'Finalize live league event'}
        variant={isFinalized ? 'secondary' : 'amber'}
        compact
        disabled={locked || syncing}
        onPress={() => void handleToggleFinalize()}
      />

      {!!localNotice && (
        <Text style={[styles.noticeText, { color: colors.primary }]}>{localNotice}</Text>
      )}
      {!!(localError || error) && (
        <Text accessibilityRole="alert" style={shared.error}>
          {localError || error}
        </Text>
      )}

      <LiveLeagueQrModal target={qrTarget} onClose={() => setQrTarget(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  title: { fontSize: 16, fontWeight: '900' },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  statusPillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  cardRow: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  overrideBox: { gap: 8, paddingTop: 4 },
  overrideRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  overrideName: { flex: 1, fontSize: 13, fontWeight: '700' },
  numInput: { width: 58, minHeight: 38, paddingHorizontal: 6, textAlign: 'center', flex: 0 },
  noticeText: { fontSize: 12, fontWeight: '700' },
});
