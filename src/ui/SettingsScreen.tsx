import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { CloudClient } from '../cloud';
import type { AuthSession } from '../secureSession';
import {
  Action,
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
  locked: boolean;
  courseCount: number;
  layoutCount: number;
  finishedRoundCount: number;
  discCount: number;
  onSelectThemeMode: (mode: ThemePreference) => void;
  onSelectColorTheme: (id: ColorThemeId) => void;
  onSessionChange: (session: AuthSession | null) => Promise<void>;
  onBack: () => void;
};

export function SettingsScreen({
  cloud,
  session,
  locked,
  courseCount,
  layoutCount,
  finishedRoundCount,
  discCount,
  onSelectThemeMode,
  onSelectColorTheme,
  onSessionChange,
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
      if (session) await cloud.signOut(session);
      await onSessionChange(null);
      setAuthMessage('Signed out. Your local courses, layouts, and rounds remain on this device.');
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
                  Can publish shared courses, update your courses, and submit correction reports.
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
          </>
        ) : (
          <>
            <Text style={shared.caption}>
              Sign in with a one-time email code to publish shared courses or report course errors.
              Guest play and your Disc Bag / Caddy Book work fully offline.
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
        <Text style={shared.caption}>HyzerCaddy v0.1.0 · Offline-first disc golf scorecard</Text>
      </View>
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
});
