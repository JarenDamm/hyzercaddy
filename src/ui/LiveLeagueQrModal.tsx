import React, { useMemo } from 'react';
import { Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { encodeLiveLeagueQr } from '../liveLeague';
import { QrCodeView } from './QrCodeView';
import { Action, makeSharedStyles, useTheme } from './theme';

export type LiveLeagueQrTarget = {
  title: string;
  eventCode: string;
  cardCode?: string;
  holeNumber?: number;
  participantsLabel?: string;
};

type Props = {
  target: LiveLeagueQrTarget | null;
  onClose: () => void;
};

export function LiveLeagueQrModal({ target, onClose }: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const qrValue = target ? encodeLiveLeagueQr(target.eventCode, target.cardCode) : '';
  const isCardQr = Boolean(target?.cardCode);

  return (
    <Modal visible={target !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            {target && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                accessibilityViewIsModal
              >
                <Text style={shared.eyebrow}>
                  {isCardQr
                    ? `SCOREKEEPER CARD QR · HOLE ${target.holeNumber ?? ''}`
                    : 'PUBLIC LIVE STANDINGS QR'}
                </Text>
                <Text style={shared.sectionTitle}>{target.title}</Text>
                {!!target.participantsLabel && (
                  <Text style={shared.caption}>{target.participantsLabel}</Text>
                )}

                <View style={styles.qrWrap}>
                  <QrCodeView value={qrValue} size={228} />
                  <Text style={[styles.bigCode, { color: colors.text }]}>
                    {target.eventCode}
                    {target.cardCode ? `  ·  CARD ${target.cardCode}` : ''}
                  </Text>
                  <Text style={[shared.caption, styles.centerText]}>
                    {isCardQr
                      ? 'Designated scorekeeper: open League → Scan QR to claim and launch this card immediately.'
                      : 'Any player or spectator: open League → Scan QR to follow live league scores (read-only).'}
                  </Text>
                </View>

                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Share code"
                      variant="secondary"
                      compact
                      onPress={() => {
                        const msg = isCardQr
                          ? `${target.title} — Hole ${target.holeNumber ?? ''} Scorekeeper\nEvent Code: ${target.eventCode}\nCard Code: ${target.cardCode}\nQR Code: ${qrValue}`
                          : `${target.title} — Live Standings\nEvent Code: ${target.eventCode}\nQR Code: ${qrValue}`;
                        void Share.share({ message: msg }).catch(() => undefined);
                      }}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action label="Done" compact onPress={onClose} />
                  </View>
                </View>
              </View>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1 },
  modalSafe: { flex: 1 },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 12,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
  },
  qrWrap: { alignItems: 'center', gap: 10, paddingVertical: 4 },
  bigCode: {
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: 1.4,
    fontVariant: ['tabular-nums'],
  },
  centerText: { textAlign: 'center' },
});
