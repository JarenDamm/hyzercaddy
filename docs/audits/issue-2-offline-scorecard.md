# Audit: Offline sample scorecard

## Stated problem
Let one scorekeeper start a guest group round, record independent scores, and recover the same round offline after restarting.

## Verdict
**Ship with changes / native validation pending.** The implementation is ready for a draft PR; issue #2 must remain open until the Android and iOS runtime checklist is completed. Review performed inline by Codex on 2026-09-16, not by independent reviewers.

## Scope and decision coverage
One repository: HyzerCaddy. Read issue #2, CONTEXT.md, the full technical plan, application/storage code, configuration, tests, and workflow. There is no separate docs/adr corpus. `gh pr list --json number,title,files` returned no open PRs, so no in-flight decision changes were found. Supabase/Resend are future dependencies and are untouched.

## Blocking
No known code blockers from this review. Both-platform runtime evidence is a gate to completing the issue and claiming offline mobile support is verified.

## Concerns
- **A1, usability, unresolved validation:** `docs/native-validation.md:3` records missing Android/iOS runtime access. Bundle exports cannot demonstrate keyboard layout, native SQLite behavior, or airplane-mode cold starts. Complete the documented checklist on Pixel 9 and an iOS device/simulator before closing #2.
- **A2, security, accepted tooling limitation:** `package-lock.json` resolves Expo config plugins → xcode 3.0.1 → uuid 7.0.3. npm audit reports 10 moderate affected packages from the one [uuid advisory](https://github.com/advisories/GHSA-w5hq-g745-h8pq), concerning v3/v5/v6 caller-provided buffers. Inspected xcode's `lib/pbxProject.js:90`: it uses v4 without a buffer. The app uses Expo Crypto UUIDs, not this package. No affected call path was identified in the inspected consumer. npm's suggested fix downgrades Expo to 46; do not apply it. Recheck upstream tooling updates before native release rather than force an incompatible major override.
- **A3, knowledge, resolved:** technical-plan text still said manifests and scripts did not exist. Updated it to distinguish the implemented slice, automated evidence, and remaining native prerequisites.

## Dimension results
- Security: bound SQL parameters; no backend, credentials, analytics, or account tokens introduced. Serialized atomic snapshot replacement and strict read validation prevent silent partial/corrupt round recovery. A2 remains documented.
- Maintainability: pure scoring functions, a small storage boundary, and one screen keep the slice understandable. Schema version and UUID identities establish persistence without premature cloud synchronization.
- Usability: edits appear committed only after saving; failed writes allow retry/discard; failed loading never offers a destructive reset. Touch controls have explicit labels and minimum sizes. A1 prevents a full native usability verdict.
- Knowledge: fixed fictional course, shared selections, independent named players, positive integer strokes, and exclusion of skipped/unplayed par agree with accepted decisions. Randomization, history, and shared course publishing remain future issues.
- Simplicity: one SQLite row holds a complete versioned round; no router, state framework, cloud client, or generalized repository layer is added.

## Smaller alternatives considered
1. In-memory state or a visual prototype: less code, but cannot satisfy durable restart recovery.
2. A single key-value JSON entry: could support this sample, but would introduce a second persistence mechanism alongside the accepted SQLite foundation. A single atomic SQLite snapshot is similarly small and supports later migrations.

## What I verified
- 12 Jest tests: score validation/totals/snapshot isolation and UI setup, independent players, resume, save retry, and load failure.
- Real SQLite integration: file close/reopen, ordered concurrent saves, injected write rejection preserving the old record, retry, corruption rejection without replacement, and future-version rejection.
- TypeScript and ESLint pass; Expo dependency check and 21/21 Expo Doctor checks pass.
- Both Android and iOS JavaScript/Hermes exports pass. CI includes the same core checks and exports.

## Verification gaps
No native build/install, device/simulator run, visual screenshot review, airplane-mode test, EAS account/signing setup, or iOS execution access. No claim of a clean npm audit; see A2. CI results are checked separately after the PR is opened.

## What's done well
Persistence failures preserve the last committed scorecard, and the tests exercise a real database as well as user interactions. Documentation explicitly separates automated evidence from the native acceptance criteria.
