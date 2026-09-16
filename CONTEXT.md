# HyzerCaddy

A disc golf scorecard app for playing predefined layouts or randomizing tee and basket selections as a group progresses through a course.

## Language

**Course**: A disc golf venue whose holes, tees, and possible basket positions form shared information for all users.

**Hole**: A numbered part of a course containing tees and basket positions that can be paired for play.

**Tee**: A starting location for play on a hole, also called a tee pad.

**Basket**: A physical target installed at a basket position, either permanently or moved between positions.

**Basket position**: A named location with a sleeve where a basket can be installed, whether currently occupied or empty.

**Round**: A group's play through a course using a predefined layout or shared selections randomized per hole.

**Scorecard**: The record of the group's players, hole selections, and individual scores for a round.

**Scorekeeper**: The person who creates and updates the group's scorecard as they play.

**Predefined layout**: A defined sequence of holes with specified tee and basket position selections.

**Round basket availability**: The basket positions reported as occupied on a hole during the current round.

**Par**: The reference number of strokes for a hole's tee and basket position selection against which player scores are compared.

**Hole score**: A player's total strokes on a played hole, including penalties, recorded as a positive whole number.

**Skipped**: An explicitly unplayed hole entry that contributes neither strokes nor par to that player's totals.

## Relationships

- A **Course** supplies shared hole, tee, and basket position information for personal **Predefined layouts**.
- Any signed-in user can create a **Course**. In the first release, only its creator can edit shared course information; other players can report corrections.
- Guests can play existing courses and save personal layouts and scorecards on their device without an account. Guest data does not follow them to another device.
- A **Predefined layout** is personal in the first release; sharing layouts is a later addition. For example, a player can save short tees to short basket positions for a quick round.
- Every **Tee** on a **Hole** can be paired with every **Basket position** on that same **Hole**; there are no invalid pairings to configure.
- A **Hole** can have more **Basket positions** than installed **Baskets**; for example, five positions and two baskets.
- Some holes have permanent baskets at every position; others have baskets that move between positions.
- An empty **Basket position** has no physical target to play to, even though its pairing with a tee is valid.
- A **Scorekeeper** manages a **Scorecard** for the group's players; each player has individual scores, but everyone shares the same tee and basket position selection on each hole.
- One person normally creates and updates the scorecard. Another player accessing and interacting with the same scorecard through an account is a plausible, less common future workflow.
- A **Round** starts with a group of players and a choice of a **Predefined layout** or randomization as the group reaches each hole.
- For movable baskets, the scorekeeper can report occupied positions when reaching a hole; randomization uses that round's availability. If only Long is occupied, the basket position is Long and the tee can still be randomized.
- Randomization gives every available tee and basket position combination an equal chance on each hole, independently of previous selections. There is no balancing across the round; selecting the longest combination on every hole is an acceptable outcome.
- **Round basket availability** is an observation for the round, not a requirement to maintain shared course availability.
- When a predefined layout's basket position is empty, the scorekeeper can substitute an occupied position for that round and is offered an optional par adjustment.
- The scorecard records the actual position played and any adjusted par, making the substitution visible without changing the saved layout.
- Each hole has a default **Par**, with optional overrides for particular tee and basket position combinations. Randomized selections use the combination's override when defined, otherwise the hole's default.
- The scorekeeper can adjust par for the current round without changing course defaults or combination overrides.
- Players require only a name, not a linked account. Unplayed score entries remain blank, distinct from **Skipped** and from a recorded **Hole score**; incomplete rounds are clearly marked.

## Example dialogue

> **Dev:** If a hole has tees A and B and positions Short and Long, which pairings are valid?
> **Domain expert:** All four: A–Short, A–Long, B–Short, and B–Long. If only Short has a basket installed, Long has no target to play to.

> **Dev:** Does saving a shorts-to-shorts layout create a separate course?
> **Domain expert:** No. It saves my personal selections using the shared course's tees and basket positions.

