# First-release technical plan

Implementation plan for [issue #1](https://github.com/JarenDamm/course-randomizer/issues/1). Product and provider choices below were accepted during the design session. Implementation mechanics and validation steps specify how to deliver those choices; they are not implemented or tested app behavior. Product language and scope are in [CONTEXT.md](../CONTEXT.md). Review this plan before starting dependent implementation.

## Accepted foundation

- React Native with Expo and TypeScript supplies one app codebase for iPhone and Android.
- SQLite stores downloaded courses, personal layouts, and scorecards on the device. Guest play does not require cloud authentication.
- Supabase Free provides shared course storage in PostgreSQL and account authentication. The free project's inactivity pause is accepted initially; paid hosting will be reconsidered when usage warrants it.
- Supabase Auth sends email one-time codes through Resend Free. Password and social sign-in flows are not part of the initial chosen method.

## Course discovery and duplicate handling

Accepted: identify and search courses by name, city, state/region, and country, with an optional street address or distinguishing note. Show possible existing matches before course creation. Warn about similar courses but allow creation of a distinct course, including multiple courses within one park. Duplicate prevention is advisory; automatic merging is deferred because it affects course ownership and saved layout references.

## Correction reports

Accepted: reporting requires sign-in. A report contains a note tied to a course or hole and appears in the course creator's in-app inbox. The creator reviews reports and marks them resolved after making any needed correction through the creator-only edit flow. Reports do not directly modify course information. Guests must sign in to report, and creators see reports when opening the app; email notifications are deferred.

## Course updates and layout repair

Accepted: refresh a downloaded course through an explicit "Update downloaded course" action. If an update removes a tee, basket position, or hole referenced by a personal layout, flag that layout for repair before starting another round from it. Let the player select an available replacement or remove the affected hole from the layout, as applicable; do not silently substitute selections. In-progress and completed rounds retain their saved course details. Automatic update checks are deferred.

## Players and scoring

Accepted: players need only a name, not a linked account. Record each player's total strokes per hole, including penalties, as a positive whole number. Keep unplayed entries blank and provide a separate Skipped state. Skipped holes contribute neither strokes nor par to that player's totals; incomplete rounds are clearly marked. Separate penalty statistics are deferred.

## Rerolls and future manual overrides

Accepted: when no basket is installed on a hole, the scorekeeper can mark it unavailable and skip it for the whole group. Keep the hole visible as skipped, exclude its strokes and par from totals, and continue to the next hole. Do not generate a target from an empty set or invent an improvised target.

Accepted: provide an explicit Reroll action before any player has a recorded score on that hole. Each draw uses equal odds across available combinations and can repeat the previous result. Revisiting a hole or restarting the app retains the saved selection. Recorded scores must be explicitly cleared before rerolling; reroll itself must not silently clear scores.

Deferred: a general manual override that lets the scorekeeper directly choose the tee and basket position for a round hole. This is distinct from the first-release substitution of an occupied basket position when a predefined layout's target is empty. The user's term "pin" here refers to the basket position.

## Costs and prerequisites

Provider limits checked 2026-09-16; recheck before provisioning or upgrading.

- [Supabase Free](https://supabase.com/pricing): 500 MB database, 5 GB egress, and 50,000 monthly active authenticated users. Free projects pause after one week of inactivity. Pro starts at $25/month. Downloaded-course play must remain usable when the service is unavailable.
- [Resend Free](https://resend.com/pricing): 3,000 emails/month and 100/day. A [verified sender domain](https://resend.com/docs/dashboard/domains/introduction) is required. Domain registration is a separate expense if an existing domain cannot be used.
- Configure [Supabase email OTP](https://supabase.com/docs/guides/auth/auth-email-passwordless) and custom SMTP; its default sender is restricted to testing. Signing in requires network and email delivery, while ordinary downloaded-course play remains offline.
- [Expo Free](https://expo.dev/pricing) currently includes limited cloud builds. Cloud iOS builds can be initiated from Windows; local iOS compilation/simulator access requires macOS tooling. Apple developer distribution membership and signing prerequisites remain to be confirmed.
- No accounts, domains, cloud resources, or subscriptions have been created or purchased during this decision pass.

## UDisc access investigation

User preference: use an available UDisc integration for course information if feasible; otherwise use manual entry.

Research on 2026-09-16 found no documented public course-data API or self-service partner integration in the official help, GitHub organization, and public API request thread. This is not proof that private partner access does not exist.

- [Official course mapping help](https://help.udisc.com/en/articles/10808993-managing-tee-and-target-positions) says tee/target coordinate export is not self-service, but support can supply a CSV of mapped elements for a course. This is a potential assisted import path, not a public course catalog API. Its actual fields and suitability for reuse in this app have not been established.
- [Scorecard CSV export](https://help.udisc.com/en/articles/10705081-how-can-i-export-my-scorecards-to-a-csv) exports round history; it does not establish an export of all possible tee and basket positions.
- [Public API request thread](https://forum.udisc.com/t/request-public-api/375?page=3) still contains requests in 2026; community requests do not establish current API availability.

The user has no UDisc Course Ambassador or course-management access. Manual entry is therefore the first-release approach under the agreed fallback. UDisc import is a future option: first obtain a supported API or representative course export and confirm fields, access, and permitted reuse. No support messages have been sent, credentials obtained, or UDisc data imported.

## Tradeoffs and reversibility

- Changing mobile frameworks later is expensive because much of the interface and platform integration would need replacement.
- SQLite supports durable local play, but using it does not automatically synchronize data with Supabase. Cross-device scorecard/layout sync remains deferred.
- PostgreSQL makes shared data relatively portable. Changing backend providers still requires authentication and API integration work.
- Changing SMTP providers is relatively easy; introducing another sign-in method also requires account-linking design.

## Implementation mechanics

Use small domain functions for selection, par resolution, and score totals, with storage and cloud calls kept outside those functions. Use ordinary SQLite migrations and Supabase SQL migrations; no synchronization framework or separate custom API service is needed initially.

### Identities and saved data

- Assign immutable UUIDs to courses, holes, tees, basket positions, layouts, rounds, round-hole entries, and player entries. Names and hole order are editable attributes, never identifiers. Players with the same name remain separate entries.
- Shared course data includes creator identity and a revision. Renaming preserves identity; a replacement physical tee or position gets a new identity. A removed position cannot remain a valid new-layout choice.
- Retrieve a complete, consistent course revision for a download. Validate it before atomically replacing the local copy; interrupted downloads/updates leave the previous revision usable. A transactional read function is sufficient if ordinary API requests cannot guarantee one revision across related tables.
- A personal layout stores its course ID, ordered hole selections, and references to tees and positions. A refresh marks removed references for repair. Repair replaces a reference or removes the affected layout entry; an empty layout cannot start a round.
- At round creation, store a local snapshot of the selected course revision, ordered holes, eligible tees/positions, labels, par defaults/overrides, and fixed layout selections where applicable. A randomized round needs the candidate data for future holes, not only selections already drawn.
- Store the round's actual tee/position selections, availability observations, substitutions, actual par, player entries, scores, and progress locally. Persist a random result before presenting it as the committed selection; resume reads that result instead of drawing again.
- Commit each scoring/selection change as one SQLite transaction. Serialize writes so an older save cannot overwrite a newer edit. A failed write must show an unsaved state and allow retry; navigation must not imply that a failed save succeeded.
- Keep round snapshots independent of refreshed downloads and editable personal layouts. Course refreshes and layout repairs never rewrite an in-progress or completed round. Explicit scorekeeper edits to the round are a separate operation.
- Use schema-versioned migrations that preserve existing records. Guest data is local app data, not account backup; sign-out must not delete it. App removal or device loss is outside the promised restart-recovery behavior.

### Scoring and randomization details

- A player-hole entry is unplayed, skipped, or scored with a positive integer. Only scored entries contribute strokes and the corresponding actual hole par to that player's totals. Display the number of holes played so different amounts of play are apparent.
- A round may be finished with outstanding/unplayed or skipped entries, but its result must identify that it is not a fully played course. Finishing does not fabricate scores. Reopening history is distinct from resuming an in-progress round.
- Each explicit random draw selects uniformly from the hole's tees crossed with currently available basket positions. Previous draws do not affect probabilities. Persisted choices are shared by all players.
- Do not silently alter a scored hole's target when availability changes. Require an explicit correction/clearing workflow before a replacement draw; automatic course refresh cannot cause this transition.
- Par is a positive integer. Initially resolve combination override, then hole default, and snapshot the result. A round-only edit takes precedence. Basket substitution offers the existing actual par for optional adjustment rather than silently recomputing it.
- Availability and a random selection must remain consistent after restarting. Marking an unavailable hole skipped for the group is one transaction; it must not silently discard recorded scores on a previously played hole.

### Shared-data authorization

- Permit public reading of published course data; require an authenticated creator for mutations to the course and all its child records. Enforce ownership in PostgreSQL [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security), including inserts, updates, and deletes, not just in app screens. Ordinary updates must not transfer ownership.
- Reports require an authenticated sender and are visible to their sender and the course creator, not publicly readable. Only the creator resolves a report. Reports never directly edit the course.
- Ship only the Supabase project URL and publishable client key. Privileged service-role credentials, SMTP credentials, and database passwords stay out of the app bundle and repository.
- Store authentication tokens through a secure device-storage adapter using [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/), handling platform storage errors and large values. Do not place sessions in the downloaded course database or log codes/tokens. Verify sign-out clears credentials without touching local rounds/layouts.
- Configure bounded OTP expiration, resend/verification limits, and failure handling through Supabase Auth. Verify the sender domain and public-recipient delivery before enabling course sign-in for public users. Keep the inbox inside the app; Resend is for sign-in mail initially.

## Development and verification route

Confirmed physical test device: **Google Pixel 9**. Development host: Windows. Android is the available hands-on target; possession of an iPhone, access to a Mac, and Apple/Expo developer-account setup have not been confirmed.

- Start with a Pixel-installable Android development build for interactive work. Use a standalone preview APK containing the JavaScript bundle for full airplane-mode/process-restart verification; a session dependent on a running development server does not prove offline startup.
- Use Expo EAS cloud builds for the iOS compilation route from Windows when account setup is available. A simulator build still needs a Mac-hosted simulator to execute; a physical iPhone build needs the appropriate signing and device/TestFlight setup. Cloud build success alone is not iOS runtime validation.
- Arrange access to an iPhone tester or a macOS simulator for the iOS runtime checks required by #2 and later issues. Missing access does not block writing #2, but its both-platform validation remains incomplete until evidence exists. Carry signing, store membership, and physical-device release checks into #12; do not declare iOS verified based on Pixel results.
- No app build, cloud resource, signing credential, or device connection has been tested in this documentation-only issue. The Android SDK/JDK and Node compatibility must be verified during #2 setup. Use a supported Node LTS version for the selected stable Expo SDK and pin the chosen runtime/package versions then.

### Planned commands

These commands are an implementation contract for #2, **not commands already executed successfully**. The package manifest, lockfile, scripts, and EAS profiles do not exist yet. Use npm and define `lint`, `typecheck`, and `test` scripts in #2; use Expo-compatible Jest tooling for domain/UI checks. On this Windows host use `npm.cmd` and `npx.cmd` because PowerShell blocks the unsigned npm.ps1 shim; changing execution policy is unnecessary.

| Purpose | Command / prerequisite |
| --- | --- |
| Install locked dependencies | `npm.cmd ci` after the manifest and lockfile exist |
| Static checks | `npm.cmd run lint` and `npm.cmd run typecheck` |
| Automated checks | `npm.cmd test -- --runInBand` after configuring Jest |
| Expo dependency/config checks | `npx.cmd expo-doctor` |
| Local Android development | `npx.cmd expo run:android --device` with SDK/JDK and USB debugging configured |
| Resume development server | `npx.cmd expo start --dev-client` |
| Offline Android preview | `npx.cmd eas-cli build --platform android --profile preview` after configuring an APK profile with bundled JS, EAS access, and signing |
| iOS compile check | `npx.cmd eas-cli build --platform ios --profile simulator` after configuring an iOS simulator build profile; run it on a Mac-hosted simulator separately |

Consult [Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/), [Android APK builds](https://docs.expo.dev/build-reference/apk/), and [Expo Jest setup](https://docs.expo.dev/develop/unit-testing/) when implementing. Cloud builds consume provider quota; choose local Android builds when available.

### Required evidence by slice

- **#2:** start a sample multi-player round without sign-in; enter scores; close the app; reopen offline; verify identical scores, selections, and progress. Exercise actual SQLite, not only mocked storage. Run static checks and scoring/persistence tests in CI.
- **#3/#10:** allow/deny integration tests as guest, creator, and a second signed-in user, including attempts to mutate another course's children or resolve another creator's report.
- **#4/#9:** failed/interrupted download or refresh preserves the old usable revision; renamed IDs remain linked; removed layout references require repair; a round created before refresh retains its snapshot, including undrawn random-hole candidates.
- **#6/#7/#8:** controlled randomness verifies all valid combinations and bounds without flaky statistical assertions; verify one-option and empty-option holes, scored-hole reroll prevention, repeated draw results, par precedence, substitutions, skips, and restart recovery.
- **#11/#12:** compare totals with hand-calculated examples containing scored, skipped, and unplayed entries. Complete the end-to-end flow on Android and iOS and record device/build details and any gaps.

## Handoff and remaining prerequisites

The product/provider decisions needed to plan implementation have been resolved. #2 is the first coding slice and can use bundled sample data before any Supabase or Resend provisioning. This plan does not claim that service setup or both-platform testing is complete.

- **#2:** verify local tooling, implement the stated scripts, and establish an iOS execution environment/tester to satisfy its full acceptance criteria.
- **#3:** obtain Supabase and Resend access, verify a sender domain, and configure/test OTP delivery. No domain or subscription purchase has been authorized.
- **#12:** complete Apple/store account, signing, account-management and store-declaration requirements for the actual implementation; obtain human release review before publication.
- **Future:** manual tee/position override, UDisc import with supported access, shared layouts, collaborative scorecards, account backup/sync, GPS, and website remain outside these first-release slices.
