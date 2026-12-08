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
import {
  countCourseRandomLayouts,
  courseReadiness,
  formatCombinationCount,
  type Course,
} from '../course';
import {
  decodeCourseTransferBundle,
  type DecodedCourseTransferBundle,
} from '../courseTransfer';
import type { PredefinedLayout } from '../layout';
import { Action, makeSharedStyles, SegmentedControl, useKeyboardHeight, useTheme } from './theme';

type ImportTab = 'scan' | 'paste';

type Props = {
  visible: boolean;
  locked: boolean;
  newId: () => string;
  onImportCourse: (course: Course, layouts: PredefinedLayout[]) => void;
  onClose: () => void;
};

export function CourseImportModal({
  visible,
  locked,
  newId,
  onImportCourse,
  onClose,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const keyboardHeight = useKeyboardHeight();
  const [permission, requestPermission] = useCameraPermissions();

  const [tab, setTab] = useState<ImportTab>(Platform.OS === 'web' ? 'paste' : 'scan');
  const [codeInput, setCodeInput] = useState('');
  const [previewBundle, setPreviewBundle] = useState<DecodedCourseTransferBundle | null>(null);
  const [error, setError] = useState('');

  function resetAndClose() {
    setCodeInput('');
    setPreviewBundle(null);
    setError('');
    onClose();
  }

  function handleDecode(raw: string) {
    try {
      setError('');
      const decoded = decodeCourseTransferBundle(raw, newId);
      setPreviewBundle(decoded);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const previewCourse = previewBundle?.course ?? null;
  const previewLayouts = previewBundle?.layouts ?? [];
  const readiness = previewCourse ? courseReadiness(previewCourse) : null;
  const randomLayouts =
    previewCourse && readiness?.isComplete
      ? countCourseRandomLayouts(previewCourse.holes)
      : 0n;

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
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
              accessibilityViewIsModal
            >
              <Text style={shared.eyebrow}>OFFLINE COURSE IMPORT</Text>
              <Text style={shared.sectionTitle}>Import course</Text>

              {previewCourse ? (
                <>
                  <View
                    style={[
                      styles.previewBox,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <Text style={shared.eyebrow}>READY TO SAVE LOCALLY</Text>
                    <Text style={[styles.previewTitle, { color: colors.text }]}>
                      {previewCourse.name || 'Untitled course'}
                    </Text>
                    <Text style={shared.caption}>
                      {previewCourse.intendedHoleCount}{' '}
                      {previewCourse.intendedHoleCount === 1 ? 'hole' : 'holes'} ·{' '}
                      {readiness?.readyCount}/{readiness?.intendedCount} ready
                      {randomLayouts > 0n
                        ? ` · ${formatCombinationCount(randomLayouts)} random layouts`
                        : ''}
                    </Text>
                    {(!!previewCourse.city || !!previewCourse.region) && (
                      <Text style={shared.caption}>
                        {[previewCourse.city, previewCourse.region].filter(Boolean).join(', ')}
                      </Text>
                    )}
                    {previewLayouts.length > 0 && (
                      <Text style={[styles.layoutListText, { color: colors.primary }]}>
                        Includes {previewLayouts.length}{' '}
                        {previewLayouts.length === 1 ? 'layout' : 'layouts'}:{' '}
                        {previewLayouts.map((l) => l.name).join(', ')}
                      </Text>
                    )}
                  </View>

                  <Action
                    label={
                      previewLayouts.length > 0
                        ? `Save course + ${previewLayouts.length} ${previewLayouts.length === 1 ? 'layout' : 'layouts'}`
                        : 'Save imported course'
                    }
                    accessibilityLabel="Save imported course"
                    disabled={locked}
                    onPress={() => {
                      const toSave = previewCourse;
                      const layoutsToSave = previewLayouts;
                      resetAndClose();
                      onImportCourse(toSave, layoutsToSave);
                    }}
                  />
                  <Action
                    label="Scan or paste another"
                    variant="secondary"
                    compact
                    disabled={locked}
                    onPress={() => {
                      setPreviewBundle(null);
                      setError('');
                    }}
                  />
                </>
              ) : (
                <>
                  {Platform.OS !== 'web' && (
                    <SegmentedControl<ImportTab>
                      options={[
                        { value: 'scan', label: 'Scan QR' },
                        { value: 'paste', label: 'Paste code' },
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
                              if (data && !previewCourse) {
                                handleDecode(data);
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
                            Allow camera access to scan a course QR code from another phone.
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
                        Point the camera at the QR code shown under Courses → Share / QR.
                      </Text>
                    </View>
                  ) : (
                    <>
                      <Text style={shared.caption}>
                        Paste a HyzerCaddy course code (starts with HC1:) shared via Quick Share,
                        text, or email.
                      </Text>
                      <TextInput
                        accessibilityLabel="Course share code"
                        placeholder="HC1:..."
                        placeholderTextColor={colors.muted}
                        value={codeInput}
                        editable={!locked}
                        multiline
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={[shared.input, styles.codeInput]}
                        onChangeText={(text) => {
                          setCodeInput(text);
                          setError('');
                        }}
                      />
                      <Action
                        label="Preview course"
                        disabled={locked || !codeInput.trim()}
                        onPress={() => handleDecode(codeInput)}
                      />
                    </>
                  )}
                </>
              )}

              {!!error && (
                <Text accessibilityRole="alert" style={shared.error}>
                  {error}
                </Text>
              )}

              <Action label="Cancel" variant="ghost" compact disabled={locked} onPress={resetAndClose} />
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
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  scannerSection: { gap: 10 },
  cameraFrame: {
    height: 250,
    borderRadius: 16,
    borderWidth: 2,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  camera: { flex: 1 },
  permissionBox: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  codeInput: { minHeight: 88, textAlignVertical: 'top', fontFamily: 'monospace', fontSize: 12 },
  previewBox: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  previewTitle: { fontSize: 19, fontWeight: '800' },
  layoutListText: { fontSize: 12, fontWeight: '700', marginTop: 2 },
});
