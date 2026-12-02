import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import type { CloudClient, CourseReport, SharedCourseSummary } from '../cloud';
import type { Course } from '../course';
import type { AuthSession } from '../secureSession';
import { Action, Chip, colors, sharedStyles } from './theme';

type Tab = 'discover' | 'report' | 'inbox';

type Props = {
  cloud: CloudClient;
  session: AuthSession | null;
  downloadedCourses: Course[];
  locked: boolean;
  onSessionChange: (session: AuthSession | null) => Promise<void>;
  onDownloadCourse: (courseId: string) => Promise<{ course: Course; layoutsNeedingRepair: number }>;
  onBack: () => void;
};

export function CloudScreen({
  cloud,
  session,
  downloadedCourses,
  locked,
  onSessionChange,
  onDownloadCourse,
  onBack,
}: Props) {
  const [tab, setTab] = useState<Tab>('discover');

  // Auth state
  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');

  // Discover state
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [region, setRegion] = useState('');
  const [country, setCountry] = useState('');
  const [results, setResults] = useState<SharedCourseSummary[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [downloadBusyId, setDownloadBusyId] = useState<string | null>(null);
  const [downloadStatus, setDownloadStatus] = useState('');

  // Report state
  const [reportCourseId, setReportCourseId] = useState<string>('');
  const [reportHoleText, setReportHoleText] = useState('');
  const [reportNote, setReportNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportStatus, setReportStatus] = useState('');
  const [reportError, setReportError] = useState('');

  // Creator Inbox state
  const [reports, setReports] = useState<CourseReport[]>([]);
  const [inboxBusy, setInboxBusy] = useState(false);
  const [inboxError, setInboxError] = useState('');
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const sharedDownloaded = downloadedCourses.filter((c) => c.origin === 'shared');
  const downloadedIds = new Set(downloadedCourses.map((c) => c.id));

  async function handleRequestOtp() {
    setAuthBusy(true);
    setAuthError('');
    setAuthMessage('');
    try {
      await cloud.requestEmailOtp(email);
      setOtpSent(true);
      setAuthMessage('Check your email for the one-time sign-in code.');
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtp() {
    setAuthBusy(true);
    setAuthError('');
    setAuthMessage('');
    try {
      const nextSession = await cloud.verifyEmailOtp(email, otpCode);
      await onSessionChange(nextSession);
      setOtpSent(false);
      setOtpCode('');
      setAuthMessage('');
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    setAuthBusy(true);
    setAuthError('');
    try {
      if (session) {
        await cloud.signOut(session);
      }
      await onSessionChange(null);
      setReports([]);
      setAuthMessage('Signed out. Your local courses, layouts, and rounds remain on this device.');
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSearch() {
    setSearchBusy(true);
    setSearchError('');
    setDownloadStatus('');
    try {
      const found = await cloud.searchSharedCourses({ query, city, region, country });
      setResults(found);
      if (found.length === 0) {
        setDownloadStatus('No matching shared courses found.');
      }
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
      const { course, layoutsNeedingRepair } = await onDownloadCourse(courseId);
      setDownloadStatus(
        layoutsNeedingRepair > 0
          ? `Saved ${course.name} (Rev ${course.revision}) for offline play. ${layoutsNeedingRepair} personal ${layoutsNeedingRepair === 1 ? 'layout needs' : 'layouts need'} repair.`
          : `Saved ${course.name} (Rev ${course.revision}) for full offline play.`,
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
      <View style={sharedStyles.hero}>
        <Text style={sharedStyles.heroTag}>SHARED COURSES &amp; ACCOUNT</Text>
        <Text style={sharedStyles.heroTitle}>Find &amp; share courses</Text>
        <Text style={sharedStyles.heroBody}>
          Download courses for offline play as a guest. Sign in with an emailed code to publish courses or report corrections.
        </Text>
      </View>

      {!cloud.configured && (
        <View style={sharedStyles.noteBox}>
          <Text style={sharedStyles.noteTitle}>CLOUD NOT CONFIGURED YET</Text>
          <Text style={sharedStyles.noteText}>
            Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in .env to connect Supabase. All local courses, layouts, randomization, and rounds work completely offline.
          </Text>
        </View>
      )}

      {/* Account Card */}
      <View style={sharedStyles.card}>
        <Text style={sharedStyles.sectionTitle}>Account</Text>
        {session ? (
          <>
            <Text style={sharedStyles.body}>Signed in as {session.user.email}</Text>
            <Text style={sharedStyles.caption}>
              Tokens are stored securely on this device. Signing out never deletes local rounds or layouts.
            </Text>
            <Action
              label={authBusy ? 'Signing out…' : 'Sign out'}
              variant="secondary"
              disabled={locked || authBusy}
              onPress={() => void handleSignOut()}
            />
          </>
        ) : (
          <>
            <Text style={sharedStyles.caption}>
              No password needed. Enter your email to receive a one-time code.
            </Text>
            <TextInput
              accessibilityLabel="Account email"
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              editable={!locked && !authBusy}
              style={sharedStyles.input}
              onChangeText={setEmail}
            />
            <Action
              label={authBusy ? 'Sending…' : otpSent ? 'Resend sign-in code' : 'Send sign-in code'}
              disabled={locked || authBusy || !cloud.configured}
              onPress={() => void handleRequestOtp()}
            />
            {otpSent && (
              <>
                <TextInput
                  accessibilityLabel="One-time sign-in code"
                  placeholder="Enter email code"
                  placeholderTextColor={colors.muted}
                  keyboardType="number-pad"
                  value={otpCode}
                  editable={!locked && !authBusy}
                  style={sharedStyles.input}
                  onChangeText={setOtpCode}
                />
                <Action
                  label={authBusy ? 'Verifying…' : 'Verify & sign in'}
                  variant="amber"
                  disabled={locked || authBusy}
                  onPress={() => void handleVerifyOtp()}
                />
              </>
            )}
          </>
        )}
        {!!authMessage && <Text style={sharedStyles.caption}>{authMessage}</Text>}
        {!!authError && (
          <Text accessibilityRole="alert" style={sharedStyles.error}>
            {authError}
          </Text>
        )}
      </View>

      {/* Cloud Tabs */}
      <View style={sharedStyles.wrapRow}>
        <Chip label="Discover courses" selected={tab === 'discover'} onPress={() => setTab('discover')} />
        <Chip label="Report error" selected={tab === 'report'} onPress={() => setTab('report')} />
        <Chip
          label="Creator inbox"
          selected={tab === 'inbox'}
          onPress={() => {
            setTab('inbox');
            if (session) void handleLoadInbox();
          }}
        />
      </View>

      {tab === 'discover' && (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Search shared courses</Text>
          <TextInput
            accessibilityLabel="Search course name"
            placeholder="Course name or park"
            placeholderTextColor={colors.muted}
            value={query}
            editable={!searchBusy}
            style={sharedStyles.input}
            onChangeText={setQuery}
          />
          <View style={sharedStyles.row}>
            <TextInput
              accessibilityLabel="Search city"
              placeholder="City"
              placeholderTextColor={colors.muted}
              value={city}
              editable={!searchBusy}
              style={sharedStyles.input}
              onChangeText={setCity}
            />
            <TextInput
              accessibilityLabel="Search state or region"
              placeholder="State / Region"
              placeholderTextColor={colors.muted}
              value={region}
              editable={!searchBusy}
              style={sharedStyles.input}
              onChangeText={setRegion}
            />
          </View>
          <TextInput
            accessibilityLabel="Search country"
            placeholder="Country"
            placeholderTextColor={colors.muted}
            value={country}
            editable={!searchBusy}
            style={sharedStyles.input}
            onChangeText={setCountry}
          />
          <Action
            label={searchBusy ? 'Searching…' : 'Search shared courses'}
            disabled={searchBusy || !cloud.configured}
            onPress={() => void handleSearch()}
          />
          {!!searchError && (
            <Text accessibilityRole="alert" style={sharedStyles.error}>
              {searchError}
            </Text>
          )}
          {!!downloadStatus && <Text style={styles.statusOk}>{downloadStatus}</Text>}

          {results.map((item) => {
            const alreadyDownloaded = downloadedIds.has(item.id);
            const loc = [item.city, item.region, item.country].filter(Boolean).join(', ');
            return (
              <View key={item.id} style={styles.resultRow}>
                <Text style={styles.resultTitle}>{item.name}</Text>
                <Text style={sharedStyles.caption}>
                  {item.intendedHoleCount} holes · Rev {item.revision}
                  {loc ? ` · ${loc}` : ''}
                </Text>
                {!!item.locationNote && <Text style={sharedStyles.caption}>{item.locationNote}</Text>}
                <Action
                  label={
                    downloadBusyId === item.id
                      ? 'Downloading…'
                      : alreadyDownloaded
                        ? `Update ${item.name}`
                        : `Save ${item.name} for offline play`
                  }
                  variant={alreadyDownloaded ? 'secondary' : 'primary'}
                  disabled={locked || downloadBusyId !== null}
                  onPress={() => void handleDownload(item.id)}
                />
              </View>
            );
          })}
        </View>
      )}

      {tab === 'report' && (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Report a course correction</Text>
          {!session ? (
            <Text style={sharedStyles.body}>
              Sign in above to send a correction note to a course creator. Reports never directly edit course data.
            </Text>
          ) : (
            <>
              <Text style={sharedStyles.caption}>
                Select a downloaded shared course to report an outdated tee, basket, par, or hole note.
              </Text>
              <View style={sharedStyles.wrapRow}>
                {sharedDownloaded.length === 0 ? (
                  <Text style={sharedStyles.caption}>
                    Download a shared course first to report corrections against it.
                  </Text>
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
                style={sharedStyles.input}
                onChangeText={setReportHoleText}
              />
              <TextInput
                accessibilityLabel="Correction report note"
                placeholder="Describe what changed on the course…"
                placeholderTextColor={colors.muted}
                multiline
                value={reportNote}
                editable={!reportBusy}
                style={[sharedStyles.input, styles.multiline]}
                onChangeText={setReportNote}
              />
              <Action
                label={reportBusy ? 'Sending…' : 'Submit correction report'}
                disabled={reportBusy || !cloud.configured}
                onPress={() => void handleSubmitReport()}
              />
              {!!reportStatus && <Text style={styles.statusOk}>{reportStatus}</Text>}
              {!!reportError && (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {reportError}
                </Text>
              )}
            </>
          )}
        </View>
      )}

      {tab === 'inbox' && (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.sectionTitle}>Creator correction inbox</Text>
          {!session ? (
            <Text style={sharedStyles.body}>
              Sign in to review correction reports on courses you created.
            </Text>
          ) : (
            <>
              <Action
                label={inboxBusy ? 'Refreshing…' : 'Refresh inbox'}
                variant="secondary"
                disabled={inboxBusy || !cloud.configured}
                onPress={() => void handleLoadInbox()}
              />
              {!!inboxError && (
                <Text accessibilityRole="alert" style={sharedStyles.error}>
                  {inboxError}
                </Text>
              )}
              {reports.length === 0 ? (
                <Text style={sharedStyles.caption}>No correction reports to review.</Text>
              ) : (
                reports.map((report) => (
                  <View key={report.id} style={styles.resultRow}>
                    <View style={sharedStyles.rowBetween}>
                      <Text style={styles.resultTitle}>
                        {report.courseName ?? 'Shared course'}
                        {report.holeNumber ? ` · Hole ${report.holeNumber}` : ''}
                      </Text>
                      <Text style={sharedStyles.caption}>{report.status.toUpperCase()}</Text>
                    </View>
                    <Text style={sharedStyles.body}>{report.note}</Text>
                    {report.status === 'open' && (
                      <Action
                        label={resolvingId === report.id ? 'Resolving…' : `Resolve report ${report.id}`}
                        variant="secondary"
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

      <Action label="Back to home" variant="secondary" disabled={locked} onPress={onBack} />
    </>
  );
}

const styles = StyleSheet.create({
  resultRow: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.cream,
    gap: 8,
  },
  resultTitle: { fontSize: 17, fontWeight: '700', color: colors.forest },
  statusOk: { fontSize: 13, fontWeight: '700', color: colors.leaf },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
});
