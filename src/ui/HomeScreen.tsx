import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import {
  computePlayerLifetimeStats,
  DISC_CATEGORIES,
  type PlayerProfile,
} from '../caddy';
import { courseReadiness, sampleCourse, type Course } from '../course';
import { formatRelativePar, type Round } from '../round';
import { Action, makeSharedStyles, useTheme } from './theme';

type Props = {
  activeRound: Round | null;
  courses: Course[];
  finishedRounds: Round[];
  profile: PlayerProfile;
  locked: boolean;
  onUpdateProfile: (updater: (current: PlayerProfile) => PlayerProfile) => void;
  onOpenBag: () => void;
  onResumeRound: () => void;
  onStartRoundForCourse: (course: Course) => void;
  onOpenCaddyBook: (course: Course) => void;
  onGoToCourses: () => void;
  onGoToLeague: () => void;
};

export function HomeScreen({
  activeRound,
  courses,
  finishedRounds,
  profile,
  locked,
  onUpdateProfile,
  onOpenBag,
  onResumeRound,
  onStartRoundForCourse,
  onOpenCaddyBook,
  onGoToCourses,
  onGoToLeague,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [pendingProfileName, setPendingProfileName] = useState('');

  const lifetime = useMemo(
    () => computePlayerLifetimeStats(finishedRounds, profile.displayName),
    [finishedRounds, profile.displayName],
  );

  const featuredCourse = useMemo(() => {
    const completeCustom = courses.find((c) => courseReadiness(c).isComplete);
    return completeCustom ?? sampleCourse;
  }, [courses]);

  const bagCategorySummary = useMemo(() => {
    const parts = DISC_CATEGORIES.map((cat) => {
      const count = profile.bag.filter((d) => d.category === cat.value).length;
      if (count === 0) return null;
      return `${count} ${cat.label}${count === 1 ? '' : 's'}`;
    }).filter((part): part is string => part !== null);
    return parts.join(' · ');
  }, [profile.bag]);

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
                  ? activeRound.randomLayoutCode
                    ? `RANDOM #${activeRound.randomLayoutCode}${activeRound.layoutLocked ? ' 🔒' : ''}`
                    : activeRound.layoutLocked
                      ? 'RANDOM LOCKED 🔒'
                      : 'RANDOMIZED'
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

      {/* Player Profile & Stats */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>PLAYER PROFILE</Text>
        <Text style={shared.sectionTitle}>
          {profile.displayName.trim() ? `Welcome back, ${profile.displayName.trim()}` : 'Set up your golfer profile'}
        </Text>
        {profile.displayName.trim() ? (
          <Text style={shared.caption}>
            Locked on Home to prevent accidental edits · Change in ⚙ Settings.
          </Text>
        ) : (
          <View style={shared.row}>
            <TextInput
              accessibilityLabel="Player profile name"
              placeholder="Your name (auto-fills on new rounds)"
              placeholderTextColor={colors.muted}
              value={pendingProfileName}
              editable={!locked}
              autoCapitalize="words"
              returnKeyType="done"
              style={shared.input}
              onChangeText={setPendingProfileName}
              onSubmitEditing={() => {
                const cleaned = pendingProfileName.trim();
                if (!cleaned) return;
                onUpdateProfile((current) => ({ ...current, displayName: cleaned }));
                setPendingProfileName('');
              }}
            />
            <Action
              label="Save"
              accessibilityLabel="Save player profile name"
              compact
              disabled={locked || !pendingProfileName.trim()}
              onPress={() => {
                const cleaned = pendingProfileName.trim();
                if (!cleaned) return;
                onUpdateProfile((current) => ({ ...current, displayName: cleaned }));
                setPendingProfileName('');
              }}
            />
          </View>
        )}

        <View style={styles.statGrid}>
          <View style={[styles.statTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.statVal, { color: colors.text }]}>{lifetime.roundsPlayed}</Text>
            <Text style={shared.caption}>Rounds</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.statVal, { color: colors.birdieText }]}>{lifetime.birdies}</Text>
            <Text style={shared.caption}>Birdies</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.statVal, { color: colors.accentSoftText }]}>
              {lifetime.aces > 0 ? lifetime.aces : lifetime.eaglesOrBetter}
            </Text>
            <Text style={shared.caption}>{lifetime.aces > 0 ? 'Aces' : 'Eagles+'}</Text>
          </View>
          <View style={[styles.statTile, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text style={[styles.statVal, { color: colors.primary }]}>
              {lifetime.bestRelative !== null ? formatRelativePar(lifetime.bestRelative) : '—'}
            </Text>
            <Text style={shared.caption}>Best</Text>
          </View>
        </View>
      </View>

      {/* My Disc Bag summary */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.eyebrow}>MY DISC BAG</Text>
            <Text style={shared.sectionTitle}>My Disc Bag ({profile.bag.length})</Text>
            <Text style={shared.caption}>
              {profile.bag.length === 0
                ? 'Add your putters, mids, fairways, and drivers for your Caddy Book.'
                : bagCategorySummary}
            </Text>
          </View>
          <Action
            label={profile.bag.length === 0 ? 'Set up bag' : 'Manage bag'}
            accessibilityLabel="Manage disc bag"
            variant="secondary"
            compact
            disabled={locked}
            onPress={onOpenBag}
          />
        </View>

        {profile.bag.length > 0 && (
          <View style={styles.bagPreviewRow}>
            {profile.bag.slice(0, 12).map((disc) => (
              <View
                key={disc.id}
                style={[
                  styles.bagPreviewDot,
                  { backgroundColor: disc.color, borderColor: colors.border },
                ]}
              />
            ))}
            {profile.bag.length > 12 && (
              <Text style={shared.caption}>+{profile.bag.length - 12} more</Text>
            )}
          </View>
        )}
      </View>

      {/* Quick Actions */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Quick play &amp; planning</Text>
        <Text style={shared.caption}>Jump straight into {featuredCourse.name} or open your courses &amp; league.</Text>
        <View style={shared.row}>
          <View style={shared.flex}>
            <Action
              label={`Play ${featuredCourse.name}`}
              disabled={locked}
              onPress={() => onStartRoundForCourse(featuredCourse)}
            />
          </View>
          <Action
            label="Caddy book"
            accessibilityLabel={`Open Caddy book for ${featuredCourse.name}`}
            variant="secondary"
            compact
            disabled={locked}
            onPress={() => onOpenCaddyBook(featuredCourse)}
          />
        </View>
        <View style={shared.row}>
          <View style={shared.flex}>
            <Action
              label="All courses"
              variant="ghost"
              compact
              disabled={locked}
              onPress={onGoToCourses}
            />
          </View>
          <View style={shared.flex}>
            <Action
              label="League night"
              variant="ghost"
              compact
              disabled={locked}
              onPress={onGoToLeague}
            />
          </View>
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  heroHoleBadge: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statGrid: { flexDirection: 'row', gap: 8 },
  statTile: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    gap: 2,
  },
  statVal: { fontSize: 19, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bagPreviewRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  bagPreviewDot: { width: 12, height: 12, borderRadius: 999, borderWidth: 1 },
});
