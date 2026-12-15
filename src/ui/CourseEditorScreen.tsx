import React, { useMemo, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { SharedCourseSummary } from '../cloud';
import {
  comboKey,
  countCourseRandomLayouts,
  countRemovedConfiguredHoles,
  courseReadiness,
  formatCombinationCount,
  formatElevationLabel,
  isCombinationPlayable,
  isHoleReady,
  playableCombinationsForHole,
  pruneInvalidParOverrides,
  resizeCourseHoles,
  type Course,
  type CourseHole,
  type DistanceUnit,
  type HoleElevation,
} from '../course';
import type { AuthSession } from '../secureSession';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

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
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [step, setStep] = useState<WizardStep>('info');
  const [course, setCourse] = useState<Course>(initialCourse);
  const [selectedHoleIdx, setSelectedHoleIdx] = useState(0);
  const [holeCountText, setHoleCountText] = useState(String(initialCourse.intendedHoleCount));
  const [pendingResize, setPendingResize] = useState<{ count: number; removedConfigured: number } | null>(null);
  const [countError, setCountError] = useState('');
  const [bulkNotice, setBulkNotice] = useState('');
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
  const randomLayoutCount = readiness.isComplete ? countCourseRandomLayouts(course.holes) : 0n;
  const activeIdx = Math.min(selectedHoleIdx, Math.max(0, course.holes.length - 1));
  const hole = course.holes[activeIdx];

  function goToStep(next: WizardStep) {
    Keyboard.dismiss();
    setStep(next);
    onStepChange?.();
  }

  function selectHole(index: number) {
    Keyboard.dismiss();
    setSelectedHoleIdx(index);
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
    Keyboard.dismiss();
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
    Keyboard.dismiss();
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
        ? `Applied "${label}" to ${filled} blank ${filled === 1 ? 'hole' : 'holes'}. Tweak individual holes on Step 2.`
        : 'All holes are already configured.',
    );
  }

  function applyQuickPreset(teeLabels: string[], basketLabels: string[]) {
    Keyboard.dismiss();
    updateHole((h) => ({
      ...h,
      tees: teeLabels.map((label) => ({ id: newId(), label })),
      baskets: basketLabels.map((label) => ({ id: newId(), label })),
      parOverrides: {},
    }));
  }

  function copyPreviousHole() {
    Keyboard.dismiss();
    if (activeIdx <= 0) return;
    const prev = course.holes[activeIdx - 1];
    if (!prev) return;
    updateHole((h) => {
      const teeIdMap = new Map<string, string>();
      const basketIdMap = new Map<string, string>();
      const nextTees = prev.tees.map((t) => {
        const id = newId();
        teeIdMap.set(t.id, id);
        return { id, label: t.label };
      });
      const nextBaskets = prev.baskets.map((b) => {
        const id = newId();
        basketIdMap.set(b.id, id);
        return { id, label: b.label };
      });
      const remappedOverrides: Record<string, number> = {};
      for (const [key, par] of Object.entries(prev.parOverrides)) {
        const [oldTee, oldBasket] = key.split(':');
        const newTee = oldTee ? teeIdMap.get(oldTee) : undefined;
        const newBasket = oldBasket ? basketIdMap.get(oldBasket) : undefined;
        if (newTee && newBasket) {
          remappedOverrides[comboKey(newTee, newBasket)] = par;
        }
      }
      const remappedDist: Record<string, number> = {};
      for (const [key, dist] of Object.entries(prev.distanceOverrides ?? {})) {
        const [oldTee, oldBasket] = key.split(':');
        const newTee = oldTee ? teeIdMap.get(oldTee) : undefined;
        const newBasket = oldBasket ? basketIdMap.get(oldBasket) : undefined;
        if (newTee && newBasket) remappedDist[comboKey(newTee, newBasket)] = dist;
      }
      const remappedElev: Record<string, HoleElevation> = {};
      for (const [key, elev] of Object.entries(prev.elevationOverrides ?? {})) {
        const [oldTee, oldBasket] = key.split(':');
        const newTee = oldTee ? teeIdMap.get(oldTee) : undefined;
        const newBasket = oldBasket ? basketIdMap.get(oldBasket) : undefined;
        if (newTee && newBasket) remappedElev[comboKey(newTee, newBasket)] = elev;
      }
      const remappedDisabled: string[] = [];
      for (const key of prev.disabledCombinations ?? []) {
        const [oldTee, oldBasket] = key.split(':');
        const newTee = oldTee ? teeIdMap.get(oldTee) : undefined;
        const newBasket = oldBasket ? basketIdMap.get(oldBasket) : undefined;
        if (newTee && newBasket) remappedDisabled.push(comboKey(newTee, newBasket));
      }
      return {
        ...h,
        defaultPar: prev.defaultPar,
        defaultDistance: prev.defaultDistance,
        defaultElevation: prev.defaultElevation,
        movableBaskets: prev.movableBaskets,
        tees: nextTees,
        baskets: nextBaskets,
        parOverrides: remappedOverrides,
        ...(Object.keys(remappedDist).length > 0 ? { distanceOverrides: remappedDist } : {}),
        ...(Object.keys(remappedElev).length > 0 ? { elevationOverrides: remappedElev } : {}),
        ...(remappedDisabled.length > 0 ? { disabledCombinations: remappedDisabled } : {}),
      };
    });
  }

  function holeParSummary(item: CourseHole): string {
    const pars = [item.defaultPar, ...Object.values(item.parOverrides)];
    const min = Math.min(...pars);
    const max = Math.max(...pars);
    return min === max ? `Par ${min}` : `Par ${min}–${max}`;
  }

  const overrideCount = hole ? Object.keys(hole.parOverrides).length : 0;
  const hasMultipleCombos = hole
    ? hole.tees.length > 0 && hole.baskets.length > 0 && hole.tees.length * hole.baskets.length > 1
    : false;

  const deleteCourseBlock =
    !isNew && onDeleteCourse ? (
      !confirmDelete ? (
        <Action
          label="Delete course"
          variant="danger"
          compact
          disabled={locked}
          onPress={() => setConfirmDelete(true)}
        />
      ) : (
        <View style={shared.errorBox}>
          <Text style={shared.error}>
            Delete “{course.name || 'Untitled course'}”? Saved rounds keep their own course snapshots.
          </Text>
          <View style={shared.row}>
            <View style={shared.flex}>
              <Action
                label="Confirm delete"
                variant="danger"
                compact
                disabled={locked}
                onPress={() => onDeleteCourse(course.id)}
              />
            </View>
            <View style={shared.flex}>
              <Action
                label="Cancel"
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => setConfirmDelete(false)}
              />
            </View>
          </View>
        </View>
      )
    ) : null;

  return (
    <>
      <SegmentedControl<WizardStep>
        options={[
          { value: 'info', label: '1. Info' },
          { value: 'holes', label: `2. Holes (${readiness.readyCount}/${readiness.intendedCount})` },
          { value: 'review', label: '3. Review' },
        ]}
        value={step}
        disabled={locked}
        onChange={goToStep}
      />

      {step === 'info' && (
        <>
          <View style={shared.hero}>
            <Text style={shared.heroTag}>
              STEP 1 OF 3 · {isNew ? 'NEW COURSE' : 'EDIT COURSE'}
            </Text>
            <Text style={shared.heroTitle}>{course.name.trim() || 'Untitled course'}</Text>
            <Text style={shared.heroBody}>
              Name the course, pick its hole count, and optionally pre-fill tees &amp; baskets.
            </Text>
          </View>

          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Course details</Text>
            <TextInput
              accessibilityLabel="Course name"
              placeholder="Course name (required)"
              placeholderTextColor={colors.muted}
              value={course.name}
              editable={!locked}
              returnKeyType="done"
              style={shared.input}
              onChangeText={(name) => updateCourse((c) => ({ ...c, name }))}
            />
            <View style={shared.row}>
              <TextInput
                accessibilityLabel="City"
                placeholder="City"
                placeholderTextColor={colors.muted}
                value={course.city}
                editable={!locked}
                returnKeyType="done"
                style={shared.input}
                onChangeText={(city) => updateCourse((c) => ({ ...c, city }))}
              />
              <TextInput
                accessibilityLabel="State or region"
                placeholder="State / Region"
                placeholderTextColor={colors.muted}
                value={course.region}
                editable={!locked}
                returnKeyType="done"
                style={shared.input}
                onChangeText={(region) => updateCourse((c) => ({ ...c, region }))}
              />
            </View>
            <TextInput
              accessibilityLabel="Course location note"
              placeholder="Optional note (e.g. North Park East)"
              placeholderTextColor={colors.muted}
              value={course.locationNote}
              editable={!locked}
              returnKeyType="done"
              style={shared.input}
              onChangeText={(locationNote) => updateCourse((c) => ({ ...c, locationNote }))}
            />
            <View style={shared.rowBetween}>
              <Text style={[styles.subLabel, { color: colors.text, marginTop: 0 }]}>
                Distance units
              </Text>
              <View style={styles.unitToggle}>
                <SegmentedControl<DistanceUnit>
                  options={[
                    { value: 'ft', label: 'Feet (ft)' },
                    { value: 'm', label: 'Meters (m)' },
                  ]}
                  value={course.distanceUnit ?? 'ft'}
                  disabled={locked}
                  onChange={(distanceUnit) => updateCourse((c) => ({ ...c, distanceUnit }))}
                />
              </View>
            </View>
          </View>

          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Hole count</Text>
            <View style={shared.wrapRow}>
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
            <View style={shared.row}>
              <TextInput
                accessibilityLabel="Custom hole count"
                keyboardType="number-pad"
                placeholder="Custom count"
                placeholderTextColor={colors.muted}
                value={holeCountText}
                editable={!locked}
                returnKeyType="done"
                style={shared.input}
                onChangeText={(text) => {
                  setHoleCountText(text);
                  setCountError('');
                }}
              />
              <Action
                label="Set count"
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => requestHoleCount(Number(holeCountText.trim()))}
              />
            </View>
            {!!countError && (
              <Text accessibilityRole="alert" style={shared.error}>
                {countError}
              </Text>
            )}
            {pendingResize && (
              <View style={shared.errorBox}>
                <Text style={shared.error}>
                  Reducing to {pendingResize.count} holes will remove {pendingResize.removedConfigured}{' '}
                  configured {pendingResize.removedConfigured === 1 ? 'hole' : 'holes'}. Continue?
                </Text>
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Confirm resize"
                      variant="danger"
                      compact
                      disabled={locked}
                      onPress={() => applyResize(pendingResize.count)}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action
                      label="Keep holes"
                      variant="secondary"
                      compact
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

          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Quick-fill blank holes</Text>
            <Text style={shared.caption}>
              Pre-populate all unconfigured holes in one tap, then adjust individual holes on Step 2.
            </Text>
            <View style={shared.wrapRow}>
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
            {!!bulkNotice && <Text style={[styles.bulkNotice, { color: colors.primary }]}>{bulkNotice}</Text>}
          </View>

          <Action
            label="Next: Configure holes"
            disabled={locked}
            onPress={() => goToStep('holes')}
          />
          <View style={shared.row}>
            <View style={shared.flex}>
              <Action
                label={busy ? 'Saving…' : 'Save local draft'}
                variant="secondary"
                compact
                disabled={locked}
                onPress={() => onSaveCourse(course, false)}
              />
            </View>
            <View style={shared.flex}>
              <Action label="Back to home" variant="ghost" compact disabled={locked} onPress={onBack} />
            </View>
          </View>
          {deleteCourseBlock}
        </>
      )}

      {step === 'holes' && hole && (
        <>
          <View style={shared.card}>
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={shared.eyebrow}>
                  STEP 2 OF 3 · {course.name.trim().toUpperCase() || 'UNTITLED COURSE'}
                </Text>
                <Text style={[styles.holeBannerTitle, { color: colors.text }]}>
                  Hole {hole.number} of {course.intendedHoleCount}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: isHoleReady(hole) ? colors.birdieBg : colors.accentSoft },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: isHoleReady(hole) ? colors.birdieText : colors.accentSoftText },
                  ]}
                >
                  {isHoleReady(hole) ? 'READY' : 'INCOMPLETE'}
                </Text>
              </View>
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
                      {
                        backgroundColor: active
                          ? colors.primary
                          : ready
                            ? colors.birdieBg
                            : colors.surfaceAlt,
                        borderColor: active
                          ? colors.primary
                          : ready
                            ? colors.birdieBorder
                            : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.holeTabText,
                        {
                          color: active
                            ? colors.primaryText
                            : ready
                              ? colors.birdieText
                              : colors.text,
                        },
                      ]}
                    >
                      {item.number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={shared.card}>
            <View style={shared.wrapRow}>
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

            <View style={shared.rowBetween}>
              <Text style={[styles.subLabel, { color: colors.text }]}>Default par</Text>
              <View style={shared.row}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Decrease default par"
                  disabled={locked || hole.defaultPar <= 1}
                  onPress={() => {
                    Keyboard.dismiss();
                    updateHole((h) => ({ ...h, defaultPar: Math.max(1, h.defaultPar - 1) }));
                  }}
                  style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }, (locked || hole.defaultPar <= 1) && shared.dim]}
                >
                  <Text style={[styles.stepBtnText, { color: colors.secondaryText }]}>−</Text>
                </Pressable>
                <Text style={[styles.parValue, { color: colors.text }]}>{hole.defaultPar}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Increase default par"
                  disabled={locked || hole.defaultPar >= 12}
                  onPress={() => {
                    Keyboard.dismiss();
                    updateHole((h) => ({ ...h, defaultPar: Math.min(12, h.defaultPar + 1) }));
                  }}
                  style={[styles.stepBtn, { backgroundColor: colors.secondaryBg }, (locked || hole.defaultPar >= 12) && shared.dim]}
                >
                  <Text style={[styles.stepBtnText, { color: colors.secondaryText }]}>+</Text>
                </Pressable>
              </View>
            </View>

            <TextInput
              accessibilityLabel={`Hole ${hole.number} label`}
              placeholder="Optional hole name (e.g. Pine tunnel)"
              placeholderTextColor={colors.muted}
              value={hole.label}
              editable={!locked}
              returnKeyType="done"
              style={shared.input}
              onChangeText={(label) => updateHole((h) => ({ ...h, label }))}
            />

            <TextInput
              accessibilityLabel={`Hole ${hole.number} default distance`}
              placeholder={`Distance (${course.distanceUnit ?? 'ft'}, optional)`}
              placeholderTextColor={colors.muted}
              keyboardType="number-pad"
              returnKeyType="done"
              value={hole.defaultDistance ? String(hole.defaultDistance) : ''}
              editable={!locked}
              style={shared.input}
              onChangeText={(text) => {
                const digits = text.replace(/[^\d]/g, '');
                const n = digits ? Number(digits) : null;
                updateHole((h) => ({
                  ...h,
                  defaultDistance: n && n > 0 && n <= 9999 ? n : null,
                }));
              }}
            />
            <View style={shared.wrapRow}>
              {(['flat', 'uphill', 'downhill'] as HoleElevation[]).map((elev) => {
                const selected = hole.defaultElevation === elev;
                return (
                  <Chip
                    key={elev}
                    label={formatElevationLabel(elev)}
                    accessibilityLabel={`Hole ${hole.number} elevation ${elev}`}
                    selected={selected}
                    disabled={locked}
                    onPress={() => {
                      Keyboard.dismiss();
                      updateHole((h) => ({
                        ...h,
                        defaultElevation: selected ? null : elev,
                      }));
                    }}
                  />
                );
              })}
            </View>

            <Text style={[styles.subLabel, { color: colors.text }]}>Tees ({hole.tees.length})</Text>
            {hole.tees.map((tee, tIdx) => (
              <View key={tee.id} style={shared.row}>
                <TextInput
                  accessibilityLabel={`Hole ${hole.number} tee ${tIdx + 1}`}
                  placeholder={`Tee ${tIdx + 1} (e.g. Short, Blue)`}
                  placeholderTextColor={colors.muted}
                  value={tee.label}
                  editable={!locked}
                  returnKeyType="done"
                  style={shared.input}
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
                  <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                </Pressable>
              </View>
            ))}
            <Action
              label="Add tee"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() =>
                updateHole((h) => ({
                  ...h,
                  tees: [...h.tees, { id: newId(), label: '' }],
                }))
              }
            />

            <Text style={[styles.subLabel, { color: colors.text }]}>
              Basket positions ({hole.baskets.length})
            </Text>
            {hole.baskets.map((basket, bIdx) => (
              <View key={basket.id} style={shared.row}>
                <TextInput
                  accessibilityLabel={`Hole ${hole.number} basket ${bIdx + 1}`}
                  placeholder={`Basket ${bIdx + 1} (e.g. Short, Long)`}
                  placeholderTextColor={colors.muted}
                  value={basket.label}
                  editable={!locked}
                  returnKeyType="done"
                  style={shared.input}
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
                  <Text style={[styles.removeText, { color: colors.muted }]}>×</Text>
                </Pressable>
              </View>
            ))}
            <Action
              label="Add basket position"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() =>
                updateHole((h) => ({
                  ...h,
                  baskets: [...h.baskets, { id: newId(), label: '' }],
                }))
              }
            />

            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={[styles.subLabel, { color: colors.text }]}>Basket installation</Text>
                <Text style={shared.caption}>Mark movable if baskets rotate between sleeves.</Text>
              </View>
              <Chip
                label={hole.movableBaskets ? 'Movable' : 'Permanent'}
                selected={hole.movableBaskets}
                disabled={locked}
                onPress={() => {
                  Keyboard.dismiss();
                  updateHole((h) => ({ ...h, movableBaskets: !h.movableBaskets }));
                }}
              />
            </View>

            {hasMultipleCombos && (() => {
              const totalCombos = hole.tees.length * hole.baskets.length;
              const playableCount = playableCombinationsForHole(hole).length;
              return (
              <View
                style={[
                  styles.overrideBlock,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                ]}
              >
                <View style={shared.rowBetween}>
                  <Text style={[styles.subLabel, { color: colors.text, marginTop: 0 }]}>
                    Tee → Basket combinations
                  </Text>
                  <Text style={shared.caption}>
                    {playableCount}/{totalCombos} playable
                    {overrideCount > 0 ? ` · ${overrideCount} custom par` : ''}
                  </Text>
                </View>
                <Text style={shared.caption}>
                  Mark obstacle-blocked combos Unplayable, or override par, distance (
                  {course.distanceUnit ?? 'ft'}), and elevation per combo.
                </Text>
                {hole.tees.map((tee) =>
                  hole.baskets.map((basket) => {
                    const key = comboKey(tee.id, basket.id);
                    const playable = isCombinationPlayable(hole, tee.id, basket.id);
                    const canDisable = !playable || playableCount > 1;
                    const currentPar = hole.parOverrides[key] ?? hole.defaultPar;
                    const isOverridden = hole.parOverrides[key] !== undefined;
                    const comboDist = hole.distanceOverrides?.[key];
                    const comboElev = hole.elevationOverrides?.[key] ?? null;
                    const teeName = tee.label.trim() || 'Tee';
                    const basketName = basket.label.trim() || 'Basket';
                    return (
                      <View
                        key={key}
                        style={[
                          styles.comboBlock,
                          { borderTopColor: colors.border },
                          !playable && shared.dim,
                        ]}
                      >
                        <View style={styles.comboTopRow}>
                          <View style={shared.flex}>
                            <Text style={[styles.comboLabel, { color: colors.text }]}>
                              {teeName} → {basketName}
                            </Text>
                            {!playable ? (
                              <Text style={[styles.customTag, { color: colors.danger }]}>
                                Unplayable · skipped in rounds &amp; randomizer
                              </Text>
                            ) : isOverridden ? (
                              <Text style={[styles.customTag, { color: colors.accentSoftText }]}>
                                Custom par
                              </Text>
                            ) : null}
                          </View>
                          <Chip
                            label={playable ? 'Playable ✓' : 'Unplayable'}
                            accessibilityLabel={`Toggle playability for ${teeName} to ${basketName}`}
                            selected={playable}
                            disabled={locked || !canDisable}
                            onPress={() => {
                              Keyboard.dismiss();
                              updateHole((h) => {
                                const current = new Set(h.disabledCombinations ?? []);
                                if (current.has(key)) current.delete(key);
                                else current.add(key);
                                const nextDisabled = Array.from(current);
                                const nextHole = { ...h };
                                if (nextDisabled.length > 0) nextHole.disabledCombinations = nextDisabled;
                                else delete nextHole.disabledCombinations;
                                return nextHole;
                              });
                            }}
                          />
                        </View>
                        {playable && (
                          <>
                            <View style={shared.rowBetween}>
                              <Text style={shared.caption}>Par</Text>
                              <View style={shared.row}>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Decrease par for ${teeName} to ${basketName}`}
                                  disabled={locked || currentPar <= 1}
                                  onPress={() => {
                                    Keyboard.dismiss();
                                    updateHole((h) => {
                                      const next = Math.max(1, currentPar - 1);
                                      const nextOverrides = { ...h.parOverrides };
                                      if (next === h.defaultPar) delete nextOverrides[key];
                                      else nextOverrides[key] = next;
                                      return { ...h, parOverrides: nextOverrides };
                                    });
                                  }}
                                  style={[styles.miniStepBtn, { backgroundColor: colors.secondaryBg }]}
                                >
                                  <Text style={[styles.stepBtnText, { color: colors.secondaryText }]}>−</Text>
                                </Pressable>
                                <Text style={[styles.miniPar, { color: colors.text }]}>{currentPar}</Text>
                                <Pressable
                                  accessibilityRole="button"
                                  accessibilityLabel={`Increase par for ${teeName} to ${basketName}`}
                                  disabled={locked || currentPar >= 12}
                                  onPress={() => {
                                    Keyboard.dismiss();
                                    updateHole((h) => {
                                      const next = Math.min(12, currentPar + 1);
                                      const nextOverrides = { ...h.parOverrides };
                                      if (next === h.defaultPar) delete nextOverrides[key];
                                      else nextOverrides[key] = next;
                                      return { ...h, parOverrides: nextOverrides };
                                    });
                                  }}
                                  style={[styles.miniStepBtn, { backgroundColor: colors.secondaryBg }]}
                                >
                                  <Text style={[styles.stepBtnText, { color: colors.secondaryText }]}>+</Text>
                                </Pressable>
                              </View>
                            </View>
                            <View style={shared.rowBetween}>
                              <TextInput
                                accessibilityLabel={`Distance for ${teeName} to ${basketName}`}
                                placeholder={
                                  hole.defaultDistance
                                    ? `${hole.defaultDistance} ${course.distanceUnit ?? 'ft'}`
                                    : `Dist (${course.distanceUnit ?? 'ft'})`
                                }
                                placeholderTextColor={colors.muted}
                                keyboardType="number-pad"
                                returnKeyType="done"
                                value={comboDist ? String(comboDist) : ''}
                                editable={!locked}
                                style={[shared.input, styles.comboDistInput]}
                                onChangeText={(text) => {
                                  const digits = text.replace(/[^\d]/g, '');
                                  const n = digits ? Number(digits) : null;
                                  updateHole((h) => {
                                    const next = { ...(h.distanceOverrides ?? {}) };
                                    if (n && n > 0 && n <= 9999) next[key] = n;
                                    else delete next[key];
                                    return { ...h, distanceOverrides: next };
                                  });
                                }}
                              />
                              <Chip
                                label={
                                  comboElev
                                    ? formatElevationLabel(comboElev)
                                    : hole.defaultElevation
                                      ? `${formatElevationLabel(hole.defaultElevation)} (def)`
                                      : 'Elevation'
                                }
                                accessibilityLabel={`Elevation for ${teeName} to ${basketName}`}
                                selected={comboElev !== null}
                                disabled={locked}
                                onPress={() => {
                                  Keyboard.dismiss();
                                  const cycle: (HoleElevation | null)[] = [
                                    null,
                                    'flat',
                                    'uphill',
                                    'downhill',
                                  ];
                                  const nextElev =
                                    cycle[(cycle.indexOf(comboElev) + 1) % cycle.length] ?? null;
                                  updateHole((h) => {
                                    const next = { ...(h.elevationOverrides ?? {}) };
                                    if (nextElev) next[key] = nextElev;
                                    else delete next[key];
                                    return { ...h, elevationOverrides: next };
                                  });
                                }}
                              />
                            </View>
                          </>
                        )}
                      </View>
                    );
                  }),
                )}
              </View>
              );
            })()}

            <Text style={[styles.subLabel, { color: colors.text }]}>OB definition (optional)</Text>
            <TextInput
              accessibilityLabel={`Hole ${hole.number} OB definition`}
              placeholder="e.g. Paved path and beyond right; creek left of fairway"
              placeholderTextColor={colors.muted}
              value={hole.obNotes}
              editable={!locked}
              multiline
              style={[shared.input, styles.notesInput]}
              onChangeText={(obNotes) => updateHole((h) => ({ ...h, obNotes }))}
            />

            <Text style={[styles.subLabel, { color: colors.text }]}>Play procedure (optional)</Text>
            <TextInput
              accessibilityLabel={`Hole ${hole.number} play procedure`}
              placeholder="e.g. If never in bounds, proceed to short tee or drop zone"
              placeholderTextColor={colors.muted}
              value={hole.playProcedure}
              editable={!locked}
              multiline
              style={[shared.input, styles.notesInput]}
              onChangeText={(playProcedure) => updateHole((h) => ({ ...h, playProcedure }))}
            />

            {hole.notes.trim().length > 0 && (
              <>
                <Text style={[styles.subLabel, { color: colors.text }]}>General notes (legacy)</Text>
                <TextInput
                  accessibilityLabel={`Hole ${hole.number} notes`}
                  placeholder="Additional hole notes…"
                  placeholderTextColor={colors.muted}
                  value={hole.notes}
                  editable={!locked}
                  multiline
                  style={[shared.input, styles.notesInput]}
                  onChangeText={(notes) => updateHole((h) => ({ ...h, notes }))}
                />
              </>
            )}
          </View>

          <View style={shared.row}>
            <View style={shared.flex}>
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
            <View style={shared.flex}>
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

      {step === 'review' && (
        <>
          <View style={shared.hero}>
            <Text style={shared.heroTag}>STEP 3 OF 3 · REVIEW &amp; SAVE</Text>
            <Text style={shared.heroTitle}>{course.name.trim() || 'Untitled course'}</Text>
            <Text style={shared.heroBody}>
              {readiness.readyCount} of {readiness.intendedCount} holes ready
              {readiness.isComplete
                ? ` · ${formatCombinationCount(randomLayoutCount)} possible random ${randomLayoutCount === 1n ? 'layout' : 'layouts'}`
                : ' · Tap any incomplete hole to finish it'}
            </Text>
          </View>

          <View style={shared.card}>
            <Text style={shared.sectionTitle}>Hole checklist</Text>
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
                  style={({ pressed }) => [
                    styles.reviewRow,
                    { borderBottomColor: colors.border },
                    pressed && shared.dim,
                  ]}
                >
                  <View style={shared.flex}>
                    <Text style={[styles.reviewTitle, { color: colors.text }]}>
                      Hole {item.number}
                      {item.label.trim() ? ` · ${item.label.trim()}` : ''}
                    </Text>
                    <Text style={shared.caption}>
                      {ready
                        ? `${holeParSummary(item)} · ${item.tees.length}T × ${item.baskets.length}B${item.movableBaskets ? ' · Movable' : ''}`
                        : 'Needs at least 1 named tee and 1 named basket'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusBadge,
                      { backgroundColor: ready ? colors.birdieBg : colors.accentSoft },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusBadgeText,
                        { color: ready ? colors.birdieText : colors.accentSoftText },
                      ]}
                    >
                      {ready ? 'READY' : 'FIX'}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={shared.card}>
            {!readiness.isComplete && (
              <Text style={shared.caption}>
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
              <View style={[styles.overrideBlock, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.subLabel, { color: colors.text }]}>Share with everyone (online)</Text>
                {isForeignSharedCourse ? (
                  <Text style={shared.caption}>
                    Only the original creator can publish edits to this shared course.
                  </Text>
                ) : !session ? (
                  <Text style={shared.caption}>
                    Sign in under Settings to publish. Local drafts stay saved offline.
                  </Text>
                ) : (
                  <>
                    {onCheckDuplicates && (
                      <Action
                        label={publishBusy ? 'Checking…' : 'Check similar shared courses'}
                        variant="secondary"
                        compact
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
                      <Text style={shared.caption}>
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
                {!!publishNotice && <Text style={shared.caption}>{publishNotice}</Text>}
                {!!publishError && (
                  <Text accessibilityRole="alert" style={shared.error}>
                    {publishError}
                  </Text>
                )}
              </View>
            )}
            <View style={shared.row}>
              <View style={shared.flex}>
                <Action
                  label="Back to holes"
                  variant="secondary"
                  compact
                  disabled={locked}
                  onPress={() => goToStep('holes')}
                />
              </View>
              <View style={shared.flex}>
                <Action
                  label="Back to home"
                  variant="ghost"
                  compact
                  disabled={locked}
                  onPress={onBack}
                />
              </View>
            </View>
            {deleteCourseBlock}
          </View>
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  bulkNotice: { fontSize: 13, fontWeight: '700' },
  holeBannerTitle: { fontSize: 21, fontWeight: '800', marginTop: 2, fontVariant: ['tabular-nums'] },
  statusBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  statusBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  holeStrip: { gap: 8, paddingVertical: 4 },
  holeTab: {
    minWidth: 42,
    height: 42,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeTabText: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  subLabel: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnText: { fontSize: 20, fontWeight: '800' },
  parValue: { fontSize: 19, fontWeight: '800', minWidth: 28, textAlign: 'center', fontVariant: ['tabular-nums'] },
  miniPar: { fontSize: 15, fontWeight: '800', minWidth: 22, textAlign: 'center', fontVariant: ['tabular-nums'] },
  removeBtn: { minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  removeText: { fontSize: 25 },
  overrideBlock: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1 },
  unitToggle: { minWidth: 190 },
  distInput: { maxWidth: 145 },
  comboBlock: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
  },
  comboTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  comboDistInput: { maxWidth: 125 },
  comboLabel: { fontSize: 14, fontWeight: '700' },
  customTag: { fontSize: 11, fontWeight: '700' },
  notesInput: { minHeight: 72, textAlignVertical: 'top' },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  reviewTitle: { fontSize: 15, fontWeight: '700' },
});
