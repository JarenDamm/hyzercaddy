import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  computePlayerLifetimeStats,
  DISC_CATEGORIES,
  DISC_COLORS,
  formatFlightNumbers,
  parseFlightNumber,
  type Disc,
  type DiscCategory,
  type PlayerProfile,
} from '../caddy';
import { courseReadiness, sampleCourse, type Course } from '../course';
import { formatRelativePar, type Round } from '../round';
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
  activeRound: Round | null;
  courses: Course[];
  finishedRounds: Round[];
  profile: PlayerProfile;
  locked: boolean;
  newId: () => string;
  onUpdateProfile: (updater: (current: PlayerProfile) => PlayerProfile) => void;
  onRemoveDisc: (discId: string) => void;
  onSelectThemeMode: (mode: ThemePreference) => void;
  onSelectColorTheme: (id: ColorThemeId) => void;
  onResumeRound: () => void;
  onStartRoundForCourse: (course: Course) => void;
  onOpenCaddyBook: (course: Course) => void;
  onGoToCourses: () => void;
  onGoToLeague: () => void;
};

type DiscDraft = {
  id: string | null;
  name: string;
  brand: string;
  category: DiscCategory;
  speed: string;
  glide: string;
  turn: string;
  fade: string;
  color: string;
};

function emptyDiscDraft(): DiscDraft {
  return {
    id: null,
    name: '',
    brand: '',
    category: 'fairway',
    speed: '',
    glide: '',
    turn: '',
    fade: '',
    color: DISC_COLORS[4]!.hex,
  };
}