## Flagged ambiguities

- Resolved: a **Basket** is the physical target; a **Basket position** is a possible location and may be empty.
- Resolved: movable basket availability can be supplied during play instead of relying on someone to keep shared course data current.
- Resolved: the group shares hole selections and normally relies on one scorekeeper; this does not exclude possible access by other players through accounts.
- Resolved: collaborative scorecard access is deferred beyond the first release; future editing permissions are undecided.
- Resolved: accounts are required for course creation and creator editing, but playing and saving personal layouts and scorecards on the device do not require an account.
- Resolved: an empty position in a predefined layout can be substituted for the round, with an optional par adjustment.
- Resolved: randomized combinations use a hole's default par with optional combination-specific overrides and round-specific adjustments.
- Resolved: courses provide shared information from the first release; "personal to start, shared later" refers to predefined layouts.
- Resolved: signed-in users can create courses; creator-only editing and correction reports are the initial shared-data maintenance model.

## Scope decisions

- 2026-09-16: Adopt HyzerCaddy as the provisional app name and `hyzercaddy` as the repository/directory name. The name can change later; preliminary searches do not establish legal clearance.
- 2026-09-16: The first release uses one scorekeeper to manage each group's scorecard. Collaborative access and editing from other players' devices are deferred. This does not decide whether accounts are needed for other features.
- 2026-09-16: Tee and basket position information is shared between everyone from the beginning; the earlier suggestion of entirely personal course copies is not the agreed model.
- 2026-09-16: Predefined layouts are personal in the first release, with layout sharing deferred.
- 2026-09-16: Course creation requires sign-in, shared course editing is limited to the creator, and other players can report corrections. Additional maintainers and open editing are outside the initial model.
- 2026-09-16: Guest play and device-local storage of personal layouts and scorecards are supported. Account backup and cross-device synchronization are later additions.
- 2026-09-16: An explicit "Save for offline play" action downloads a course. Downloaded courses support starting rounds, randomizing holes, scoring, and resuming after closing the app without internet. Course discovery, downloading, and publishing course changes require internet; downloaded information can become outdated.
- 2026-09-16: Course setup identifies tees and basket positions using labels and optional descriptive notes. GPS coordinates, map navigation, and calculated distances are deferred; adding coordinates later requires collecting them for existing courses.
- 2026-09-16: The first release targets iPhone and Android apps distributed through their app stores, built from one shared codebase. A separate website is deferred.
- 2026-09-16: App foundation accepted during issue #1: React Native with Expo and TypeScript, with SQLite for downloaded courses, personal layouts, and scorecards.
- 2026-09-16: Supabase Free accepted for shared course data and accounts, including its inactivity-pause limitation. Revisit paid hosting when usage warrants it. No cloud resources or paid subscriptions have been provisioned.
- 2026-09-16: Sign-in uses emailed one-time codes through Supabase Auth, delivered through Resend Free. A verified sender domain is required; domain ownership and service setup remain to be established. See [technical plan](docs/technical-plan.md) for provider limits and setup prerequisites.

## Additional round decisions

- A hole with no installed basket can be marked unavailable and skipped for the group. It remains visible as skipped and contributes neither strokes nor par to totals; play continues to the next hole.
- Rerolls are explicit and allowed before any player's score is recorded on a hole; each draw has equal odds and may repeat the previous selection. Revisiting a hole or reopening the app does not reroll. Scores must be explicitly cleared before rerolling a scored hole.
- General manual tee and basket position overrides are deferred. "Pin" in this discussion means basket position. The already-agreed substitution for an unavailable predefined-layout target remains in the first release.

## Course data source

Prefer a usable UDisc integration if available, otherwise manual entry. Research found no documented public course API, and the user has no UDisc course-management access for the documented assisted export route. Manual entry is the first-release approach. Future UDisc import depends on supported access and suitable data; see the technical plan for evidence and follow-up.
