import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CloudClient } from '../cloud';
import type { PersonalSyncMeta, PersonalSyncResult } from '../personalSync';
import {
  applyScorecardPreset,
  detectScorecardPreset,
  formatScorecardLayoutSummary,
  SCORECARD_LAYOUT_PRESETS,
  type ScorecardLayoutPrefs,
} from '../scorecardLayout';
import type { AuthSession } from '../secureSession';
import { ScorecardLayoutModal } from './ScorecardLayoutModal';
import {
  Action,
  Chip,
  COLOR_THEMES,
  makeSharedStyles,
  SegmentedControl,
  useTheme,
  type ColorThemeId,
  type ThemePreference,
} from './theme';

type Props = {
  cloud: CloudClient;
  session: AuthSession | null;
  personalSyncConfigured: boolean;
  personalSyncMeta: PersonalSyncMeta | null;
  locked: boolean;
  courseCount: number;
  layoutCount: number;
  finishedRoundCount: number;
  discCount: number;
  caddyNoteCount: number;
  playerDisplayName: string;
  scorecardLayout: ScorecardLayoutPrefs;
  onUpdateDisplayName: (nextName: string) => void;
  onUpdateScorecardLayout: (next: ScorecardLayoutPrefs) => void;
  onOpenBag: () => void;
  onSelectThemeMode: (mode: ThemePreference) => void;
  onSelectColorTheme: (id: ColorThemeId) => void;
  onSessionChange: (session: AuthSession | null) => Promise<void>;
  onSyncPersonalBackup: () => Promise<PersonalSyncResult>;
  onDeleteCloudAccount?: () => Promise<void>;
  onBack: () => void;
};