export function HomeScreen({
  activeRound,
  courses,
  finishedRounds,
  profile,
  locked,
  newId,
  onUpdateProfile,
  onRemoveDisc,
  onSelectThemeMode,
  onSelectColorTheme,
  onResumeRound,
  onStartRoundForCourse,
  onOpenCaddyBook,
  onGoToCourses,
  onGoToLeague,
}: Props) {
  const { colors, preference, colorTheme } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [discEditor, setDiscEditor] = useState<DiscDraft | null>(null);
  const [discError, setDiscError] = useState('');

  const lifetime = useMemo(
    () => computePlayerLifetimeStats(finishedRounds, profile.displayName),
    [finishedRounds, profile.displayName],
  );

  const featuredCourse = useMemo(() => {
    const completeCustom = courses.find((c) => courseReadiness(c).isComplete);
    return completeCustom ?? sampleCourse;
  }, [courses]);

  const groupedBag = useMemo(() => {
    return DISC_CATEGORIES.map((cat) => ({
      ...cat,
      discs: profile.bag.filter((d) => d.category === cat.value),
    })).filter((group) => group.discs.length > 0);
  }, [profile.bag]);

  function openEditDisc(disc: Disc) {
    setDiscError('');
    setDiscEditor({
      id: disc.id,
      name: disc.name,
      brand: disc.brand,
      category: disc.category,
      speed: disc.speed === null ? '' : String(disc.speed),
      glide: disc.glide === null ? '' : String(disc.glide),
      turn: disc.turn === null ? '' : String(disc.turn),
      fade: disc.fade === null ? '' : String(disc.fade),
      color: disc.color,
    });
  }

  function handleSaveDisc() {
    if (!discEditor) return;
    const name = discEditor.name.trim();
    if (!name) {
      setDiscError('Enter a disc name or mold (e.g. Destroyer, Zone, Buzzz).');
      return;
    }
    const nextDisc: Disc = {
      id: discEditor.id ?? newId(),
      name,
      brand: discEditor.brand.trim(),
      category: discEditor.category,
      speed: parseFlightNumber(discEditor.speed),
      glide: parseFlightNumber(discEditor.glide),
      turn: parseFlightNumber(discEditor.turn),
      fade: parseFlightNumber(discEditor.fade),
      color: discEditor.color,
    };
    onUpdateProfile((current) => ({
      ...current,
      bag: discEditor.id
        ? current.bag.map((d) => (d.id === discEditor.id ? nextDisc : d))
        : [...current.bag, nextDisc],
    }));
    setDiscEditor(null);
    setDiscError('');
  }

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

      {/* Player Profile & Stats */}
      <View style={shared.card}>
        <Text style={shared.eyebrow}>PLAYER PROFILE</Text>
        <Text style={shared.sectionTitle}>
          {profile.displayName.trim() ? `Welcome back, ${profile.displayName.trim()}` : 'Set up your golfer profile'}
        </Text>
        <TextInput
          accessibilityLabel="Player profile name"
          placeholder="Your name (auto-fills on new rounds)"
          placeholderTextColor={colors.muted}
          value={profile.displayName}
          editable={!locked}
          autoCapitalize="words"
          style={shared.input}
          onChangeText={(displayName) =>
            onUpdateProfile((current) => ({ ...current, displayName }))
          }
        />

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

      {/* My Disc Bag */}
      <View style={shared.card}>
        <View style={shared.rowBetween}>
          <View style={shared.flex}>
            <Text style={shared.sectionTitle}>My Disc Bag ({profile.bag.length})</Text>
            <Text style={shared.caption}>
              Add discs here, then pick which ones you throw on each hole in your Caddy Book.
            </Text>
          </View>
          {!discEditor && (
            <Action
              label="+ Add disc"
              variant="secondary"
              compact
              disabled={locked}
              onPress={() => {
                setDiscError('');
                setDiscEditor(emptyDiscDraft());
              }}
            />
          )}
        </View>

        {discEditor && (
          <View
            style={[
              styles.editorBox,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.subLabel, { color: colors.text }]}>
              {discEditor.id ? 'Edit disc' : 'Add disc to bag'}
            </Text>
            <TextInput
              accessibilityLabel="Disc name"
              placeholder="Disc mold / name (e.g. Destroyer, Zone)"
              placeholderTextColor={colors.muted}
              value={discEditor.name}
              editable={!locked}
              autoCapitalize="words"
              style={shared.input}
              onChangeText={(name) => {
                setDiscError('');
                setDiscEditor((curr) => curr && { ...curr, name });
              }}
            />
            <TextInput
              accessibilityLabel="Disc brand or plastic"
              placeholder="Brand / plastic (optional, e.g. Innova Star)"
              placeholderTextColor={colors.muted}
              value={discEditor.brand}
              editable={!locked}
              autoCapitalize="words"
              style={shared.input}
              onChangeText={(brand) => setDiscEditor((curr) => curr && { ...curr, brand })}
            />

            <Text style={shared.caption}>Category</Text>
            <View style={shared.wrapRow}>
              {DISC_CATEGORIES.map((cat) => (
                <Chip
                  key={cat.value}
                  label={cat.label}
                  selected={discEditor.category === cat.value}
                  disabled={locked}
                  onPress={() => setDiscEditor((curr) => curr && { ...curr, category: cat.value })}
                />
              ))}
            </View>

            <Text style={shared.caption}>Flight numbers (optional)</Text>
            <View style={shared.row}>
              <TextInput
                accessibilityLabel="Disc speed"
                placeholder="Spd"
                placeholderTextColor={colors.muted}
                keyboardType="numbers-and-punctuation"
                value={discEditor.speed}
                editable={!locked}
                style={[shared.input, styles.flightInput]}
                onChangeText={(speed) => setDiscEditor((curr) => curr && { ...curr, speed })}
              />
              <TextInput
                accessibilityLabel="Disc glide"
                placeholder="Gld"
                placeholderTextColor={colors.muted}
                keyboardType="numbers-and-punctuation"
                value={discEditor.glide}
                editable={!locked}
                style={[shared.input, styles.flightInput]}
                onChangeText={(glide) => setDiscEditor((curr) => curr && { ...curr, glide })}
              />
              <TextInput
                accessibilityLabel="Disc turn"
                placeholder="Trn"
                placeholderTextColor={colors.muted}
                keyboardType="numbers-and-punctuation"
                value={discEditor.turn}
                editable={!locked}
                style={[shared.input, styles.flightInput]}
                onChangeText={(turn) => setDiscEditor((curr) => curr && { ...curr, turn })}
              />
              <TextInput
                accessibilityLabel="Disc fade"
                placeholder="Fad"
                placeholderTextColor={colors.muted}
                keyboardType="numbers-and-punctuation"
                value={discEditor.fade}
                editable={!locked}
                style={[shared.input, styles.flightInput]}
                onChangeText={(fade) => setDiscEditor((curr) => curr && { ...curr, fade })}
              />
            </View>

            <Text style={shared.caption}>Disc color</Text>
            <View style={shared.wrapRow}>
              {DISC_COLORS.map((swatch) => {
                const selected = discEditor.color === swatch.hex;
                return (
                  <Pressable
                    key={swatch.hex}
                    accessibilityRole="button"
                    accessibilityLabel={`Disc color ${swatch.name}`}
                    accessibilityState={{ selected }}
                    disabled={locked}
                    onPress={() => setDiscEditor((curr) => curr && { ...curr, color: swatch.hex })}
                    style={[
                      styles.colorSwatch,
                      {
                        backgroundColor: swatch.hex,
                        borderColor: selected ? colors.text : colors.border,
                        borderWidth: selected ? 3 : 1,
                      },
                    ]}
                  />
                );
              })}
            </View>

            {!!discError && (
              <Text accessibilityRole="alert" style={shared.error}>
                {discError}
              </Text>
            )}

            <View style={shared.row}>
              <View style={shared.flex}>
                <Action
                  label={discEditor.id ? 'Save disc' : 'Add to bag'}
                  compact
                  disabled={locked}
                  onPress={handleSaveDisc}
                />
              </View>
              <Action
                label="Cancel"
                variant="ghost"
                compact
                disabled={locked}
                onPress={() => {
                  setDiscEditor(null);
                  setDiscError('');
                }}
              />
            </View>

            {discEditor.id && (
              <Action
                label="Remove disc from bag"
                variant="danger"
                compact
                disabled={locked}
                onPress={() => {
                  onRemoveDisc(discEditor.id!);
                  setDiscEditor(null);
                }}
              />
            )}
          </View>
        )}

        {profile.bag.length === 0 && !discEditor ? (
          <Text style={shared.body}>
            Your bag is empty. Add your go-to putters, mids, fairways, and drivers to build your
            personal Caddy Book.
          </Text>
        ) : (
          groupedBag.map((group) => (
            <View key={group.value} style={styles.bagGroup}>
              <Text style={[styles.groupTitle, { color: colors.muted }]}>
                {group.label.toUpperCase()}S ({group.discs.length})
              </Text>
              {group.discs.map((disc) => {
                const flights = formatFlightNumbers(disc);
                return (
                  <Pressable
                    key={disc.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit disc ${disc.name}`}
                    disabled={locked}
                    onPress={() => openEditDisc(disc)}
                    style={({ pressed }) => [
                      styles.discRow,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      pressed && shared.dim,
                    ]}
                  >
                    <View
                      style={[
                        styles.discDot,
                        { backgroundColor: disc.color, borderColor: colors.border },
                      ]}
                    />
                    <View style={shared.flex}>
                      <Text style={[styles.discName, { color: colors.text }]}>{disc.name}</Text>
                      {!!disc.brand && <Text style={shared.caption}>{disc.brand}</Text>}
                    </View>
                    {!!flights && (
                      <View style={[styles.flightPill, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                        <Text style={[styles.flightPillText, { color: colors.text }]}>{flights}</Text>
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))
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

      {/* Appearance & Color Themes */}
      <View style={shared.card}>
        <Text style={shared.sectionTitle}>Appearance &amp; color theme</Text>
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
        <View style={shared.wrapRow}>
          {COLOR_THEMES.map((item) => {
            const selected = item.id === colorTheme;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Select ${item.name} color theme`}
                accessibilityState={{ selected }}
                disabled={locked}
                onPress={() => onSelectColorTheme(item.id)}
                style={[
                  styles.themeSwatchPill,
                  {
                    backgroundColor: selected ? colors.secondaryBg : colors.surfaceAlt,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <View style={[styles.themeDot, { backgroundColor: item.swatch }]} />
                <Text
                  style={[
                    styles.themeSwatchText,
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
  editorBox: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  subLabel: { fontSize: 14, fontWeight: '700' },
  flightInput: { textAlign: 'center', paddingHorizontal: 6 },
  colorSwatch: { width: 32, height: 32, borderRadius: 999 },
  bagGroup: { gap: 6 },
  groupTitle: { fontSize: 10, fontWeight: '800', letterSpacing: 1, marginTop: 4 },
  discRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  discDot: { width: 16, height: 16, borderRadius: 999, borderWidth: 1 },
  discName: { fontSize: 15, fontWeight: '700' },
  flightPill: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  flightPillText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  themeSwatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  themeDot: { width: 14, height: 14, borderRadius: 999 },
  themeSwatchText: { fontSize: 13, fontWeight: '700' },
});
