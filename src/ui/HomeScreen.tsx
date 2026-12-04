import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  countCourseRandomLayouts,
  courseReadiness,
  formatCombinationCount,
  sampleCourse,
  type Course,
} from '../course';
import { inspectLayoutAgainstCourse, type PredefinedLayout } from '../layout';
import type { Round } from '../round';
import type { AuthSession } from '../secureSession';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  activeRound: Round | null;
  courses: Course[];
  layouts: PredefinedLayout[];
  session: AuthSession | null;
  cloudConfigured: boolean;
  refreshNotice: string;
  locked: boolean;
  onResumeRound: () => void;
  onStartRoundForCourse: (course: Course) => void;
  onCreateCourse: () => void;
  onEditCourse: (course: Course) => void;
  onRefreshSharedCourse: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onCreateLayout: (course: Course) => void;
  onEditLayout: (course: Course, layout: PredefinedLayout) => void;
};

export function HomeScreen({
  activeRound,
  courses,
  layouts,
  session,
  cloudConfigured,
  refreshNotice,
  locked,
  onResumeRound,
  onStartRoundForCourse,
  onCreateCourse,
  onEditCourse,
  onRefreshSharedCourse,
  onDeleteCourse,
  onCreateLayout,
  onEditLayout,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const allCourses = [sampleCourse, ...courses];

  return (
    <>
      {activeRound && (
        <View style={shared.hero}>
          <View style={shared.rowBetween}>
            <Text style={shared.heroTag}>
              ACTIVE · {activeRound.format === 'doubles' ? 'DOUBLES · ' : ''}
              {activeRound.layout
                ? activeRound.layout.name.toUpperCase()
                : activeRound.mode === 'random'
                  ? 'RANDOMIZED'
                  : 'FIXED'}
            </Text>
            <Text style={[styles.heroHoleBadge, { color: colors.accent }]}>
              Hole {activeRound.holes[activeRound.currentHole]?.number ?? activeRound.currentHole + 1}/
              {activeRound.holes.length}
            </Text>
          </View>
          <Text style={shared.heroTitle}>{activeRound.course.name}</Text>
          <Text style={shared.heroBody}>
            {activeRound.players.map((p) => p.name).join(' · ')}
          </Text>
          <Action label="Resume round" variant="amber" disabled={locked} onPress={onResumeRound} />
        </View>
      )}

      <View style={shared.rowBetween}>
        <Text style={shared.title}>Courses</Text>
        <Action
          label="+ New course"
          variant="secondary"
          compact
          disabled={locked}
          onPress={onCreateCourse}
        />
      </View>

      {!!refreshNotice && (
        <View style={shared.noteBox}>
          <Text style={shared.noteText}>{refreshNotice}</Text>
        </View>
      )}

      {allCourses.map((course) => {
        const readiness = courseReadiness(course);
        const location = [course.city, course.region].filter(Boolean).join(', ');
        const randomLayouts = readiness.isComplete ? countCourseRandomLayouts(course.holes) : 0n;
        const courseLayouts = layouts.filter((layout) => layout.courseId === course.id);
        const isShared = course.origin === 'shared';
        const canEdit =
          !course.sample && (!isShared || (session !== null && course.creatorId === session.user.id));

        return (
          <View key={course.id} style={shared.card}>
            <View style={shared.rowBetween}>
              <View style={shared.flex}>
                <Text style={shared.eyebrow}>
                  {course.sample
                    ? 'SAMPLE'
                    : isShared
                      ? `SHARED · REV ${course.revision}`
                      : readiness.isComplete
                        ? 'LOCAL'
                        : `DRAFT · ${readiness.readyCount}/${readiness.intendedCount} READY`}
                </Text>
                <Text style={[styles.courseTitle, { color: colors.text }]}>
                  {course.name || 'Untitled course'}
                </Text>
                {(!!location || randomLayouts > 0n) && (
                  <Text style={shared.caption}>
                    {[
                      location,
                      randomLayouts > 0n
                        ? `${formatCombinationCount(randomLayouts)} ${randomLayouts === 1n ? 'playable layout' : 'random layouts'}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                )}
              </View>
              <View style={[styles.holePill, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[styles.holePillText, { color: colors.text }]}>
                  {course.intendedHoleCount}h
                </Text>
              </View>
            </View>

            {!!course.locationNote && <Text style={shared.caption}>{course.locationNote}</Text>}

            {courseLayouts.length > 0 && (
              <View style={styles.layoutList}>
                <View style={shared.wrapRow}>
                  {courseLayouts.map((layout) => {
                    const inspection = inspectLayoutAgainstCourse(layout, course);
                    return (
                      <Chip
                        key={layout.id}
                        label={
                          inspection.needsRepair
                            ? `${layout.name} (Needs repair)`
                            : `${layout.name} · ${layout.holes.length}h`
                        }
                        selected={inspection.needsRepair}
                        disabled={locked}
                        onPress={() => onEditLayout(course, layout)}
                      />
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.cardFooter}>
              <View style={shared.flex}>
                <Action
                  label={activeRound ? 'Start new round' : 'Play course'}
                  disabled={locked || !readiness.isComplete}
                  onPress={() => onStartRoundForCourse(course)}
                />
              </View>
              {readiness.isComplete && (
                <Action
                  label={`New layout for ${course.name}`}
                  variant="secondary"
                  compact
                  disabled={locked}
                  onPress={() => onCreateLayout(course)}
                />
              )}
            </View>

            {!course.sample && (
              <View style={shared.row}>
                {canEdit && (
                  <View style={shared.flex}>
                    <Action
                      label={`Edit ${course.name || 'course'}`}
                      variant="ghost"
                      compact
                      disabled={locked}
                      onPress={() => onEditCourse(course)}
                    />
                  </View>
                )}
                {isShared && cloudConfigured && (
                  <View style={shared.flex}>
                    <Action
                      label={`Update ${course.name}`}
                      variant="ghost"
                      compact
                      disabled={locked}
                      onPress={() => onRefreshSharedCourse(course.id)}
                    />
                  </View>
                )}
                {confirmDeleteId !== course.id && (
                  <Action
                    label="Delete"
                    accessibilityLabel={`Delete ${course.name || 'course'}`}
                    variant="danger"
                    compact
                    disabled={locked}
                    onPress={() => setConfirmDeleteId(course.id)}
                  />
                )}
              </View>
            )}

            {!course.sample && confirmDeleteId === course.id && (
              <View style={shared.errorBox}>
                <Text style={shared.error}>
                  {isShared
                    ? `Remove “${course.name || 'Untitled course'}” from this device?`
                    : `Delete “${course.name || 'Untitled course'}”?`}{' '}
                  Saved rounds keep their own snapshots.
                  {courseLayouts.length > 0
                    ? ` ${courseLayouts.length} saved ${courseLayouts.length === 1 ? 'layout' : 'layouts'} will also be removed.`
                    : ''}
                </Text>
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Confirm delete"
                      accessibilityLabel={`Confirm delete ${course.name || 'course'}`}
                      variant="danger"
                      compact
                      disabled={locked}
                      onPress={() => {
                        setConfirmDeleteId(null);
                        onDeleteCourse(course.id);
                      }}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action
                      label="Cancel"
                      variant="secondary"
                      compact
                      disabled={locked}
                      onPress={() => setConfirmDeleteId(null)}
                    />
                  </View>
                </View>
              </View>
            )}
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  heroHoleBadge: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  courseTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3, marginTop: 2 },
  holePill: {
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  holePillText: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  layoutList: { paddingTop: 2 },
  cardFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
});
