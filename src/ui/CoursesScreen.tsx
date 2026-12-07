import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { countCaddyHolesForCourse, type CaddyBook } from '../caddy';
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
import { CourseImportModal } from './CourseImportModal';
import { CourseShareModal } from './CourseShareModal';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type Props = {
  activeRound: Round | null;
  courses: Course[];
  layouts: PredefinedLayout[];
  caddyBook: CaddyBook;
  session: AuthSession | null;
  cloudConfigured: boolean;
  refreshNotice: string;
  locked: boolean;
  newId: () => string;
  onStartRoundForCourse: (course: Course) => void;
  onOpenCaddyBook: (course: Course) => void;
  onCreateCourse: () => void;
  onImportCourse: (course: Course, layouts: PredefinedLayout[]) => void;
  onEditCourse: (course: Course) => void;
  onRefreshSharedCourse: (courseId: string) => void;
  onDeleteCourse: (courseId: string) => void;
  onCreateLayout: (course: Course) => void;
  onEditLayout: (course: Course, layout: PredefinedLayout) => void;
  onPublishCourseLayouts?: (course: Course, layouts: PredefinedLayout[]) => Promise<void>;
};

export function CoursesScreen({
  activeRound,
  courses,
  layouts,
  caddyBook,
  session,
  cloudConfigured,
  refreshNotice,
  locked,
  newId,
  onStartRoundForCourse,
  onOpenCaddyBook,
  onCreateCourse,
  onImportCourse,
  onEditCourse,
  onRefreshSharedCourse,
  onDeleteCourse,
  onCreateLayout,
  onEditLayout,
  onPublishCourseLayouts,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [shareCourse, setShareCourse] = useState<Course | null>(null);
  const [showImport, setShowImport] = useState(false);
  const allCourses = [sampleCourse, ...courses];

  return (
    <>
      <View style={shared.rowBetween}>
        <Text style={shared.title}>Courses</Text>
        <View style={shared.row}>
          <Action
            label="Import"
            accessibilityLabel="Import course"
            variant="ghost"
            compact
            disabled={locked}
            onPress={() => setShowImport(true)}
          />
          <Action
            label="+ New course"
            variant="secondary"
            compact
            disabled={locked}
            onPress={onCreateCourse}
          />
        </View>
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
        const caddyHoleCount = countCaddyHolesForCourse(caddyBook, course.id);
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
                  label={caddyHoleCount > 0 ? `Caddy (${caddyHoleCount}h)` : 'Caddy book'}
                  accessibilityLabel={`Caddy book for ${course.name || 'course'}`}
                  variant="secondary"
                  compact
                  disabled={locked}
                  onPress={() => onOpenCaddyBook(course)}
                />
              )}
            </View>

            <View style={shared.row}>
              {readiness.isComplete && (
                <View style={shared.flex}>
                  <Action
                    label={`New layout for ${course.name}`}
                    variant="ghost"
                    compact
                    disabled={locked}
                    onPress={() => onCreateLayout(course)}
                  />
                </View>
              )}
              <Action
                label="Share / QR"
                accessibilityLabel={`Share ${course.name || 'course'} via QR or code`}
                variant="ghost"
                compact
                disabled={locked}
                onPress={() => setShareCourse(course)}
              />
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
                {isShared &&
                  canEdit &&
                  cloudConfigured &&
                  courseLayouts.length > 0 &&
                  onPublishCourseLayouts && (
                    <Action
                      label="Publish layouts"
                      accessibilityLabel={`Publish official layouts for ${course.name || 'course'}`}
                      variant="ghost"
                      compact
                      disabled={locked}
                      onPress={() => void onPublishCourseLayouts(course, courseLayouts)}
                    />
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

      <CourseShareModal
        key={shareCourse?.id ?? 'closed'}
        course={shareCourse}
        layouts={shareCourse ? layouts.filter((l) => l.courseId === shareCourse.id) : []}
        onClose={() => setShareCourse(null)}
      />
      <CourseImportModal
        visible={showImport}
        locked={locked}
        newId={newId}
        onImportCourse={onImportCourse}
        onClose={() => setShowImport(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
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
