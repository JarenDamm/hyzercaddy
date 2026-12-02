import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SharedCourseSummary } from '../cloud';
import {
  comboKey,
  countRemovedConfiguredHoles,
  courseReadiness,
  isHoleReady,
  pruneInvalidParOverrides,
  resizeCourseHoles,
  type Course,
  type CourseHole,
} from '../course';
import type { AuthSession } from '../secureSession';
import { Action, Chip, colors, sharedStyles } from './theme';

type Props = {
  initialCourse: Course;
  isNew: boolean;
  newId: () => string;
  busy: boolean;
  locked: boolean;
  cloudConfigured: boolean;
  session: AuthSession | null;
  onSaveCourse: (course: Course, done: boolean) => void;
  onCheckDuplicates?: (course: Course) => Promise<SharedCourseSummary[]>;
  onPublishCourse?: (course: Course) => Promise<Course>;
  onDeleteCourse?: (courseId: string) => void;
  onBack: () => void;
};

export function CourseEditorScreen({
  initialCourse,
  isNew,
  newId,
  busy,
  locked,
  cloudConfigured,
  session,
  onSaveCourse,
  onCheckDuplicates,
  onPublishCourse,
  onDeleteCourse,
  onBack,
}: Props) {
  const [course, setCourse] = useState<Course>(initialCourse);
  const [selectedHoleIdx, setSelectedHoleIdx] = useState(0);
  const [holeCountText, setHoleCountText] = useState(String(initialCourse.intendedHoleCount));
  const [pendingResize, setPendingResize] = useState<{ count: number; removedConfigured: number } | null>(null);
  const [countError, setCountError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [duplicates, setDuplicates] = useState<SharedCourseSummary[] | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishNotice, setPublishNotice] = useState('');

  const isForeignSharedCourse =
    course.origin === 'shared' &&
    Boolean(course.creatorId) &&
    (!session || course.creatorId !== session.user.id);

  const readiness = courseReadiness(course);
  const activeIdx = Math.min(selectedHoleIdx, Math.max(0, course.holes.length - 1));
  const hole = course.holes[activeIdx];

  function updateCourse(updater: (current: Course) => Course) {
    setCourse((current) => ({
      ...updater(current),
      updatedAt: new Date().toISOString(),
    }));
  }

  function updateHole(updater: (h: CourseHole) => CourseHole) {
    updateCourse((current) => ({
      ...current,
      holes: current.holes.map((h, idx) => (idx === activeIdx ? pruneInvalidParOverrides(updater(h)) : h)),
    }));
  }

  function requestHoleCount(nextCount: number) {
    if (!Number.isSafeInteger(nextCount) || nextCount < 1 || nextCount > 99) {
      setCountError('Enter a whole number between 1 and 99.');
      return;
    }
    setCountError('');
    if (nextCount === course.intendedHoleCount) return;
    const removedConfigured = countRemovedConfiguredHoles(course, nextCount);
    if (removedConfigured > 0) {
      setPendingResize({ count: nextCount, removedConfigured });
      return;
    }
    applyResize(nextCount);
  }

  function applyResize(nextCount: number) {
    setPendingResize(null);
    setHoleCountText(String(nextCount));
    setCourse((current) => resizeCourseHoles(current, nextCount, newId));
    setSelectedHoleIdx((idx) => Math.min(idx, nextCount - 1));
  }

  function applyQuickPreset(teeLabels: string[], basketLabels: string[]) {
    updateHole((h) => ({
      ...h,
      tees: teeLabels.map((label) => ({ id: newId(), label })),
      baskets: basketLabels.map((label) => ({ id: newId(), label })),
      parOverrides: {},
    }));
  }

  function copyPreviousHole() {
    if (activeIdx <= 0) return;
    const prev = course.holes[activeIdx - 1];
    if (!prev) return;
    updateHole((h) => ({
      ...h,
      defaultPar: prev.defaultPar,
      movableBaskets: prev.movableBaskets,
      tees: prev.tees.map((t) => ({ id: newId(), label: t.label })),
      baskets: prev.baskets.map((b) => ({ id: newId(), label: b.label })),
      parOverrides: {},
    }));
  }

  return (
    <>
      <View style={sharedStyles.hero}>
        <Text style={sharedStyles.heroTag}>{isNew ? 'NEW LOCAL COURSE' : 'EDIT LOCAL COURSE'}</Text>
        <Text style={sharedStyles.heroTitle}>{course.name.trim() || 'Untitled course'}</Text>
        <Text style={sharedStyles.heroBody}>
          {readiness.readyCount} of {readiness.intendedCount} holes ready
          {readiness.isComplete ? ' · Ready to play' : ' · Configure remaining holes to play'}
        </Text>
      </View>

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Course details</Text>
        <TextInput
          accessibilityLabel="Course name"
          placeholder="Course name (required)"
          placeholderTextColor={colors.muted}
          value={course.name}
          editable={!locked}
          style={sharedStyles.input}
          onChangeText={(name) => updateCourse((c) => ({ ...c, name }))}
        />
        <View style={sharedStyles.row}>
          <TextInput
            accessibilityLabel="City"
            placeholder="City"
            placeholderTextColor={colors.muted}
            value={course.city}
            editable={!locked}
            style={sharedStyles.input}
            onChangeText={(city) => updateCourse((c) => ({ ...c, city }))}
          />
          <TextInput
            accessibilityLabel="State or region"
            placeholder="State / Region"
            placeholderTextColor={colors.muted}
            value={course.region}
            editable={!locked}
            style={sharedStyles.input}
            onChangeText={(region) => updateCourse((c) => ({ ...c, region }))}
          />
        </View>
        <TextInput
          accessibilityLabel="Course location note"
          placeholder="Optional location note (e.g. North Park East)"
          placeholderTextColor={colors.muted}
          value={course.locationNote}
          editable={!locked}
          style={sharedStyles.input}
          onChangeText={(locationNote) => updateCourse((c) => ({ ...c, locationNote }))}
        />
      </View>

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Hole count</Text>
        <Text style={sharedStyles.caption}>
          Variable lengths supported (6, 9, 12, 18, 24, etc.). Changing count preserves existing holes.
        </Text>
        <View style={sharedStyles.wrapRow}>
          {[6, 9, 12, 18].map((preset) => (
            <Chip
              key={preset}
              label={`${preset} holes`}
              selected={course.intendedHoleCount === preset}
              disabled={locked}
              onPress={() => requestHoleCount(preset)}
            />
          ))}
        </View>
        <View style={sharedStyles.row}>
          <TextInput
            accessibilityLabel="Custom hole count"
            keyboardType="number-pad"
            placeholder="Custom count"
            placeholderTextColor={colors.muted}
            value={holeCountText}
            editable={!locked}
            style={sharedStyles.input}
            onChangeText={(text) => {
              setHoleCountText(text);
              setCountError('');
            }}
          />
          <Action
            label="Set count"
            variant="secondary"
            disabled={locked}
            onPress={() => requestHoleCount(Number(holeCountText.trim()))}
          />
        </View>
        {!!countError && (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {countError}
          </Text>
        )}
        {pendingResize && (
          <View style={sharedStyles.errorBox}>
            <Text style={sharedStyles.error}>
              Reducing to {pendingResize.count} holes will remove {pendingResize.removedConfigured} configured{' '}
              {pendingResize.removedConfigured === 1 ? 'hole' : 'holes'}. Continue?
            </Text>
            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label="Confirm resize"
                  variant="danger"
                  disabled={locked}
                  onPress={() => applyResize(pendingResize.count)}
                />
              </View>
              <View style={sharedStyles.flex}>
                <Action
                  label="Keep holes"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => {
                    setPendingResize(null);
                    setHoleCountText(String(course.intendedHoleCount));
                  }}
                />
              </View>
            </View>
          </View>
        )}
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.rowBetween}>
          <Text style={sharedStyles.sectionTitle}>Select hole to configure</Text>
          <Text style={sharedStyles.caption}>
            {readiness.readyCount}/{readiness.intendedCount} ready
          </Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.holeStrip}>
          {course.holes.map((item, idx) => {
            const ready = isHoleReady(item);
            const active = idx === activeIdx;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Configure hole ${item.number}, ${ready ? 'ready' : 'incomplete'}`}
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedHoleIdx(idx)}
                style={[
                  styles.holeTab,
                  ready && styles.holeTabReady,
                  active && styles.holeTabActive,
                ]}
              >
                <Text style={[styles.holeTabText, active && styles.holeTabTextActive]}>{item.number}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {hole && (
        <View style={sharedStyles.card}>
          <View style={sharedStyles.rowBetween}>
            <Text style={sharedStyles.sectionTitle}>Hole {hole.number}</Text>
            <Text style={sharedStyles.caption}>{isHoleReady(hole) ? 'Ready' : 'Needs tee & basket'}</Text>
          </View>

          <View style={sharedStyles.wrapRow}>
            <Chip
              label="Preset: Short/Long"
              disabled={locked}
              onPress={() => applyQuickPreset(['Short', 'Long'], ['Short', 'Long'])}
            />
            <Chip
              label="Preset: Single"
              disabled={locked}
              onPress={() => applyQuickPreset(['Main'], ['Main'])}
            />
            {activeIdx > 0 && (
              <Chip
                label={`Copy Hole ${activeIdx}`}
                disabled={locked}
                onPress={copyPreviousHole}
              />
            )}
          </View>

          <TextInput
            accessibilityLabel={`Hole ${hole.number} label`}
            placeholder="Optional hole name (e.g. Pine tunnel)"
            placeholderTextColor={colors.muted}
            value={hole.label}
            editable={!locked}
            style={sharedStyles.input}
            onChangeText={(label) => updateHole((h) => ({ ...h, label }))}
          />

          <View style={sharedStyles.rowBetween}>
            <Text style={styles.subLabel}>Default par</Text>
            <View style={sharedStyles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Decrease default par"
                disabled={locked || hole.defaultPar <= 1}
                onPress={() => updateHole((h) => ({ ...h, defaultPar: Math.max(1, h.defaultPar - 1) }))}
                style={[styles.stepBtn, (locked || hole.defaultPar <= 1) && sharedStyles.dim]}
              >
                <Text style={styles.stepBtnText}>−</Text>
              </Pressable>
              <Text style={styles.parValue}>{hole.defaultPar}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Increase default par"
                disabled={locked || hole.defaultPar >= 12}
                onPress={() => updateHole((h) => ({ ...h, defaultPar: Math.min(12, h.defaultPar + 1) }))}
                style={[styles.stepBtn, (locked || hole.defaultPar >= 12) && sharedStyles.dim]}
              >
                <Text style={styles.stepBtnText}>+</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.subLabel}>Tees ({hole.tees.length})</Text>
          {hole.tees.map((tee, tIdx) => (
            <View key={tee.id} style={sharedStyles.row}>
              <TextInput
                accessibilityLabel={`Hole ${hole.number} tee ${tIdx + 1}`}
                placeholder={`Tee ${tIdx + 1} (e.g. Short, Blue)`}
                placeholderTextColor={colors.muted}
                value={tee.label}
                editable={!locked}
                style={sharedStyles.input}
                onChangeText={(label) =>
                  updateHole((h) => ({
                    ...h,
                    tees: h.tees.map((item) => (item.id === tee.id ? { ...item, label } : item)),
                  }))
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove tee ${tIdx + 1}`}
                disabled={locked}
                onPress={() =>
                  updateHole((h) => ({
                    ...h,
                    tees: h.tees.filter((item) => item.id !== tee.id),
                  }))
                }
                style={styles.removeBtn}
              >
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            </View>
          ))}
          <Action
            label="Add tee"
            variant="secondary"
            disabled={locked}
            onPress={() =>
              updateHole((h) => ({
                ...h,
                tees: [...h.tees, { id: newId(), label: '' }],
              }))
            }
          />

          <Text style={styles.subLabel}>Basket positions ({hole.baskets.length})</Text>
          {hole.baskets.map((basket, bIdx) => (
            <View key={basket.id} style={sharedStyles.row}>
              <TextInput
                accessibilityLabel={`Hole ${hole.number} basket ${bIdx + 1}`}
                placeholder={`Basket ${bIdx + 1} (e.g. Short, Long)`}
                placeholderTextColor={colors.muted}
                value={basket.label}
                editable={!locked}
                style={sharedStyles.input}
                onChangeText={(label) =>
                  updateHole((h) => ({
                    ...h,
                    baskets: h.baskets.map((item) => (item.id === basket.id ? { ...item, label } : item)),
                  }))
                }
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove basket ${bIdx + 1}`}
                disabled={locked}
                onPress={() =>
                  updateHole((h) => ({
                    ...h,
                    baskets: h.baskets.filter((item) => item.id !== basket.id),
                  }))
                }
                style={styles.removeBtn}
              >
                <Text style={styles.removeText}>×</Text>
              </Pressable>
            </View>
          ))}
          <Action
            label="Add basket position"
            variant="secondary"
            disabled={locked}
            onPress={() =>
              updateHole((h) => ({
                ...h,
                baskets: [...h.baskets, { id: newId(), label: '' }],
              }))
            }
          />

          <View style={sharedStyles.rowBetween}>
            <View style={sharedStyles.flex}>
              <Text style={styles.subLabel}>Basket installation</Text>
              <Text style={sharedStyles.caption}>
                Mark movable if baskets rotate between sleeves so rounds ask which positions are installed.
              </Text>
            </View>
            <Chip
              label={hole.movableBaskets ? 'Movable' : 'Permanent'}
              selected={hole.movableBaskets}
              disabled={locked}
              onPress={() => updateHole((h) => ({ ...h, movableBaskets: !h.movableBaskets }))}
            />
          </View>

          {hole.tees.length > 0 && hole.baskets.length > 0 && hole.tees.length * hole.baskets.length > 1 && (
            <View style={styles.overrideBlock}>
              <Text style={styles.subLabel}>Combination par overrides (optional)</Text>
              <Text style={sharedStyles.caption}>
                Defaults to Par {hole.defaultPar} unless overridden for a specific tee &amp; basket pairing.
              </Text>
              {hole.tees.map((tee) =>
                hole.baskets.map((basket) => {
                  const key = comboKey(tee.id, basket.id);
                  const currentPar = hole.parOverrides[key] ?? hole.defaultPar;
                  const isOverridden = hole.parOverrides[key] !== undefined;
                  return (
                    <View key={key} style={sharedStyles.rowBetween}>
                      <Text style={sharedStyles.caption}>
                        {(tee.label.trim() || 'Tee')} → {(basket.label.trim() || 'Basket')}
                        {isOverridden ? ' (custom)' : ''}
                      </Text>
                      <View style={sharedStyles.row}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Decrease par for ${tee.label} to ${basket.label}`}
                          disabled={locked || currentPar <= 1}
                          onPress={() =>
                            updateHole((h) => {
                              const next = Math.max(1, currentPar - 1);
                              const nextOverrides = { ...h.parOverrides };
                              if (next === h.defaultPar) delete nextOverrides[key];
                              else nextOverrides[key] = next;
                              return { ...h, parOverrides: nextOverrides };
                            })
                          }
                          style={styles.miniStepBtn}
                        >
                          <Text style={styles.stepBtnText}>−</Text>
                        </Pressable>
                        <Text style={styles.miniPar}>{currentPar}</Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Increase par for ${tee.label} to ${basket.label}`}
                          disabled={locked || currentPar >= 12}
                          onPress={() =>
                            updateHole((h) => {
                              const next = Math.min(12, currentPar + 1);
                              const nextOverrides = { ...h.parOverrides };
                              if (next === h.defaultPar) delete nextOverrides[key];
                              else nextOverrides[key] = next;
                              return { ...h, parOverrides: nextOverrides };
                            })
                          }
                          style={styles.miniStepBtn}
                        >
                          <Text style={styles.stepBtnText}>+</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                }),
              )}
            </View>
          )}

          <Text style={styles.subLabel}>Hole notes (optional)</Text>
          <TextInput
            accessibilityLabel={`Hole ${hole.number} notes`}
            placeholder="Mandos, OB boundaries, walking paths…"
            placeholderTextColor={colors.muted}
            value={hole.notes}
            editable={!locked}
            multiline
            style={[sharedStyles.input, styles.notesInput]}
            onChangeText={(notes) => updateHole((h) => ({ ...h, notes }))}
          />

          <View style={sharedStyles.row}>
            <View style={sharedStyles.flex}>
              <Action
                label="Prev hole"
                variant="secondary"
                disabled={activeIdx === 0}
                onPress={() => setSelectedHoleIdx((i) => Math.max(0, i - 1))}
              />
            </View>
            <View style={sharedStyles.flex}>
              <Action
                label="Next hole"
                variant="secondary"
                disabled={activeIdx >= course.holes.length - 1}
                onPress={() => setSelectedHoleIdx((i) => Math.min(course.holes.length - 1, i + 1))}
              />
            </View>
          </View>
        </View>
      )}

      <View style={sharedStyles.card}>
        {!readiness.isComplete && (
          <Text style={sharedStyles.caption}>
            {readiness.missingName ? 'Add a course name. ' : ''}
            {readiness.incompleteHoleNumbers.length > 0
              ? `Incomplete holes: ${readiness.incompleteHoleNumbers.join(', ')}. You can still save as a local draft.`
              : ''}
          </Text>
        )}
        <Action
          label={busy ? 'Saving…' : readiness.isComplete ? 'Save course' : 'Save local draft'}
          disabled={locked}
          onPress={() => onSaveCourse(course, true)}
        />
        <Action
          label="Save & keep editing"
          variant="secondary"
          disabled={locked}
          onPress={() => onSaveCourse(course, false)}
        />
        {cloudConfigured && onPublishCourse && (
          <View style={styles.overrideBlock}>
            <Text style={styles.subLabel}>Share with everyone (online)</Text>
            {isForeignSharedCourse ? (
              <Text style={sharedStyles.caption}>
                Only the original creator can publish edits to this shared course. Use Shared Courses to send a correction report instead.
              </Text>
            ) : !session ? (
              <Text style={sharedStyles.caption}>
                Sign in under Shared Courses to publish. Local drafts stay saved offline on this device.
              </Text>
            ) : (
              <>
                {onCheckDuplicates && (
                  <Action
                    label={publishBusy ? 'Checking…' : 'Check similar shared courses'}
                    variant="secondary"
                    disabled={locked || publishBusy || !course.name.trim()}
                    onPress={async () => {
                      setPublishBusy(true);
                      setPublishError('');
                      try {
                        const matches = await onCheckDuplicates(course);
                        setDuplicates(matches.filter((m) => m.id !== course.id));
                      } catch (error) {
                        setPublishError((error as Error).message);
                      } finally {
                        setPublishBusy(false);
                      }
                    }}
                  />
                )}
                {duplicates !== null && (
                  <Text style={sharedStyles.caption}>
                    {duplicates.length === 0
                      ? 'No similar shared courses found.'
                      : `Advisory match: ${duplicates.map((m) => `${m.name}${m.city ? ` (${m.city})` : ''}`).join(', ')}. You may still publish a distinct course.`}
                  </Text>
                )}
                <Action
                  label={
                    publishBusy
                      ? 'Publishing…'
                      : course.origin === 'shared'
                        ? 'Publish course update'
                        : 'Publish shared course'
                  }
                  variant="amber"
                  disabled={locked || publishBusy || !readiness.isComplete}
                  onPress={async () => {
                    setPublishBusy(true);
                    setPublishError('');
                    setPublishNotice('');
                    try {
                      const published = await onPublishCourse(course);
                      setCourse(published);
                      setPublishNotice(`Published Rev ${published.revision} to shared courses.`);
                    } catch (error) {
                      setPublishError(
                        `${(error as Error).message} Your local draft is preserved — retry when ready.`,
                      );
                    } finally {
                      setPublishBusy(false);
                    }
                  }}
                />
              </>
            )}
            {!!publishNotice && <Text style={sharedStyles.caption}>{publishNotice}</Text>}
            {!!publishError && (
              <Text accessibilityRole="alert" style={sharedStyles.error}>
                {publishError}
              </Text>
            )}
          </View>
        )}
        <Action label="Back to home" variant="secondary" disabled={locked} onPress={onBack} />
        {!isNew && onDeleteCourse && !confirmDelete && (
          <Action
            label="Delete course"
            variant="danger"
            disabled={locked}
            onPress={() => setConfirmDelete(true)}
          />
        )}
        {confirmDelete && onDeleteCourse && (
          <View style={sharedStyles.errorBox}>
            <Text style={sharedStyles.error}>
              Delete “{course.name || 'Untitled course'}”? Saved rounds will keep their own course snapshots.
            </Text>
            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label="Confirm delete"
                  variant="danger"
                  disabled={locked}
                  onPress={() => onDeleteCourse(course.id)}
                />
              </View>
              <View style={sharedStyles.flex}>
                <Action
                  label="Cancel"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => setConfirmDelete(false)}
                />
              </View>
            </View>
          </View>
        )}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  holeStrip: { gap: 8, paddingVertical: 4 },
  holeTab: {
    minWidth: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeTabReady: {
    backgroundColor: colors.sage,
    borderColor: colors.leaf,
  },
  holeTabActive: {
    backgroundColor: colors.forest,
    borderColor: colors.forest,
  },
  holeTabText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  holeTabTextActive: { color: colors.white },
  subLabel: { fontSize: 14, fontWeight: '700', color: colors.ink, marginTop: 4 },
  stepBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.sage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { fontSize: 20, fontWeight: '800', color: colors.forest },
  parValue: { fontSize: 20, fontWeight: '800', color: colors.forest, minWidth: 28, textAlign: 'center' },
  miniPar: { fontSize: 16, fontWeight: '800', color: colors.forest, minWidth: 24, textAlign: 'center' },
  removeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 26, color: colors.muted },
  overrideBlock: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.cream,
  },
  notesInput: { minHeight: 76, textAlignVertical: 'top' },
});
