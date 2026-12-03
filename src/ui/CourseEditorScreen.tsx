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

type WizardStep = 'info' | 'holes' | 'review';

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
  onStepChange?: () => void;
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
  onStepChange,
  onBack,
}: Props) {
  const [step, setStep] = useState<WizardStep>('info');
  const [course, setCourse] = useState<Course>(initialCourse);
  const [selectedHoleIdx, setSelectedHoleIdx] = useState(0);
  const [holeCountText, setHoleCountText] = useState(String(initialCourse.intendedHoleCount));
  const [pendingResize, setPendingResize] = useState<{ count: number; removedConfigured: number } | null>(null);
  const [countError, setCountError] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');
  const [showOverrides, setShowOverrides] = useState(false);
  const [showNotesInput, setShowNotesInput] = useState(false);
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

  function goToStep(next: WizardStep) {
    setStep(next);
    setShowOverrides(false);
    setShowNotesInput(false);
    onStepChange?.();
  }

  function selectHole(index: number) {
    setSelectedHoleIdx(index);
    setShowOverrides(false);
    setShowNotesInput(false);
    onStepChange?.();
  }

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

  function applyBulkPresetToBlankHoles(label: string, teeLabels: string[], basketLabels: string[]) {
    let filled = 0;
    updateCourse((current) => ({
      ...current,
      holes: current.holes.map((h) => {
        if (isHoleReady(h)) return h;
        filled++;
        return {
          ...h,
          tees: teeLabels.map((t) => ({ id: newId(), label: t })),
          baskets: basketLabels.map((b) => ({ id: newId(), label: b })),
          parOverrides: {},
        };
      }),
    }));
    setBulkNotice(
      filled > 0
        ? `Applied "${label}" to ${filled} unconfigured ${filled === 1 ? 'hole' : 'holes'}. You can customize any hole on Step 2.`
        : 'All holes are already configured.',
    );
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

  const overrideCount = hole ? Object.keys(hole.parOverrides).length : 0;
  const hasMultipleCombos =
    hole ? hole.tees.length > 0 && hole.baskets.length > 0 && hole.tees.length * hole.baskets.length > 1 : false;

  return (
    <>
      {/* Top Wizard Stepper */}
      <View style={styles.stepperBar}>
        <Chip
          label="1. Info"
          selected={step === 'info'}
          disabled={locked}
          onPress={() => goToStep('info')}
        />
        <Chip
          label={`2. Holes (${readiness.readyCount}/${readiness.intendedCount})`}
          selected={step === 'holes'}
          disabled={locked}
          onPress={() => goToStep('holes')}
        />
        <Chip
          label="3. Review"
          selected={step === 'review'}
          disabled={locked}
          onPress={() => goToStep('review')}
        />
      </View>

      {/* STEP 1: COURSE INFO & HOLE COUNT */}
      {step === 'info' && (
        <>
          <View style={sharedStyles.hero}>
            <Text style={sharedStyles.heroTag}>
              STEP 1 OF 3 · {isNew ? 'NEW COURSE' : 'EDIT COURSE'}
            </Text>
            <Text style={sharedStyles.heroTitle}>{course.name.trim() || 'Untitled course'}</Text>
            <Text style={sharedStyles.heroBody}>
              Name the course, choose how many holes it has, and optionally pre-fill standard tees &amp; baskets.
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
              placeholder="Optional note (e.g. North Park East)"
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
              Supports any length (6, 9, 12, 18, 24, etc.). Existing holes are preserved when resizing.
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
                  Reducing to {pendingResize.count} holes will remove {pendingResize.removedConfigured}{' '}
                  configured {pendingResize.removedConfigured === 1 ? 'hole' : 'holes'}. Continue?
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
            <Text style={sharedStyles.sectionTitle}>Quick-fill blank holes (optional)</Text>
            <Text style={sharedStyles.caption}>
              Pre-fill all unconfigured holes with common tee &amp; basket labels, then tweak individual holes on Step 2.
            </Text>
            <View style={sharedStyles.wrapRow}>
              <Chip
                label="All holes: Short / Long"
                disabled={locked}
                onPress={() =>
                  applyBulkPresetToBlankHoles('Short / Long', ['Short', 'Long'], ['Short', 'Long'])
                }
              />
              <Chip
                label="All holes: Red / White / Blue"
                disabled={locked}
                onPress={() =>
                  applyBulkPresetToBlankHoles('Red / White / Blue', ['Red', 'White', 'Blue'], ['Short', 'Long'])
                }
              />
              <Chip
                label="All holes: Single Main"
                disabled={locked}
                onPress={() => applyBulkPresetToBlankHoles('Single Main', ['Main'], ['Main'])}
              />
            </View>
            {!!bulkNotice && <Text style={styles.bulkNotice}>{bulkNotice}</Text>}
          </View>

          <Action
            label="Next: Configure holes"
            disabled={locked}
            onPress={() => goToStep('holes')}
          />
          <View style={sharedStyles.row}>
            <View style={sharedStyles.flex}>
              <Action
                label={busy ? 'Saving…' : 'Save local draft'}
                variant="secondary"
                disabled={locked}
                onPress={() => onSaveCourse(course, false)}
              />
            </View>
            <View style={sharedStyles.flex}>
              <Action label="Back to home" variant="secondary" disabled={locked} onPress={onBack} />
            </View>
          </View>
        </>
      )}

      {/* STEP 2: FOCUSED PER-HOLE CONFIGURATION */}
      {step === 'holes' && hole && (
        <>
          <View style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <View style={sharedStyles.flex}>
                <Text style={sharedStyles.eyebrow}>
                  STEP 2 OF 3 · {course.name.trim().toUpperCase() || 'UNTITLED COURSE'}
                </Text>
                <Text style={styles.holeBannerTitle}>
                  Hole {hole.number} of {course.intendedHoleCount}
                </Text>
              </View>
              <Text style={isHoleReady(hole) ? styles.readyPill : styles.draftPill}>
                {isHoleReady(hole) ? 'READY' : 'INCOMPLETE'}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.holeStrip}
            >
              {course.holes.map((item, idx) => {
                const ready = isHoleReady(item);
                const active = idx === activeIdx;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Configure hole ${item.number}, ${ready ? 'ready' : 'incomplete'}`}
                    accessibilityState={{ selected: active }}
                    onPress={() => selectHole(idx)}
                    style={[
                      styles.holeTab,
                      ready && styles.holeTabReady,
                      active && styles.holeTabActive,
                    ]}
                  >
                    <Text style={[styles.holeTabText, active && styles.holeTabTextActive]}>
                      {item.number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={sharedStyles.card}>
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
                <Chip label={`Copy Hole ${activeIdx}`} disabled={locked} onPress={copyPreviousHole} />
              )}
            </View>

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

            <TextInput
              accessibilityLabel={`Hole ${hole.number} label`}
              placeholder="Optional hole name (e.g. Pine tunnel)"
              placeholderTextColor={colors.muted}
              value={hole.label}
              editable={!locked}
              style={sharedStyles.input}
              onChangeText={(label) => updateHole((h) => ({ ...h, label }))}
            />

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
                  Mark movable if baskets rotate between sleeves.
                </Text>
              </View>
              <Chip
                label={hole.movableBaskets ? 'Movable' : 'Permanent'}
                selected={hole.movableBaskets}
                disabled={locked}
                onPress={() => updateHole((h) => ({ ...h, movableBaskets: !h.movableBaskets }))}
              />
            </View>

            {/* Optional collapsible sections keep the hole screen uncluttered */}
            <View style={sharedStyles.wrapRow}>
              {hasMultipleCombos && (
                <Chip
                  label={
                    showOverrides
                      ? 'Hide par overrides'
                      : `Par overrides${overrideCount > 0 ? ` (${overrideCount})` : ''}`
                  }
                  selected={showOverrides || overrideCount > 0}
                  disabled={locked}
                  onPress={() => setShowOverrides((v) => !v)}
                />
              )}
              <Chip
                label={
                  showNotesInput || hole.notes.trim().length > 0
                    ? 'Hide hole notes'
                    : '+ Add hole notes'
                }
                selected={showNotesInput || hole.notes.trim().length > 0}
                disabled={locked}
                onPress={() => setShowNotesInput((v) => !v)}
              />
            </View>

            {showOverrides && hasMultipleCombos && (
              <View style={styles.overrideBlock}>
                <Text style={styles.subLabel}>Combination par overrides</Text>
                <Text style={sharedStyles.caption}>
                  Defaults to Par {hole.defaultPar} unless customized.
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

            {(showNotesInput || hole.notes.trim().length > 0) && (
              <>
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
              </>
            )}
          </View>

          {/* Clean Wizard Hole Footer */}
          <View style={sharedStyles.row}>
            <View style={sharedStyles.flex}>
              <Action
                label={activeIdx === 0 ? 'Back to info' : 'Prev hole'}
                variant="secondary"
                disabled={locked}
                onPress={() => {
                  if (activeIdx === 0) goToStep('info');
                  else selectHole(activeIdx - 1);
                }}
              />
            </View>
            <View style={sharedStyles.flex}>
              <Action
                label={activeIdx >= course.holes.length - 1 ? 'Review & save' : 'Next hole'}
                disabled={locked}
                onPress={() => {
                  if (activeIdx >= course.holes.length - 1) goToStep('review');
                  else selectHole(activeIdx + 1);
                }}
              />
            </View>
          </View>
        </>
      )}

      {/* STEP 3: REVIEW, SAVE & PUBLISH */}
      {step === 'review' && (
        <>
          <View style={sharedStyles.hero}>
            <Text style={sharedStyles.heroTag}>STEP 3 OF 3 · REVIEW &amp; SAVE</Text>
            <Text style={sharedStyles.heroTitle}>{course.name.trim() || 'Untitled course'}</Text>
            <Text style={sharedStyles.heroBody}>
              {readiness.readyCount} of {readiness.intendedCount} holes ready
              {readiness.isComplete ? ' · Ready to play offline' : ' · Tap any incomplete hole below to finish it'}
            </Text>
          </View>

          <View style={sharedStyles.card}>
            <Text style={sharedStyles.sectionTitle}>Hole checklist</Text>
            {course.holes.map((item, idx) => {
              const ready = isHoleReady(item);
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to hole ${item.number}, ${ready ? 'ready' : 'incomplete'}`}
                  onPress={() => {
                    setSelectedHoleIdx(idx);
                    goToStep('holes');
                  }}
                  style={({ pressed }) => [styles.reviewRow, pressed && sharedStyles.dim]}
                >
                  <View style={sharedStyles.flex}>
                    <Text style={styles.reviewTitle}>
                      Hole {item.number}
                      {item.label.trim() ? ` · ${item.label.trim()}` : ''}
                    </Text>
                    <Text style={sharedStyles.caption}>
                      {ready
                        ? `Par ${item.defaultPar} · ${item.tees.length} ${item.tees.length === 1 ? 'tee' : 'tees'} × ${item.baskets.length} ${item.baskets.length === 1 ? 'basket' : 'baskets'}${item.movableBaskets ? ' · Movable' : ''}`
                        : 'Needs at least 1 named tee and 1 named basket'}
                    </Text>
                  </View>
                  <Text style={ready ? styles.readyPill : styles.draftPill}>
                    {ready ? 'READY' : 'FIX'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={sharedStyles.card}>
            {!readiness.isComplete && (
              <Text style={sharedStyles.caption}>
                {readiness.missingName ? 'Add a course name in Step 1. ' : ''}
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
            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label="Back to holes"
                  variant="secondary"
                  disabled={locked}
                  onPress={() => goToStep('holes')}
                />
              </View>
              <View style={sharedStyles.flex}>
                <Action
                  label="Back to home"
                  variant="secondary"
                  disabled={locked}
                  onPress={onBack}
                />
              </View>
            </View>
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
                  Delete “{course.name || 'Untitled course'}”? Saved rounds keep their own course snapshots.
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
      )}
    </>
  );
}

const styles = StyleSheet.create({
  stepperBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  bulkNotice: { fontSize: 13, fontWeight: '600', color: colors.leaf },
  holeBannerTitle: { fontSize: 22, fontWeight: '800', color: colors.forest, marginTop: 2 },
  readyPill: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.forest,
    backgroundColor: colors.sage,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  draftPill: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.amberInk,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    overflow: 'hidden',
  },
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
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.cream,
  },
  reviewTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
});
