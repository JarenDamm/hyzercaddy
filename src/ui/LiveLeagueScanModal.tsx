import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { decodeLiveLeagueQr, type DecodedLiveLeagueQr } from '../liveLeague';
import { Action, makeSharedStyles, SegmentedControl, useKeyboardHeight, useTheme } from './theme';

type ScanTab = 'scan' | 'paste';

type Props = {
  visible: boolean;
  locked: boolean;
  onDetected: (decoded: DecodedLiveLeagueQr) => void;
  onClose: () => void;
};

export function LiveLeagueScanModal({ visible, locked, onDetected, onClose }: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const keyboardHeight = useKeyboardHeight();
  const [permission, requestPermission] = useCameraPermissions();

  const [tab, setTab] = useState<ScanTab>(Platform.OS === 'web' ? 'paste' : 'scan');
  const [pasteInput, setPasteInput] = useState('');
  const [error, setError] = useState('');
  const [handled, setHandled] = useState(false);

  function resetAndClose() {
    setPasteInput('');
    setError('');
    setHandled(false);
    onClose();
  }

  function processRaw(raw: string) {
    const decoded = decodeLiveLeagueQr(raw);
    if (!decoded) {
      setError('Not a valid HyzerCaddy Live League QR code (expected HCL1:EVENT or HCL1:EVENT:CARD).');
      return;
    }
    setHandled(true);
    resetAndClose();
    onDetected(decoded);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={resetAndClose}>
      <KeyboardAvoidingView
        style={[styles.scrim, { backgroundColor: colors.scrim }]}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
            contentContainerStyle={[
              styles.modalScroll,
              keyboardHeight > 0 && { paddingBottom: keyboardHeight + 48 },
            ]}
          >
            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityViewIsModal
            >
              <Text style={shared.eyebrow}>LIVE LEAGUE QR SCANNER</Text>
              <Text style={shared.sectionTitle}>Scan event or card QR</Text>

              {Platform.OS !== 'web' && (
                <SegmentedControl<ScanTab>
                  options={[
                    { value: 'scan', label: 'Scan QR' },
                    { value: 'paste', label: 'Paste QR code' },
                  ]}
                  value={tab}
                  disabled={locked}
                  onChange={(next) => {
                    setTab(next);
                    setError('');
                  }}
                />
              )}

              {tab === 'scan' && Platform.OS !== 'web' ? (
                <View style={styles.scannerSection}>
                  {permission?.granted ? (
                    <View style={[styles.cameraFrame, { borderColor: colors.primary }]}>
                      <CameraView
                        style={styles.camera}
                        facing="back"
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={({ data }) => {
                          if (data && !handled) {
                            processRaw(data);
                          }
                        }}
                      />
                    </View>
                  ) : (
                    <View
                      style={[
                        styles.permissionBox,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <Text style={shared.body}>
                        Allow camera access to scan a Live League Event or Card QR code from the
                        Director’s phone.
                      </Text>
                      <Action
                        label="Allow camera"
                        compact
                        disabled={locked}
                        onPress={() => void requestPermission()}
                      />
                    </View>
                  )}
                  <Text style={shared.caption}>
                    Scanning an Event QR opens live standings; scanning a Card QR claims and
                    launches your card scorecard automatically.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={shared.caption}>
                    Paste a Live League QR string (starts with HCL1:).
                  </Text>
                  <TextInput
                    accessibilityLabel="Live league QR code"
                    placeholder="HCL1:HZ7K2M:K9P4"
                    placeholderTextColor={colors.muted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="done"
                    value={pasteInput}
                    editable={!locked}
                    style={shared.input}
                    onChangeText={(text) => {
                      setPasteInput(text);
                      setError('');
                    }}
                    onSubmitEditing={() => {
                      if (pasteInput.trim()) processRaw(pasteInput);
                    }}
                  />
                  <Action
                    label="Join from QR code"
                    disabled={locked || !pasteInput.trim()}
                    onPress={() => processRaw(pasteInput)}
                  />
                </>
              )}

              {!!error && (
                <Text accessibilityRole="alert" style={shared.error}>
                  {error}
                </Text>
              )}

              <Action
                label="Cancel"
                variant="ghost"
                compact
                disabled={locked}
                onPress={resetAndClose}
              />
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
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
  scannerSection: { gap: 10 },
  cameraFrame: {
    height: 240,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  camera: { flex: 1 },
  permissionBox: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
});
