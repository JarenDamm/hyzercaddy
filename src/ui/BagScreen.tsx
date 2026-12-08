import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  DISC_CATEGORIES,
  DISC_COLORS,
  formatFlightNumbers,
  parseFlightNumber,
  type Disc,
  type DiscCategory,
  type PlayerProfile,
} from '../caddy';
import { Action, Chip, makeSharedStyles, useTheme } from './theme';

type DiscDraft = {
  id: string | null;
  name: string;
  brand: string;
  category: DiscCategory;
  showFlightNumbers: boolean;
  speed: string;
  glide: string;
  turn: string;
  fade: string;
  color: string;
};

type Props = {
  profile: PlayerProfile;
  locked: boolean;
  newId: () => string;
  onUpdateProfile: (updater: (current: PlayerProfile) => PlayerProfile) => void;
  onRemoveDisc: (discId: string) => void;
  onFocusField?: (
    node: { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null,
  ) => void;
  onBack: () => void;
};

function emptyDiscDraft(): DiscDraft {
  return {
    id: null,
    name: '',
    brand: '',
    category: 'fairway',
    showFlightNumbers: false,
    speed: '',
    glide: '',
    turn: '',
    fade: '',
    color: DISC_COLORS[4]!.hex,
  };
}

export function BagScreen({
  profile,
  locked,
  newId,
  onUpdateProfile,
  onRemoveDisc,
  onFocusField,
  onBack,
}: Props) {
  const { colors } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);

  const [discEditor, setDiscEditor] = useState<DiscDraft | null>(null);
  const [discError, setDiscError] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);

  const flightSectionRef = useRef<View | null>(null);
  const speedRef = useRef<TextInput | null>(null);
  const glideRef = useRef<TextInput | null>(null);
  const turnRef = useRef<TextInput | null>(null);
  const fadeRef = useRef<TextInput | null>(null);

  const signedNumericKeyboard =
    Platform.OS === 'android' ? ('numeric' as const) : ('numbers-and-punctuation' as const);

  const groupedBag = useMemo(() => {
    return DISC_CATEGORIES.map((cat) => ({
      ...cat,
      discs: profile.bag.filter((d) => d.category === cat.value),
    })).filter((group) => group.discs.length > 0);
  }, [profile.bag]);

  function openEditDisc(disc: Disc) {
    setDiscError('');
    setConfirmRemove(false);
    const hasFlights =
      disc.speed !== null || disc.glide !== null || disc.turn !== null || disc.fade !== null;
    setDiscEditor({
      id: disc.id,
      name: disc.name,
      brand: disc.brand,
      category: disc.category,
      showFlightNumbers: hasFlights,
      speed: disc.speed === null ? '' : String(disc.speed),
      glide: disc.glide === null ? '' : String(disc.glide),
      turn: disc.turn === null ? '' : String(disc.turn),
      fade: disc.fade === null ? '' : String(disc.fade),
      color: disc.color,
    });
  }

  function toggleFlightNumbers() {
    if (!discEditor || locked) return;
    const nextShow = !discEditor.showFlightNumbers;
    setDiscEditor((curr) => (curr ? { ...curr, showFlightNumbers: nextShow } : null));
    if (nextShow) {
      setTimeout(() => {
        speedRef.current?.focus();
        onFocusField?.(flightSectionRef.current);
      }, 60);
    }
  }

  function flipTurnSign() {
    setDiscEditor((curr) => {
      if (!curr) return null;
      const trimmed = curr.turn.trim();
      if (!trimmed) return { ...curr, turn: '-' };
      if (trimmed.startsWith('-')) return { ...curr, turn: trimmed.slice(1) };
      if (trimmed.startsWith('+')) return { ...curr, turn: `-${trimmed.slice(1)}` };
      return { ...curr, turn: `-${trimmed}` };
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
      speed: discEditor.showFlightNumbers ? parseFlightNumber(discEditor.speed) : null,
      glide: discEditor.showFlightNumbers ? parseFlightNumber(discEditor.glide) : null,
      turn: discEditor.showFlightNumbers ? parseFlightNumber(discEditor.turn) : null,
      fade: discEditor.showFlightNumbers ? parseFlightNumber(discEditor.fade) : null,
      color: discEditor.color,
    };
    onUpdateProfile((current) => ({
      ...current,
      bag: discEditor.id
        ? current.bag.map((d) => (d.id === discEditor.id ? nextDisc : d))
        : [...current.bag, nextDisc],
    }));
    setDiscEditor(null);
    setConfirmRemove(false);
    setDiscError('');
  }

  return (
    <>
      <View style={shared.rowBetween}>
        <Text style={shared.title}>My Disc Bag ({profile.bag.length})</Text>
        <Action label="Done" variant="secondary" compact disabled={locked} onPress={onBack} />
      </View>

      <View style={shared.hero}>
        <Text style={shared.heroTag}>PERSONAL BAG · PRIVATE ON THIS DEVICE</Text>
        <Text style={shared.heroTitle}>
          {profile.bag.length === 0
            ? 'Build your disc bag'
            : `${profile.bag.length} ${profile.bag.length === 1 ? 'disc' : 'discs'} in your bag`}
        </Text>
        <Text style={shared.heroBody}>
          Tag these discs per hole and Tee → Basket combo in your Caddy Book. Tap Edit on any disc
          when you want to update or remove it.
        </Text>
        {!discEditor && (
          <Action
            label="+ Add disc"
            variant="amber"
            compact
            disabled={locked}
            onPress={() => {
              setDiscError('');
              setConfirmRemove(false);
              setDiscEditor(emptyDiscDraft());
            }}
          />
        )}
      </View>

      {discEditor && (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>
            {discEditor.id ? 'Edit disc' : 'Add disc to bag'}
          </Text>
          <TextInput
            accessibilityLabel="Disc name"
            placeholder="Disc mold / name (e.g. Destroyer, Zone)"
            placeholderTextColor={colors.muted}
            value={discEditor.name}
            editable={!locked}
            autoCapitalize="words"
            returnKeyType="next"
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
            returnKeyType="done"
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

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Include flight numbers"
            accessibilityState={{ checked: discEditor.showFlightNumbers, disabled: locked }}
            disabled={locked}
            onPress={toggleFlightNumbers}
            style={({ pressed }) => [styles.checkboxRow, (locked || pressed) && shared.dim]}
          >
            <View
              style={[
                styles.checkboxBox,
                {
                  backgroundColor: discEditor.showFlightNumbers ? colors.primary : colors.surfaceAlt,
                  borderColor: discEditor.showFlightNumbers ? colors.primary : colors.border,
                },
              ]}
            >
              {discEditor.showFlightNumbers && (
                <Text style={[styles.checkboxMark, { color: colors.primaryText }]}>✓</Text>
              )}
            </View>
            <Text style={[styles.checkboxLabel, { color: colors.text }]}>
              Add flight numbers (optional)
            </Text>
          </Pressable>

          {discEditor.showFlightNumbers && (
            <View ref={flightSectionRef} collapsable={false} style={styles.flightBlock}>
              <View style={shared.row}>
                <View style={styles.flightCol}>
                  <Text style={[styles.flightHeader, { color: colors.muted }]}>Spd</Text>
                  <TextInput
                    ref={speedRef}
                    accessibilityLabel="Disc speed"
                    placeholder="9"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    value={discEditor.speed}
                    editable={!locked}
                    style={[shared.input, styles.flightInput]}
                    onFocus={() => onFocusField?.(flightSectionRef.current)}
                    onSubmitEditing={() => glideRef.current?.focus()}
                    onChangeText={(speed) => setDiscEditor((curr) => curr && { ...curr, speed })}
                  />
                </View>
                <View style={styles.flightCol}>
                  <Text style={[styles.flightHeader, { color: colors.muted }]}>Gld</Text>
                  <TextInput
                    ref={glideRef}
                    accessibilityLabel="Disc glide"
                    placeholder="5"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    returnKeyType="next"
                    blurOnSubmit={false}
                    value={discEditor.glide}
                    editable={!locked}
                    style={[shared.input, styles.flightInput]}
                    onFocus={() => onFocusField?.(flightSectionRef.current)}
                    onSubmitEditing={() => turnRef.current?.focus()}
                    onChangeText={(glide) => setDiscEditor((curr) => curr && { ...curr, glide })}
                  />
                </View>
                <View style={styles.flightCol}>
                  <Text style={[styles.flightHeader, { color: colors.muted }]}>Trn</Text>
                  <TextInput
                    ref={turnRef}
                    accessibilityLabel="Disc turn"
                    placeholder="-1"
                    placeholderTextColor={colors.muted}
                    keyboardType={signedNumericKeyboard}
                    returnKeyType="next"
                    blurOnSubmit={false}
                    value={discEditor.turn}
                    editable={!locked}
                    style={[shared.input, styles.flightInput]}
                    onFocus={() => onFocusField?.(flightSectionRef.current)}
                    onSubmitEditing={() => fadeRef.current?.focus()}
                    onChangeText={(turn) => setDiscEditor((curr) => curr && { ...curr, turn })}
                  />
                </View>
                <View style={styles.flightCol}>
                  <Text style={[styles.flightHeader, { color: colors.muted }]}>Fad</Text>
                  <TextInput
                    ref={fadeRef}
                    accessibilityLabel="Disc fade"
                    placeholder="2"
                    placeholderTextColor={colors.muted}
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    value={discEditor.fade}
                    editable={!locked}
                    style={[shared.input, styles.flightInput]}
                    onFocus={() => onFocusField?.(flightSectionRef.current)}
                    onChangeText={(fade) => setDiscEditor((curr) => curr && { ...curr, fade })}
                  />
                </View>
              </View>
              <View style={shared.rowBetween}>
                <Text style={shared.caption}>Tap Next to step across boxes on the number pad.</Text>
                <Chip
                  label="± Turn sign"
                  accessibilityLabel="Flip turn sign negative or positive"
                  disabled={locked}
                  onPress={flipTurnSign}
                />
              </View>
            </View>
          )}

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
                setConfirmRemove(false);
                setDiscError('');
              }}
            />
          </View>

          {discEditor.id &&
            (!confirmRemove ? (
              <Action
                label="Remove disc from bag"
                variant="danger"
                compact
                disabled={locked}
                onPress={() => setConfirmRemove(true)}
              />
            ) : (
              <View style={shared.errorBox}>
                <Text style={shared.error}>
                  Remove “{discEditor.name || 'this disc'}” from your bag and any Caddy Book tags?
                </Text>
                <View style={shared.row}>
                  <View style={shared.flex}>
                    <Action
                      label="Confirm remove"
                      variant="danger"
                      compact
                      disabled={locked}
                      onPress={() => {
                        onRemoveDisc(discEditor.id!);
                        setDiscEditor(null);
                        setConfirmRemove(false);
                      }}
                    />
                  </View>
                  <View style={shared.flex}>
                    <Action
                      label="Keep disc"
                      variant="secondary"
                      compact
                      disabled={locked}
                      onPress={() => setConfirmRemove(false)}
                    />
                  </View>
                </View>
              </View>
            ))}
        </View>
      )}

      {profile.bag.length === 0 && !discEditor ? (
        <View style={shared.card}>
          <Text style={shared.sectionTitle}>No discs added yet</Text>
          <Text style={shared.body}>
            Tap “+ Add disc” above to add your go-to putters, mids, fairways, and drivers.
          </Text>
        </View>
      ) : (
        groupedBag.map((group) => (
          <View key={group.value} style={shared.card}>
            <Text style={[styles.groupTitle, { color: colors.muted }]}>
              {group.label.toUpperCase()}S ({group.discs.length})
            </Text>
            {group.discs.map((disc) => {
              const flights = formatFlightNumbers(disc);
              return (
                <View
                  key={disc.id}
                  style={[
                    styles.discRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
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
                    <View
                      style={[
                        styles.flightPill,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <Text style={[styles.flightPillText, { color: colors.text }]}>{flights}</Text>
                    </View>
                  )}
                  <Chip
                    label="Edit"
                    accessibilityLabel={`Edit disc ${disc.name}`}
                    disabled={locked}
                    onPress={() => openEditDisc(disc)}
                  />
                </View>
              );
            })}
          </View>
        ))
      )}
    </>
  );
}

const styles = StyleSheet.create({
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxMark: { fontSize: 13, fontWeight: '900' },
  checkboxLabel: { fontSize: 14, fontWeight: '700' },
  flightBlock: { gap: 8 },
  flightCol: { flex: 1, gap: 4 },
  flightHeader: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  flightInput: { textAlign: 'center', paddingHorizontal: 6 },
  colorSwatch: { width: 32, height: 32, borderRadius: 999 },
  groupTitle: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  discRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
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
});