export function SettingsScreen({
  cloud,
  session,
  personalSyncConfigured,
  personalSyncMeta,
  locked,
  courseCount,
  layoutCount,
  finishedRoundCount,
  discCount,
  caddyNoteCount,
  playerDisplayName,
  scorecardLayout,
  onUpdateDisplayName,
  onUpdateScorecardLayout,
  onOpenBag,
  onSelectThemeMode,
  onSelectColorTheme,
  onSessionChange,
  onSyncPersonalBackup,
  onDeleteCloudAccount,
  onBack,
}: Props) {
  const { colors, preference, colorTheme } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [email, setEmail] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');
  const [profileNameDraft, setProfileNameDraft] = useState(playerDisplayName);
  const [profileSavedNotice, setProfileSavedNotice] = useState('');
  const [showLayoutModal, setShowLayoutModal] = useState(false);

  const activeLayoutPreset = detectScorecardPreset(scorecardLayout);

  function handleSaveProfileName() {
    const cleaned = profileNameDraft.trim();
    onUpdateDisplayName(cleaned);
    setProfileNameDraft(cleaned);
    setProfileSavedNotice(
      cleaned ? `Saved player name "${cleaned}".` : 'Cleared player name.',
    );
  }

  async function handlePersonalSync() {
    setSyncBusy(true);
    setSyncError('');
    setSyncMessage('');
    try {
      const result = await onSyncPersonalBackup();
      setSyncMessage(result.summary);
    } catch (error) {
      setSyncError((error as Error).message);
    } finally {
      setSyncBusy(false);
    }
  }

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
    setConfirmDeleteAccount(false);
    try {
      if (session) await cloud.signOut(session);
      await onSessionChange(null);
      setAuthMessage('Signed out. Your local courses, layouts, and rounds remain on this device.');
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleDeleteAccount() {
    if (!onDeleteCloudAccount) return;
    setAuthBusy(true);
    setAuthError('');
    setAuthMessage('');
    try {
      await onDeleteCloudAccount();
      setConfirmDeleteAccount(false);
      setSyncMessage('');
      setAuthMessage(
        'Cloud account and cloud backup permanently deleted. Your local offline data on this device remains intact.',
      );
    } catch (error) {
      setAuthError((error as Error).message);
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <>
      <View style={shared.rowBetween}>
        <Text style={shared.title}>Settings</Text>
        <Action label="Done" variant="secondary" compact disabled={locked} onPress={onBack} />
      </View>

      {/* Player Profile Name */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>PLAYER PROFILE</Text>
        <Text style={shared.sectionTitle}>Player display name</Text>
        <Text style={shared.caption}>
          Auto-fills on new rounds and matches your Caddy Book stats &amp; personal handicaps.
        </Text>
        <View style={shared.row}>
          <TextInput
            accessibilityLabel="Settings player profile name"
            placeholder="Your name"
            placeholderTextColor={colors.muted}
            value={profileNameDraft}
            editable={!locked}
            autoCapitalize="words"
            returnKeyType="done"
            style={shared.input}
            onChangeText={(text) => {
              setProfileNameDraft(text);
              setProfileSavedNotice('');
            }}
            onSubmitEditing={handleSaveProfileName}
          />
          <Action
            label="Save"
            accessibilityLabel="Save settings player name"
            compact
            disabled={locked || profileNameDraft.trim() === playerDisplayName.trim()}
            onPress={handleSaveProfileName}
          />
        </View>
        {!!profileSavedNotice && (
          <Text style={[shared.caption, { color: colors.primary }]}>{profileSavedNotice}</Text>
        )}
        <View style={[styles.profileDivider, { borderTopColor: colors.border }]} />
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.sectionTitle}>My Disc Bag ({discCount})</Text>
            <Text style={shared.caption}>
              Add, edit, or remove discs safely in your dedicated bag screen.
            </Text>
          </View>
          <Action
            label="Manage bag"
            accessibilityLabel="Manage disc bag from settings"
            variant="secondary"
            compact
            disabled={locked}
            onPress={onOpenBag}
          />
        </View>
      </View>

      {/* Scorecard Layout Customization */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>SCORECARD</Text>
            <Text style={shared.sectionTitle}>Scoring screen layout</Text>
          </View>
          <Action
            label="Customize"
            accessibilityLabel="Customize scorecard layout from settings"
            variant="secondary"
            compact
            disabled={locked}
            onPress={() => setShowLayoutModal(true)}
          />
        </View>
        <Text style={shared.caption}>{formatScorecardLayoutSummary(scorecardLayout)}</Text>
        <View style={shared.wrapRow}>
          {SCORECARD_LAYOUT_PRESETS.map((preset) => (
            <Chip
              key={preset.id}
              label={preset.label}
              accessibilityLabel={`Settings layout preset ${preset.label}`}
              selected={activeLayoutPreset === preset.id}
              disabled={locked}
              onPress={() => onUpdateScorecardLayout(applyScorecardPreset(preset.id))}
            />
          ))}
        </View>
      </View>

      {/* Appearance & Color Themes */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>APPEARANCE</Text>
        <Text style={shared.sectionTitle}>Theme &amp; colors</Text>
        <SegmentedControl<ThemePreference>
          options={[
            { value: 'system', label: 'Auto' },
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
          ]}
          value={preference}
          disabled={locked}
          onChange={onSelectThemeMode}
        />

        <Text style={shared.caption}>Color palette</Text>
        <View style={shared.wrapRow}>
          {COLOR_THEMES.map((item) => {
            const selected = item.id === colorTheme;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Color theme ${item.name}`}
                accessibilityState={{ selected }}
                disabled={locked}
                onPress={() => onSelectColorTheme(item.id)}
                style={[
                  styles.swatchPill,
                  {
                    backgroundColor: selected ? colors.secondaryBg : colors.surfaceAlt,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <View style={[styles.swatchDot, { backgroundColor: item.swatch }]} />
                <Text
                  style={[
                    styles.swatchText,
                    { color: selected ? colors.primary : colors.text },
                  ]}
                >
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Account Management */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>ACCOUNT</Text>
        <Text style={shared.sectionTitle}>HyzerCaddy Cloud</Text>
        {!cloud.configured && (
          <View style={shared.noteBox}>
            <Text style={shared.noteTitle}>CLOUD NOT CONFIGURED</Text>
            <Text style={shared.noteText}>
              Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to enable cloud sign-in
              and shared course publishing. Offline play works without it.
            </Text>
          </View>
        )}

        {session ? (
          <>
            <View
              style={[
                styles.signedInBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={[styles.statusDot, { backgroundColor: colors.primary }]} />
              <View style={shared.flex}>
                <Text style={[styles.signedInEmail, { color: colors.text }]}>
                  Signed in as {session.user.email}
                </Text>
                <Text style={shared.caption}>
                  Can publish shared courses, back up personal data across devices, and submit
                  correction reports.
                </Text>
              </View>
            </View>
            <Action
              label={authBusy ? 'Signing out…' : 'Sign out'}
              variant="secondary"
              compact
              disabled={locked || authBusy}
              onPress={() => void handleSignOut()}
            />
            {onDeleteCloudAccount &&
              cloud.configured &&
              (!confirmDeleteAccount ? (
                <Action
                  label="Delete cloud account"
                  accessibilityLabel="Delete cloud account"
                  variant="ghost"
                  compact
                  disabled={locked || authBusy}
                  onPress={() => {
                    setAuthError('');
                    setConfirmDeleteAccount(true);
                  }}
                />
              ) : (
                <View style={shared.errorBox}>
                  <Text style={shared.error}>
                    Permanently delete your HyzerCaddy Cloud login, Personal Cloud Backup, and
                    published shared courses? Your local offline data on this phone stays untouched.
                  </Text>
                  <View style={shared.row}>
                    <View style={shared.flex}>
                      <Action
                        label={authBusy ? 'Deleting…' : 'Confirm delete account'}
                        accessibilityLabel="Confirm delete cloud account"
                        variant="danger"
                        compact
                        disabled={locked || authBusy}
                        onPress={() => void handleDeleteAccount()}
                      />
                    </View>
                    <Action
                      label="Cancel"
                      accessibilityLabel="Cancel delete cloud account"
                      variant="secondary"
                      compact
                      disabled={locked || authBusy}
                      onPress={() => setConfirmDeleteAccount(false)}
                    />
                  </View>
                </View>
              ))}
          </>
        ) : (
          <>
            <Text style={shared.caption}>
              Sign in with a one-time email code to publish shared courses, back up and sync your
              personal data across phones, or report course errors. Guest play works fully offline.
            </Text>
            <TextInput
              accessibilityLabel="Account email"
              placeholder="you@example.com"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              editable={!locked && !authBusy}
              style={shared.input}
              onChangeText={setEmail}
            />
            <Action
              label={authBusy ? 'Sending…' : otpSent ? 'Resend sign-in code' : 'Send sign-in code'}
              compact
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
                  style={shared.input}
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

        {!!authMessage && <Text style={shared.caption}>{authMessage}</Text>}
        {!!authError && (
          <Text accessibilityRole="alert" style={shared.error}>
            {authError}
          </Text>
        )}
      </View>

      {/* Personal Cloud Backup & Cross-Device Sync */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>CLOUD BACKUP &amp; SYNC</Text>
        <Text style={shared.sectionTitle}>Sync personal data across devices</Text>
        <Text style={shared.caption}>
          Safely merges your Disc Bag, Personal Caddy Book, Courses, Layouts, Finished Rounds,
          Scorecard Layout, Theme, and League records across phones without overwriting either
          device’s data.
        </Text>

        {personalSyncMeta && (
          <View
            style={[
              styles.syncMetaBox,
              { backgroundColor: colors.birdieBg, borderColor: colors.birdieBorder },
            ]}
          >
            <Text style={[styles.syncMetaText, { color: colors.birdieText }]}>
              Last synced Rev {personalSyncMeta.revision} ·{' '}
              {new Date(personalSyncMeta.lastSyncedAt).toLocaleString()}
            </Text>
          </View>
        )}

        {session ? (
          <Action
            label={syncBusy ? 'Syncing…' : 'Sync & back up now'}
            accessibilityLabel="Sync and back up personal data"
            disabled={locked || syncBusy || !personalSyncConfigured}
            onPress={() => void handlePersonalSync()}
          />
        ) : (
          <Text style={shared.caption}>
            Sign in above to back up and merge your data across devices.
          </Text>
        )}

        {!!syncMessage && (
          <Text accessibilityLiveRegion="polite" style={[styles.syncSuccess, { color: colors.primary }]}>
            {syncMessage}
          </Text>
        )}
        {!!syncError && (
          <Text accessibilityRole="alert" style={shared.error}>
            {syncError}
          </Text>
        )}
      </View>

      {/* Device Data & App Info */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>DEVICE DATA &amp; ABOUT</Text>
        <Text style={shared.sectionTitle}>Saved on this device</Text>
        <View style={styles.summaryGrid}>
          <View style={[styles.summaryTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.summaryVal, { color: colors.text }]}>{courseCount}</Text>
            <Text style={shared.caption}>Courses</Text>
          </View>
          <View style={[styles.summaryTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.summaryVal, { color: colors.text }]}>{layoutCount}</Text>
            <Text style={shared.caption}>Layouts</Text>
          </View>
          <View style={[styles.summaryTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.summaryVal, { color: colors.text }]}>{finishedRoundCount}</Text>
            <Text style={shared.caption}>Rounds</Text>
          </View>
          <View style={[styles.summaryTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.summaryVal, { color: colors.text }]}>{discCount}</Text>
            <Text style={shared.caption}>Discs</Text>
          </View>
        </View>
        <Text style={shared.caption}>
          {caddyNoteCount} saved caddy {caddyNoteCount === 1 ? 'note' : 'notes'} · HyzerCaddy v0.1.0
        </Text>
        <View style={shared.wrapRow}>
          <Chip
            label="Privacy Policy"
            accessibilityLabel="Open HyzerCaddy Privacy Policy"
            disabled={locked}
            onPress={() =>
              void Linking.openURL('https://jarendamm.github.io/hyzercaddy/privacy.html').catch(
                () => undefined,
              )
            }
          />
          <Chip
            label="Data & Account Deletion"
            accessibilityLabel="Open Account Deletion instructions"
            disabled={locked}
            onPress={() =>
              void Linking.openURL(
                'https://jarendamm.github.io/hyzercaddy/account-deletion.html',
              ).catch(() => undefined)
            }
          />
        </View>
      </View>

      <ScorecardLayoutModal
        visible={showLayoutModal}
        prefs={scorecardLayout}
        locked={locked}
        onChange={onUpdateScorecardLayout}
        onClose={() => setShowLayoutModal(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  swatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  swatchDot: { width: 14, height: 14, borderRadius: 999 },
  swatchText: { fontSize: 13, fontWeight: '700' },
  signedInBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusDot: { width: 10, height: 10, borderRadius: 999 },
  signedInEmail: { fontSize: 14, fontWeight: '700' },
  summaryGrid: { flexDirection: 'row', gap: 8 },
  summaryTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  summaryVal: { fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  syncMetaBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  syncMetaText: { fontSize: 12, fontWeight: '700' },
  syncSuccess: { fontSize: 13, fontWeight: '700' },
  profileDivider: { borderTopWidth: 1, marginTop: 4, paddingTop: 2 },
});
