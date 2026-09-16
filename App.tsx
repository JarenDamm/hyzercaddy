import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import { openRoundStore } from './src/deviceStore';
import { createRound, moveToHole, parseStrokes, sampleCourse, setScore, totals, type Round, type Score } from './src/round';
import type { RoundStore } from './src/storage';

const colors = { forest: '#173E32', leaf: '#38654E', cream: '#F4F2E9', white: '#FFFFFF', ink: '#233B32', muted: '#56665E', line: '#D6DDD3', amber: '#F6CA79', danger: '#9D2D20' };

function Action({ label, onPress, disabled = false, secondary = false }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label}
    accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondary, (disabled || pressed) && styles.dim]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

type Editor = { playerId: string; holeIndex: number; text: string; error?: string };
type Props = { openStore?: () => Promise<RoundStore>; newId?: () => string };

export function ScorecardApp({ openStore = openRoundStore, newId = randomUUID }: Props) {
  const [round, setRound] = useState<Round | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [home, setHome] = useState(false);
  const [names, setNames] = useState(['']);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Round | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const store = useRef<RoundStore | null>(null);
  const writing = useRef(false);

  useEffect(() => {
    let live = true;
    openStore().then(async (opened) => {
      const saved = await opened.load();
      if (live) { store.current = opened; setRound(saved); setLoaded(true); }
    }).catch(() => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [openStore, loadAttempt]);

  async function commit(next: Round) {
    if (writing.current || !store.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await store.current.save(next);
      setRound(next);
      setPending(null);
      setEditor(null);
      setHome(false);
    } catch {
      setPending(next);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const locked = busy || pending !== null;
  const saveProblem = pending ? <View style={styles.errorBox} accessibilityLiveRegion="assertive">
    <Text style={styles.error}>Not saved. Your last saved scorecard is unchanged. Retry to keep this change.</Text>
    <Action label="Retry save" disabled={busy} onPress={() => { void commit(pending); }} />
    <Action label="Discard unsaved change" secondary disabled={busy} onPress={() => { setPending(null); setEditor(null); }} />
  </View> : null;

  function start() {
    try { setFormError(''); void commit(createRound(names, newId)); }
    catch (error) { setFormError((error as Error).message); }
  }
  function enterScore(score?: Score) {
    if (!editor || !round || locked) return;
    try {
      const nextScore = score === undefined ? parseStrokes(editor.text) : score;
      void commit(setScore(round, editor.holeIndex, editor.playerId, nextScore));
    } catch (error) { setEditor({ ...editor, error: (error as Error).message }); }
  }

  if (!loaded) return <SafeAreaView style={styles.safe}>
    <View style={styles.center}>
      <Text style={styles.brand}>HyzerCaddy</Text>
      {loadError ? <>
        <Text style={styles.error}>Could not open your saved scorecard. No saved data has been replaced.</Text>
        <Action label="Retry opening scorecard" onPress={() => { setLoadError(false); setLoadAttempt((value) => value + 1); }} />
      </> : <><ActivityIndicator color={colors.forest} /><Text style={styles.body}>Opening your scorecard…</Text></>}
    </View>
  </SafeAreaView>;

  const hole = round?.holes[round.currentHole];
  const editedPlayer = round?.players.find((player) => player.id === editor?.playerId);

  return <SafeAreaView style={styles.safe}>
    <StatusBar style="dark" />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.brand}>HyzerCaddy<Text style={styles.brandDot}> ●</Text></Text>
          <Text style={styles.badge}>OFFLINE PLAY</Text>
        </View>
        {(!round || home) ? <>
          <Text style={styles.eyebrow}>YOUR NEXT ROUND</Text>
          <Text style={styles.title}>More throwing.{'\n'}Less keeping track.</Text>
          <Text style={styles.body}>One card for your crew. Your round stays with you, even without a signal.</Text>
          <View style={styles.hero}>
            <Text style={styles.heroTag}>SAMPLE COURSE · FIXED LAYOUT</Text>
            <Text style={styles.heroTitle}>{sampleCourse.name}</Text>
            <Text style={styles.heroBody}>3 holes · Par 10 · Ready offline</Text>
            <View style={styles.heroRule} />
            <Text style={styles.heroBody}>A fictional course to try your scorecard. Tee and basket selections are already set.</Text>
          </View>
          {round ? <View style={styles.card}>
            <Text style={styles.sectionTitle}>Your round is waiting</Text>
            <Text style={styles.body}>{round.players.map((player) => player.name).join(', ')} · Hole {round.currentHole + 1}</Text>
            <Action label="Resume round" onPress={() => setHome(false)} />
            <Text style={styles.caption}>This preview keeps one active round. Round history comes later.</Text>
          </View> : <View style={styles.card}>
            <Text style={styles.sectionTitle}>Who’s playing?</Text>
            <Text style={styles.body}>Add names. No accounts needed.</Text>
            {names.map((name, index) => <View style={styles.nameRow} key={index}>
              <TextInput accessibilityLabel={`Player ${index + 1} name`} placeholder={`Player ${index + 1}`}
                placeholderTextColor={colors.muted} value={name} editable={!locked} autoCapitalize="words"
                style={styles.input} onChangeText={(value) => setNames((current) => current.map((item, i) => i === index ? value : item))} />
              {names.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={`Remove player ${index + 1}`}
                disabled={locked} onPress={() => setNames((current) => current.filter((_, i) => i !== index))} style={styles.remove}>
                <Text style={styles.removeText}>×</Text>
              </Pressable>}
            </View>)}
            <Action label="Add player" secondary disabled={locked} onPress={() => setNames((current) => [...current, ''])} />
            {!!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
            <Action label={busy ? 'Saving round…' : 'Start sample round'} disabled={locked} onPress={start} />
          </View>}
        </> : hole && <>
          <View style={styles.roundHeader}>
            <View style={styles.flex}><Text style={styles.eyebrow}>SAMPLE · {round.course.name.toUpperCase()}</Text>
              <Text style={styles.title}>Hole {round.currentHole + 1}<Text style={styles.of}> / {round.holes.length}</Text></Text>
            </View>
            <Text style={styles.par}>PAR {hole.par}</Text>
          </View>
          <View style={styles.hero}>
            <Text style={styles.heroTitle}>{hole.label}</Text>
            <View style={styles.selectionRow}>
              <View style={styles.flex}><Text style={styles.heroTag}>TEE</Text><Text style={styles.selection}>{hole.tee.label}</Text></View>
              <Text style={styles.arrow}>→</Text>
              <View style={styles.flex}><Text style={styles.heroTag}>BASKET</Text><Text style={styles.selection}>{hole.basket.label}</Text></View>
            </View>
            <Text style={styles.heroBody}>Same selection for everyone.</Text>
          </View>
          <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Your scorecard</Text>
            <Text accessibilityLiveRegion="polite" style={styles.caption}>{busy ? 'Saving…' : pending ? 'Not saved' : 'Saved on this device'}</Text></View>
          <Text style={styles.body}>Tap a player to enter total strokes, including penalties.</Text>
          {round.players.map((player) => {
            const score = hole.scores[player.id];
            const total = totals(round, player.id);
            const relative = total.relative === 0 ? 'E' : total.relative > 0 ? `+${total.relative}` : `${total.relative}`;
            return <Pressable key={player.id} accessibilityRole="button"
              accessibilityLabel={`Edit ${player.name} score, hole ${round.currentHole + 1}, ${score === null ? 'unplayed' : score === 'skipped' ? 'skipped' : `${score} strokes`}`}
              accessibilityState={{ disabled: locked }} disabled={locked}
              onPress={() => setEditor({ playerId: player.id, holeIndex: round.currentHole, text: typeof score === 'number' ? String(score) : '' })}
              style={({ pressed }) => [styles.playerCard, pressed && styles.dim]}>
              <View style={styles.flex}><Text style={styles.playerName}>{player.name}</Text>
                <Text style={styles.caption}>{total.played ? `${total.strokes} strokes · ${relative} on ${total.played} played` : 'No scored holes yet'}{total.skipped ? ` · ${total.skipped} skipped` : ''}</Text>
              </View>
              <View style={styles.scoreBox}><Text style={styles.score}>{typeof score === 'number' ? score : score === 'skipped' ? 'Skip' : '—'}</Text></View>
            </Pressable>;
          })}
          <View style={styles.nav}>
            <View style={styles.flex}><Action label="Previous hole" secondary disabled={locked || round.currentHole === 0}
              onPress={() => { void commit(moveToHole(round, round.currentHole - 1)); }} /></View>
            <View style={styles.flex}><Action label="Next hole" disabled={locked || round.currentHole === round.holes.length - 1}
              onPress={() => { void commit(moveToHole(round, round.currentHole + 1)); }} /></View>
          </View>
          <Text style={styles.caption}>{round.players.every((player) => totals(round, player.id).played === round.holes.length)
            ? 'All holes scored. Your scorecard is saved on this device.'
            : 'Round incomplete · Unplayed and skipped holes do not count toward totals.'}</Text>
          <Action label="Back to course" secondary disabled={locked} onPress={() => setHome(true)} />
        </>}
        {!editor && saveProblem}
        <Text style={styles.footer}>YOUR ROUND. YOUR PACE.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
    <Modal visible={editor !== null} transparent animationType="fade" onRequestClose={() => { if (!locked) setEditor(null); }}>
      <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <SafeAreaView style={styles.modalSafe}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalScroll}>
            <View style={styles.modalCard} accessibilityViewIsModal>
              <Text style={styles.eyebrow}>HOLE {(editor?.holeIndex ?? 0) + 1}</Text>
              <Text style={styles.sectionTitle}>{editedPlayer?.name}’s strokes</Text>
              <Text style={styles.body}>Include penalty strokes. Leave a hole unplayed with “Clear score”, or mark it skipped.</Text>
              <TextInput accessibilityLabel="Total strokes" autoFocus keyboardType="number-pad" returnKeyType="done"
                placeholder="Strokes" placeholderTextColor={colors.muted} value={editor?.text ?? ''} editable={!locked}
                style={[styles.input, styles.scoreInput]} onChangeText={(text) => setEditor((current) => current && { ...current, text, error: undefined })}
                onSubmitEditing={() => enterScore()} />
              {!!editor?.error && <Text accessibilityRole="alert" style={styles.error}>{editor.error}</Text>}
              <Action label={busy ? 'Saving…' : 'Save score'} disabled={locked} onPress={() => enterScore()} />
              <View style={styles.nav}>
                <View style={styles.flex}><Action label="Skip hole" secondary disabled={locked} onPress={() => enterScore('skipped')} /></View>
                <View style={styles.flex}><Action label="Clear score" secondary disabled={locked} onPress={() => enterScore(null)} /></View>
              </View>
              <Action label="Cancel" secondary disabled={locked} onPress={() => setEditor(null)} />
              {saveProblem}
            </View>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><ScorecardApp /></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.cream }, flex: { flex: 1 },
  page: { padding: 22, gap: 18, maxWidth: 680, width: '100%', alignSelf: 'center' },
  center: { flex: 1, justifyContent: 'center', padding: 28, gap: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 18 },
  brand: { fontSize: 23, fontWeight: '800', color: colors.forest }, brandDot: { color: colors.leaf },
  badge: { fontSize: 10, fontWeight: '800', color: colors.forest, backgroundColor: '#E2EADB', padding: 9, borderRadius: 20, letterSpacing: 1 },
  eyebrow: { fontSize: 11, fontWeight: '800', color: colors.leaf, letterSpacing: 1.5 },
  title: { fontSize: 35, fontWeight: '800', color: colors.forest, letterSpacing: -1, lineHeight: 42 },
  body: { fontSize: 15, color: colors.muted, lineHeight: 23 },
  hero: { backgroundColor: colors.forest, borderRadius: 24, padding: 24, gap: 12 },
  heroTag: { fontSize: 10, color: colors.amber, fontWeight: '800', letterSpacing: 1.2 },
  heroTitle: { fontSize: 26, color: colors.white, fontWeight: '700' },
  heroBody: { color: '#DFE8DE', fontSize: 14, lineHeight: 22 },
  heroRule: { height: 1, backgroundColor: '#4E6A5B', marginVertical: 4 },
  card: { backgroundColor: colors.white, borderRadius: 22, padding: 20, gap: 14 },
  sectionTitle: { color: colors.ink, fontSize: 21, fontWeight: '700' },
  button: { minHeight: 50, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: colors.forest, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.white, fontWeight: '700', fontSize: 15, textAlign: 'center' },
  secondary: { backgroundColor: '#E9EEE5' }, secondaryText: { color: colors.forest }, dim: { opacity: 0.45 },
  nameRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: { flex: 1, minHeight: 52, borderWidth: 1, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 15, paddingVertical: 12, color: colors.ink, fontSize: 17, backgroundColor: colors.white },
  remove: { minHeight: 48, minWidth: 48, alignItems: 'center', justifyContent: 'center' }, removeText: { color: colors.muted, fontSize: 27 },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 19 },
  roundHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 }, of: { fontSize: 21, color: colors.muted, fontWeight: '400' },
  par: { fontWeight: '800', color: colors.forest, backgroundColor: colors.amber, padding: 14, borderRadius: 14 },
  selectionRow: { flexDirection: 'row', gap: 16, alignItems: 'center', marginVertical: 5 },
  selection: { color: colors.white, fontSize: 24, fontWeight: '700', marginTop: 5 }, arrow: { fontSize: 25, color: '#AFC4AE' },
  sectionRow: { gap: 5 },
  playerCard: { backgroundColor: colors.white, borderRadius: 18, padding: 18, flexDirection: 'row', gap: 14, alignItems: 'center' },
  playerName: { color: colors.ink, fontSize: 19, fontWeight: '700', marginBottom: 6 },
  scoreBox: { backgroundColor: colors.cream, borderRadius: 12, minWidth: 58, minHeight: 58, padding: 10, justifyContent: 'center', alignItems: 'center' },
  score: { fontSize: 24, color: colors.forest, fontWeight: '800' }, nav: { flexDirection: 'row', gap: 10 },
  footer: { color: colors.muted, fontSize: 10, fontWeight: '700', letterSpacing: 2, textAlign: 'center', marginVertical: 14 },
  errorBox: { gap: 12, padding: 14, borderRadius: 14, backgroundColor: '#FDEBE5' }, error: { color: colors.danger, fontSize: 14, lineHeight: 21 },
  scrim: { flex: 1, backgroundColor: '#10281FDB' }, modalSafe: { flex: 1 },
  modalScroll: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  modalCard: { backgroundColor: colors.cream, borderRadius: 24, padding: 24, gap: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
  scoreInput: { flex: 0, fontSize: 32, textAlign: 'center', minHeight: 72 },
});
