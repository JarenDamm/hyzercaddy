import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Course } from '../course';
import { encodeCourseTransfer } from '../courseTransfer';
import type { PredefinedLayout } from '../layout';
import { QrCodeView } from './QrCodeView';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  course: Course | null;
  layouts?: PredefinedLayout[];
  onClose: () => void;
};

export function CourseShareModal({ course, layouts = [], onClose }: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const [copiedNotice, setCopiedNotice] = useState('');
  const [excludedLayoutIds, setExcludedLayoutIds] = useState<string[]>([]);

  const includedLayouts = useMemo(
    () => layouts.filter((l) => !excludedLayoutIds.includes(l.id)),
    [layouts, excludedLayoutIds],
  );

  const encoded = useMemo(
    () => (course ? encodeCourseTransfer(course, includedLayouts) : null),
    [course, includedLayouts],
  );

  function toggleLayout(layoutId: string) {
    setExcludedLayoutIds((curr) =>
      curr.includes(layoutId) ? curr.filter((id) => id !== layoutId) : [...curr, layoutId],
    );
  }

  async function handleCopy() {
    if (!encoded) return;
    setCopiedNotice('');
    try {
      const nav = globalThis.navigator as { clipboard?: { writeText?: (text: string) => Promise<void> } } | undefined;
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(encoded.code);
        setCopiedNotice('Course code copied to clipboard.');
        return;
      }
    } catch {
      /* Fall back to native share sheet below. */
    }
    try {
      await Share.share({ message: encoded.code, title: `${course?.name || 'Course'} (HyzerCaddy)` });
    } catch {
      setCopiedNotice('Select and copy the code below.');
    }
  }

  return (
    <Modal visible={course !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.scrim, { backgroundColor: colors.scrim }]}>
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView contentContainerStyle={styles.modalScroll}>
            {course && encoded && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
                accessibilityViewIsModal
              >
                <Text style={shared.eyebrow}>OFFLINE COURSE TRANSFER</Text>
                <Text style={shared.sectionTitle}>{course.name || 'Untitled course'}</Text>
                <Text style={shared.caption}>
                  {course.holes.length} {course.holes.length === 1 ? 'hole' : 'holes'}
                  {encoded.layoutCount > 0
                    ? ` · ${encoded.layoutCount} ${encoded.layoutCount === 1 ? 'layout' : 'layouts'}`
                    : ''}{' '}
                  · {encoded.length} chars · Works 100% offline (includes tees, baskets, combo pars,
                  OB &amp; play procedures).
                </Text>

                {layouts.length > 0 && (
                  <View style={styles.layoutPicker}>
                    <Text style={shared.caption}>Include saved layouts:</Text>
                    <View style={shared.wrapRow}>
                      {layouts.map((layout) => {
                        const included = !excludedLayoutIds.includes(layout.id);
                        return (
                          <Chip
                            key={layout.id}
                            label={`${layout.name || 'Untitled layout'}${included ? ' ✓' : ''}`}
                            accessibilityLabel={`Include layout ${layout.name || 'Untitled layout'}`}
                            selected={included}
                            onPress={() => toggleLayout(layout.id)}
                          />
                        );
                      })}
                    </View>
                  </View>
                )}

                {encoded.fitsQr ? (
                  <View style={styles.qrWrap}>
                    <QrCodeView value={encoded.code} size={244} />
                    <Text style={[shared.caption, styles.centerText]}>
                      On the other phone, open Courses → Import → Scan QR.
                    </Text>
                  </View>
                ) : (
                  <View style={shared.noteBox}>
                    <Text style={shared.noteTitle}>COURSE TOO LARGE FOR SINGLE QR</Text>
                    <Text style={shared.noteText}>
                      This course’s detailed notes exceed single-QR scan density ({encoded.length}{' '}
                      chars). Tap “Share course code” below to send it via Quick Share, SMS, or
                      chat, then paste it under Courses → Import.
                    </Text>
                  </View>
                )}

                <View
                  style={[
                    styles.codeBox,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text
                    selectable
                    numberOfLines={3}
                    style={[styles.codeText, { color: colors.muted }]}
                  >
                    {encoded.code}
                  </Text>
                </View>

                {!!copiedNotice && (
                  <Text style={[styles.copiedText, { color: colors.primary }]}>{copiedNotice}</Text>
                )}

                <Action
                  label="Share course code"
                  onPress={() => {
                    void Share.share({
                      message: encoded.code,
                      title: `${course.name || 'Course'} (HyzerCaddy)`,
                    }).catch(() => undefined);
                  }}
                />
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action label="Copy code" variant="secondary" compact onPress={() => void handleCopy()} />
                  </View>
                  <View style={shared.flex}>
                    <Action label="Close" variant="ghost" compact onPress={onClose} />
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
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  qrWrap: { alignItems: 'center', gap: 8, paddingVertical: 4 },
  centerText: { textAlign: 'center' },
  codeBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  codeText: { fontSize: 11, fontFamily: 'monospace' },
  copiedText: { fontSize: 12, fontWeight: '700' },
  layoutPicker: { gap: 6 },
});
