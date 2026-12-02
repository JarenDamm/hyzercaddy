import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { courseReadiness, sampleCourse, type Course } from '../course';
import type { PredefinedLayout } from '../layout';
import { inspectLayoutAgainstCourse } from '../layout';
import type { Round } from '../round';
import type { AuthSession } from '../secureSession';
import { Action, Chip, colors, sharedStyles } from './theme';

type Props = {
  activeRound: Round | null;
  courses: Course[];
  layouts: PredefinedLayout[];
  finishedCount: number;
  session: AuthSession | null;
  cloudConfigured: boolean;
  refreshNotice: string;
  locked: boolean;
  onResumeRound: () => void;
  onStartRoundForCourse: (course: Course) => void;
  onCreateCourse: () => void;
  onEditCourse: (course: Course) => void;
  onRefreshSharedCourse: (courseId: string) => void;
  onCreateLayout: (course: Course) => void;
  onEditLayout: (course: Course, layout: PredefinedLayout) => void;
  onOpenCloud: () => void;
  onOpenHistory: () => void;
};

export function HomeScreen({
  activeRound,
  courses,
  layouts,
  finishedCount,
  session,
  cloudConfigured,
  refreshNotice,
  locked,
  onResumeRound,
  onStartRoundForCourse,
  onCreateCourse,
  onEditCourse,
  onRefreshSharedCourse,
  onCreateLayout,
  onEditLayout,
  onOpenCloud,
  onOpenHistory,
}: Props) {
  const allCourses = [sampleCourse, ...courses];

  return (
    <>
      <Text style={sharedStyles.eyebrow}>OFFLINE DISC GOLF</Text>
      <Text style={sharedStyles.title}>More throwing.{'\n'}Less keeping track.</Text>
      <Text style={sharedStyles.body}>
        Randomize tees and baskets per hole or play saved personal layouts. Everything stays on your device.
      </Text>

      {activeRound && (
        <View style={sharedStyles.hero}>
          <Text style={sharedStyles.heroTag}>
            ACTIVE ROUND · {activeRound.layout ? activeRound.layout.name.toUpperCase() : activeRound.mode === 'random' ? 'RANDOMIZED' : 'FIXED'}
          </Text>
          <Text style={sharedStyles.heroTitle}>{activeRound.course.name}</Text>
          <Text style={sharedStyles.heroBody}>
            {activeRound.players.map((p) => p.name).join(', ')} · Hole {activeRound.currentHole + 1} of{' '}
            {activeRound.holes.length}
          </Text>
          <Action label="Resume round" variant="amber" disabled={locked} onPress={onResumeRound} />
        </View>
      )}

      <View style={sharedStyles.rowBetween}>
        <Text style={sharedStyles.sectionTitle}>Courses</Text>
        <Action label="New course" variant="secondary" disabled={locked} onPress={onCreateCourse} />
      </View>

      {!!refreshNotice && (
        <View style={sharedStyles.noteBox}>
          <Text style={sharedStyles.noteText}>{refreshNotice}</Text>
        </View>
      )}

      {allCourses.map((course) => {
        const readiness = courseReadiness(course);
        const location = [course.city, course.region].filter(Boolean).join(', ');
        const courseLayouts = layouts.filter((layout) => layout.courseId === course.id);
        const isShared = course.origin === 'shared';
        const canEdit =
          !course.sample && (!isShared || (session !== null && course.creatorId === session.user.id));

        return (
          <View key={course.id} style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <View style={sharedStyles.flex}>
                <Text style={sharedStyles.eyebrow}>
                  {course.sample
                    ? 'SAMPLE COURSE'
                    : isShared
                      ? `SHARED COURSE · REV ${course.revision}`
                      : readiness.isComplete
                        ? 'LOCAL COURSE · READY'
                        : `DRAFT · ${readiness.readyCount} OF ${readiness.intendedCount} HOLES READY`}
                </Text>
                <Text style={styles.courseTitle}>{course.name || 'Untitled course'}</Text>
                {!!location && <Text style={sharedStyles.caption}>{location}</Text>}
              </View>
              <Text style={styles.holePill}>{course.intendedHoleCount} holes</Text>
            </View>
            {!!course.locationNote && <Text style={sharedStyles.caption}>{course.locationNote}</Text>}

            {courseLayouts.length > 0 && (
              <View style={styles.layoutList}>
                <Text style={sharedStyles.caption}>Personal layouts:</Text>
                <View style={sharedStyles.wrapRow}>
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

            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label={activeRound ? 'Start new round' : 'Play course'}
                  disabled={locked || !readiness.isComplete}
                  onPress={() => onStartRoundForCourse(course)}
                />
              </View>
              {readiness.isComplete && (
                <View style={sharedStyles.flex}>
                  <Action
                    label={`New layout for ${course.name}`}
                    variant="secondary"
                    disabled={locked}
                    onPress={() => onCreateLayout(course)}
                  />
                </View>
              )}
            </View>
            {(canEdit || (isShared && cloudConfigured)) && (
              <View style={sharedStyles.row}>
                {canEdit && (
                  <View style={sharedStyles.flex}>
                    <Action
                      label={`Edit ${course.name || 'course'}`}
                      variant="secondary"
                      disabled={locked}
                      onPress={() => onEditCourse(course)}
                    />
                  </View>
                )}
                {isShared && cloudConfigured && (
                  <View style={sharedStyles.flex}>
                    <Action
                      label={`Update ${course.name}`}
                      variant="secondary"
                      disabled={locked}
                      onPress={() => onRefreshSharedCourse(course.id)}
                    />
                  </View>
                )}
              </View>
            )}
          </View>
        );
      })}

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Shared courses &amp; account</Text>
        <Text style={sharedStyles.caption}>
          {session
            ? `Signed in as ${session.user.email}. Search, download, publish, or review correction reports.`
            : 'Browse shared courses to save for offline play, or sign in to publish and report corrections.'}
        </Text>
        <Action
          label="Shared courses & sign-in"
          variant="secondary"
          disabled={locked}
          onPress={onOpenCloud}
        />
      </View>

      <View style={sharedStyles.card}>
        <View style={sharedStyles.rowBetween}>
          <View style={sharedStyles.flex}>
            <Text style={sharedStyles.sectionTitle}>Saved scorecards</Text>
            <Text style={sharedStyles.caption}>
              {finishedCount === 0
                ? 'Finished rounds will appear here for offline review.'
                : `${finishedCount} completed ${finishedCount === 1 ? 'round' : 'rounds'} saved on this device.`}
            </Text>
          </View>
        </View>
        <Action
          label={`Round history (${finishedCount})`}
          variant="secondary"
          disabled={locked}
          onPress={onOpenHistory}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  courseTitle: { fontSize: 20, fontWeight: '700', color: colors.forest, marginTop: 2 },
  holePill: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.forest,
    backgroundColor: colors.sage,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    overflow: 'hidden',
  },
  layoutList: { gap: 6, paddingTop: 4 },
});
