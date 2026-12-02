import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { courseReadiness, sampleCourse, type Course } from '../course';
import type { Round } from '../round';
import { Action, colors, sharedStyles } from './theme';

type Props = {
  activeRound: Round | null;
  courses: Course[];
  finishedCount: number;
  locked: boolean;
  onResumeRound: () => void;
  onStartRoundForCourse: (course: Course) => void;
  onCreateCourse: () => void;
  onEditCourse: (course: Course) => void;
  onOpenHistory: () => void;
};

export function HomeScreen({
  activeRound,
  courses,
  finishedCount,
  locked,
  onResumeRound,
  onStartRoundForCourse,
  onCreateCourse,
  onEditCourse,
  onOpenHistory,
}: Props) {
  const allCourses = [sampleCourse, ...courses];

  return (
    <>
      <Text style={sharedStyles.eyebrow}>OFFLINE DISC GOLF</Text>
      <Text style={sharedStyles.title}>More throwing.{'\n'}Less keeping track.</Text>
      <Text style={sharedStyles.body}>
        Randomize tees and baskets per hole or play fixed layouts. Everything stays saved on your device.
      </Text>

      {activeRound && (
        <View style={sharedStyles.hero}>
          <Text style={sharedStyles.heroTag}>
            ACTIVE ROUND · {activeRound.mode === 'random' ? 'RANDOMIZED' : 'FIXED'}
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

      {allCourses.map((course) => {
        const readiness = courseReadiness(course);
        const location = [course.city, course.region].filter(Boolean).join(', ');
        return (
          <View key={course.id} style={sharedStyles.card}>
            <View style={sharedStyles.rowBetween}>
              <View style={sharedStyles.flex}>
                <Text style={sharedStyles.eyebrow}>
                  {course.sample
                    ? 'SAMPLE COURSE'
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
            <View style={sharedStyles.row}>
              <View style={sharedStyles.flex}>
                <Action
                  label={activeRound ? 'Start new round' : 'Play course'}
                  disabled={locked || !readiness.isComplete}
                  onPress={() => onStartRoundForCourse(course)}
                />
              </View>
              {!course.sample && (
                <View style={sharedStyles.flex}>
                  <Action
                    label="Edit course"
                    variant="secondary"
                    disabled={locked}
                    onPress={() => onEditCourse(course)}
                  />
                </View>
              )}
            </View>
          </View>
        );
      })}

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
});
