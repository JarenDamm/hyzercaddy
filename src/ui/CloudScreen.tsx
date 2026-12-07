import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { CloudClient, CourseReport, SharedCourseSummary } from '../cloud';
import type { Course } from '../course';
import type { AuthSession } from '../secureSession';
import { Action, Chip, makeSharedStyles, SegmentedControl, useTheme } from './theme';

type Tab = 'discover' | 'report' | 'inbox';

type Props = {
  cloud: CloudClient;
  session: AuthSession | null;
  downloadedCourses: Course[];
  locked: boolean;
  onOpenSettings: () => void;
  onDownloadCourse: (
    courseId: string,
  ) => Promise<{ course: Course; layoutsNeedingRepair: number; downloadedLayoutsCount?: number }>;
};

export function CloudScreen({
  cloud,
  session,
  downloadedCourses,
  locked,
  onOpenSettings,
  onDownloadCourse,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [tab, setTab] = useState<Tab>('discover');

  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [country, setCountry] = useState('');
  const [results, setResults] = useState<SharedCourseSummary[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [downloadBusyId, setDownloadBusyId] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState('');

  const [reportCourseId, setReportCourseId] = useState<string>('');
  const [reportHoleText, setReportHoleText] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportStatus, setReportStatus] = useState('');
  const [reportError, setReportError] = useState('');

  const [reports, setReports] = useState<CourseReport[]>([]);
  const [inboxBusy, setInboxBusy] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const sharedDownloaded = downloadedCourses.filter((c) => c.origin === 'shared');
  const downloadedIds = new Set(downloadedCourses.map((c) => c.id));

  async function handleSearch() {
    setSearchBusy(true);
    setSearchError('');
    setDownloadStatus('');
    try {
      const found = await cloud.searchSharedCourses({ query, city, region, country });
      setResults(found);
      if (found.length === 0) setDownloadStatus('No matching shared courses found.');
    } catch (error) {
      setSearchError((error as Error).message);
    } finally {
      setSearchBusy(false);
    }
  }

  async function handleDownload(courseId: string) {
    setDownloadBusyId(courseId);
    setSearchError('');
    setDownloadStatus('');
    try {
      const { course, layoutsNeedingRepair, downloadedLayoutsCount = 0 } =
        await onDownloadCourse(courseId);
      const layoutPart =
        downloadedLayoutsCount > 0
          ? ` + ${downloadedLayoutsCount} official ${downloadedLayoutsCount === 1 ? 'layout' : 'layouts'}`
          : '';
      setDownloadStatus(
        layoutsNeedingRepair > 0
          ? `Saved ${course.name} (Rev ${course.revision})${layoutPart} for offline play. ${layoutsNeedingRepair} personal ${layoutsNeedingRepair === 1 ? 'layout needs' : 'layouts need'} repair.`
          : `Saved ${course.name} (Rev ${course.revision})${layoutPart} for full offline play.`,
      );
    } catch (error) {
      setSearchError((error as Error).message);
    } finally {
      setDownloadBusyId(null);
    }
  }

  async function handleSubmitReport() {
    if (!session) return;
    setReportBusy(true);
    setReportError('');
    setReportStatus('');
    try {
      if (!reportCourseId) throw new Error('Select a shared course to report.');
      const trimmedHole = reportHoleText.trim();
      const holeNumber = trimmedHole ? Number(trimmedHole) : null;
      await cloud.submitCourseReport(session, {
        courseId: reportCourseId,
        holeNumber,
        note: reportNote,
      });
      setReportNote('');
      setReportHoleText('');
      setReportStatus('Correction report sent to the course creator.');
    } catch (error) {
      setReportError((error as Error).message);
    } finally {
      setReportBusy(false);
    }
  }

  async function handleLoadInbox() {
    if (!session) return;
    setInboxBusy(true);
    setInboxError('');
    try {
      const list = await cloud.listCreatorReports(session);
      setReports(list);
    } catch (error) {
      setInboxError((error as Error).message);
    } finally {
      setInboxBusy(false);
    }
  }

  async function handleResolveReport(reportId: string) {
    if (!session) return;
    setResolvingId(reportId);
    setInboxError('');
    try {
      const updated = await cloud.resolveCourseReport(session, reportId);
      setReports((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      setInboxError((error as Error).message);
    } finally {
      setResolvingId(null);
    }
  }

  return (
    <>
      <Text style={shared.title}>Shared courses</Text>

      {!cloud.configured && (
        <View style={shared.noteBox}>
          <Text style={shared.noteTitle}>CLOUD NOT CONFIGURED YET</Text>
          <Text style={shared.noteText}>
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env to enable cloud sharing. Offline play works without it.
          </Text>
        </View>
      )}

      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>ACCOUNT</Text>
            <Text style={shared.body}>
              {session ? `Signed in as ${session.user.email}` : 'Guest mode · Sign in to publish or report'}
            </Text>
          </View>
          <Action
            label={session ? 'Manage' : 'Sign in'}
            accessibilityLabel={session ? 'Manage account in settings' : 'Sign in in settings'}
            variant="secondary"
            compact
            disabled={locked}
            onPress={onOpenSettings}
          />
        </View>
      </View>

      <SegmentedControl<Tab>
        options={[
          { value: 'discover', label: 'Discover courses' },
          { value: 'report', label: 'Report error' },
          { value: 'inbox', label: 'Creator inbox' },
        ]}
        value={tab}
        onChange={(next) => {
          setTab(next);
          if (next === 'inbox' && session) void handleLoadInbox();
        }}
      />

      {tab === 'discover' && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Search shared courses</Text>
          <TextInput
            accessibilityLabel="Search course name"
            placeholder="Course name or park"
            placeholderTextColor={colors.muted}
            value={query}
            editable={!searchBusy}
            style={shared.input}
            onChangeText={setQuery}
          />
          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Search city"
              placeholder="City"
              placeholderTextColor={colors.muted}
              value={city}
              editable={!searchBusy}
              style={shared.input}
              onChangeText={setCity}
            />
            <TextInput
              accessibilityLabel="Search state or region"
              placeholder="State / Region"
              placeholderTextColor={colors.muted}
              value={region}
              editable={!searchBusy}
              style={shared.input}
              onChangeText={setRegion}
            />
          </View>
          <TextInput
            accessibilityLabel="Search country"
            placeholder="Country"
            placeholderTextColor={colors.muted}
            value={country}
            editable={!searchBusy}
            style={shared.input}
            onChangeText={setCountry}
          />
          <Action
            label={searchBusy ? 'Searching…' : 'Search shared courses'}
            disabled={searchBusy || !cloud.configured}
            onPress={() => void handleSearch()}
          />
          {!!searchError && (
            <Text accessibilityRole="alert" style={shared.error}>
              {searchError}
            </Text>
          )}
          {!!downloadStatus && (
            <Text style={[styles.statusOk, { color: colors.primary }]}>{downloadStatus}</Text>
          )}

          {results.map((item) => {
            const alreadyDownloaded = downloadedIds.has(item.id);
            const loc = [item.city, item.region, item.country].filter(Boolean).join(', ');
            return (
              <View key={item.id} style={[styles.resultRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.resultTitle, { color: colors.text }]}>{item.name}</Text>
                <Text style={shared.caption}>
                  {item.intendedHoleCount} holes · Rev {item.revision}
                  {loc ? ` · ${loc}` : ''}
                </Text>
                {!!item.locationNote && <Text style={shared.caption}>{item.locationNote}</Text>}
                <Action
                  label={
                    downloadBusyId === item.id
                      ? 'Downloading…'
                      : alreadyDownloaded
                        ? `Update ${item.name}`
                        : `Save ${item.name} for offline play`
                  }
                  variant={alreadyDownloaded ? 'secondary' : 'primary'}
                  compact
                  disabled={locked || downloadBusyId !== null}
                  onPress={() => void handleDownload(item.id)}
                />
              </View>
            );
          })}
        </View>
      )}

      {tab === 'report' && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Report a course correction</Text>
          {!session ? (
            <Text style={shared.body}>
              Sign in above to send a correction note to a course creator.
            </Text>
          ) : (
            <>
              <View style={shared.wrapRow}>
                {sharedDownloaded.length === 0 ? (
                  <Text style={shared.caption}>Download a shared course first to report corrections.</Text>
                ) : (
                  sharedDownloaded.map((course) => (
                    <Chip
                      key={course.id}
                      label={`Report ${course.name}`}
                      selected={reportCourseId === course.id}
                      onPress={() => setReportCourseId(course.id)}
                    />
                  ))
                )}
              </View>
              <TextInput
                accessibilityLabel="Report hole number"
                placeholder="Hole number (optional)"
                placeholderTextColor={colors.muted}
                keyboardType="number-pad"
                value={reportHoleText}
                editable={!reportBusy}
                style={shared.input}
                onChangeText={setReportHoleText}
              />
              <TextInput
                accessibilityLabel="Correction report note"
                placeholder="Describe what changed on the course…"
                placeholderTextColor={colors.muted}
                multiline
                value={reportNote}
                editable={!reportBusy}
                style={[shared.input, styles.multiline]}
                onChangeText={setReportNote}
              />
              <Action
                label={reportBusy ? 'Sending…' : 'Submit correction report'}
                disabled={reportBusy || !cloud.configured}
                onPress={() => void handleSubmitReport()}
              />
              {!!reportStatus && (
                <Text style={[styles.statusOk, { color: colors.primary }]}>{reportStatus}</Text>
              )}
              {!!reportError && (
                <Text accessibilityRole="alert" style={shared.error}>
                  {reportError}
                </Text>
              )}
            </>
          )}
        </View>
      )}

      {tab === 'inbox' && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>Creator correction inbox</Text>
          {!session ? (
            <Text style={shared.body}>Sign in to review correction reports on courses you created.</Text>
          ) : (
            <>
              <Action
                label={inboxBusy ? 'Refreshing…' : 'Refresh inbox'}
                variant="secondary"
                compact
                disabled={inboxBusy || !cloud.configured}
                onPress={() => void handleLoadInbox()}
              />
              {!!inboxError && (
                <Text accessibilityRole="alert" style={shared.error}>
                  {inboxError}
                </Text>
              )}
              {reports.length === 0 ? (
                <Text style={shared.caption}>No correction reports to review.</Text>
              ) : (
                reports.map((report) => (
                  <View key={report.id} style={[styles.resultRow, { borderTopColor: colors.border }]}>
                    <View style={shared.rowBetween}>
                      <Text style={[styles.resultTitle, { color: colors.text }]}>
                        {report.courseName ?? 'Shared course'}
                        {report.holeNumber ? ` · Hole ${report.holeNumber}` : ''}
                      </Text>
                      <Text style={shared.caption}>{report.status.toUpperCase()}</Text>
                    </View>
                    <Text style={shared.body}>{report.note}</Text>
                    {report.status === 'open' && (
                      <Action
                        label={resolvingId === report.id ? 'Resolving…' : `Resolve report ${report.id}`}
                        variant="secondary"
                        compact
                        disabled={resolvingId !== null}
                        onPress={() => void handleResolveReport(report.id)}
                      />
                    )}
                  </View>
                ))
              )}
            </>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  resultRow: { paddingTop: 12, borderTopWidth: 1, gap: 8 },
  resultTitle: { fontSize: 16, fontWeight: '700' },
  statusOk: { fontSize: 13, fontWeight: '700' },
  multiline: { minHeight: 76, textAlignVertical: 'top' },
});
