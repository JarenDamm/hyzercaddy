# HyzerCaddy

A disc golf scorecard app for playing predefined layouts or randomizing tee and basket selections as a group progresses through a course.

## Language

**Course**: A disc golf venue whose holes, tees, and possible basket positions form shared information for all users.

**Hole**: A numbered part of a course containing tees and basket positions that can be paired for play.

**Hole notes**: Descriptive rules and cautions for a hole, such as mandatory routes (mandos), out-of-bounds boundaries, or nearby walking paths.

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

- 2026-09-17: Automatically save private course drafts on the device, preserving entered data across app closure and loss of connectivity. Publishing requires internet. Synchronizing unfinished drafts between devices is deferred. This is planned behavior for course creation.
- 2026-09-17: Include optional free-text hole notes in the first release, shown on the hole's scorecard and retained for offline play. Blank notes do not prevent publication. Dedicated mando controls and automatic penalty handling are deferred; players continue to enter total strokes including penalties. This is planned behavior, not part of the current sample build.
- 2026-09-17: Course creation asks for the intended hole count upfront and creates that many numbered entries. The creator can change the count while drafting. Show configuration progress against that count, such as "6 of 12 holes ready," before allowing publication. This is planned behavior.
- 2026-09-17: A shared course must be complete before publication: all holes in its intended set must be configured. Course length is variable, including 6, 9, 12, 18, and more than 18 holes; these examples are not a fixed list of supported lengths. Entering six holes of an intended eighteen-hole course does not make it complete. This is a product decision for the planned course-creation flow, not implemented behavior.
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
- 2026-12-03: Promoted manual tee and basket position overrides from deferred into v1 based on real Pixel 9 course testing. Before any player's score is recorded on a hole, the scorekeeper can manually pick any tee and basket position (overriding the randomizer or fixed selection for that round) with auto-matched combination par and optional round-only par adjustment, without modifying course defaults or saved layouts. Scores must still be explicitly cleared before changing a scored hole. "Pin" refers to basket position. The layout-specific empty-basket substitution remains supported as well.

## Future league management

Future planning note (2026-09-18): the user wants to discuss doubles and bag tag league management. Doubles partners are typically randomly drawn; this does not require every league to use random pairing. League management remains exploratory future scope, not an addition to the committed first release. Initial league scope includes event results and tag history; season points and season-long standings are deferred. Settled rules and remaining questions are recorded below.

Desired organizer workflow (2026-09-18): configure and prioritize the league's designated starting holes before attendance is known (example: 1, 3, 5, 15, 17), then use a master randomize action to form doubles teams and distribute them among starting holes according to actual attendance and those priorities. This draw assigns partners and starting holes; it is separate from per-hole tee/basket randomization. A starting group (a card in this league discussion) may contain three teams, or a two-player team together with a one-player team. Do not assume exactly two teams or four players at every starting hole.

Accepted distribution approach (2026-09-18): aim for two teams per active starting hole, choose active holes in organizer priority order, and use three-team cards when needed to avoid a team starting alone. Place the largest cards at the back of the line because they generally play more slowly; the goal is to avoid smaller cards waiting behind them. "Back" means the active start with the largest gap from the next card behind it in the direction of play, treating the course as a loop (1 through 18, then back to 1 in the user's example). If 17 is an active priority start and the next active card behind it is on 5, the 12-hole gap makes 17 suitable for a three-team card. Measure gaps between actual occupied starting holes, not every eligible hole: this example assumes no active card on 15. Apply the same principle to variable-length courses. Tie-breaking and placement of multiple oversized cards remain to be specified. Capacity limits, skill-pool constraints, and redraw/manual adjustment rules remain undecided.

Full-course fallback (2026-09-18): when every hole has a starting card and one card needs three teams, default that larger card to hole 1. Equal gaps on a fully occupied course mean no placement can guarantee smaller cards will avoid waiting. This resolves the single-oversized-card full-course case; other tied-gap and multiple-oversized-card cases remain open.

Solo selection (2026-09-18): with odd attendance, select the solo player randomly as part of the draw. No volunteers or organizer-picked solo player: playing solo can be advantageous, so selection must remain random. By default, the solo player gets one mulligan per hole, use it or lose it; unused mulligans do not carry forward. The solo player may choose to pay an additional buy-in to receive two throws from every lie instead. That choice belongs to the randomly selected solo player. The player chooses after the draw and before play starts; the choice is locked for the round. For the first league version, collect money outside the app; the organizer records buy-in amounts and marks them paid in the app. Built-in payment processing is deferred. Additional buy-in amount, payout implications, and detailed throw-selection rules remain unresolved.

Team scoring (2026-09-18): record one score per team per hole, including a one-player team. Best shot is the typical playing format, but the league also uses other variations. Playing format must not change the score-entry structure; do not require individual partner scores or enforce best-shot rules in score entry. This is future league behavior; the current guest sample round still records individual player scores.

CTP notices (2026-09-18): the user wants players to see that a designated hole has a closest-to-the-pin (CTP) prize when playing that hole. This is future league scope. Proposed implementation: organizer marks CTP holes for the league round, separately from shared course data, and the notice appears on the relevant hole regardless of starting-hole assignment. The card scorekeeper must be able to designate an individual member of that card as the person who set or moved the CTP flag on the hole; this is an individual-player report even though doubles scores belong to teams. Record reports against the relevant league round and hole. Retain CTP reports, and have the organizer confirm the final CTP winner after play, resolving mistaken reports as needed. Cross-card visibility, offline report reconciliation, prize/rule text, and eligibility remain unresolved. One designated scorekeeper per card enters scores for every team on that card and reports CTP flag changes. The organizer can review and correct scores. Device/account access and offline reconciliation remain implementation decisions to resolve.

Bag tag formats (2026-09-18): the user's current league exchanges tags only among players on the same playing card. Other leagues redistribute tags across the whole event by final scores. Here, a card means the playing group; the exchanged objects are bag tags. Proposed: support a league setting for within-card versus event-wide redistribution, defaulting to within-card for this user's league. Accepted tie rule: rank players by ascending round score; among tied players, the lower-numbered starting tag takes priority. Sort the participating tag numbers ascending and assign them to that ranked player list. A tie does not freeze tied players at their original tags. Example: participating tags 4, 5, 18, 20; starting holders of 5 and 20 tie for best score, so they receive 4 and 5 respectively. Starting holders of 4 and 18 receive 18 and 20 according to their scores, using the same tie rule if necessary. Participation rule clarified (2026-09-18): in the user's current bag tag league, a player who does not bring their physical tag cannot participate in the league event at all. This is stricter than exclusion from tag redistribution alone. Other leagues may use different policies; do not hard-code this restriction for every league. Proposed setup: a configurable requirement to bring a tag, enabled for this league. Accepted new-player flow: the organizer issues and records the player's first physical tag before checking them into their first event. Record the actual issued tag number; a numbering/allocation scheme has not been decided. Rules for leagues allowing play without a tag remain unresolved.

Bag tag card formation (2026-09-18): with event-wide score-based redistribution, cards are most likely random; treat that as the typical mode rather than a universal requirement. With within-card exchange, group participating players by their current tag numbers in ascending order. Use tags actually present: if the highest-ranked attending tags are 3, 5, 6, 12, those players form the top card, just as 1, 2, 3, 4 would when present. The organizer chooses a preferred card size of three or four players for bag-tag events. This is a preferred size; handling leftover players and hard size limits remain undecided. Do not assume doubles team grouping rules automatically apply to singles bag-tag cards.

Assignment publication (2026-09-18): show the organizer generated cards and starting holes in a preview, highlighting uneven groups. Assignments become official and visible to players only when the organizer selects Publish assignments. The user's league does not allow late arrivals after teams/cards are drawn, including before publication. Other leagues may allow them; late-entry policy must not be hard-coded globally. Proposed default for this league: close check-in before the draw and reject late entries afterward. How permissive leagues incorporate late players, post-publication corrections, withdrawals, and redraw behavior remain unresolved. This workflow does not authorize nonrandom selection of the doubles solo player.

League defaults and events (2026-09-18): save organizer settings as reusable league defaults. Each event starts from those defaults; the organizer can adjust that upcoming event before check-in opens, including course, CTP holes, and preferred card size. Keep event-specific choices separate from league defaults. Requiring league members to have app accounts is deferred initially; the user may want that requirement later. Recommended implementation: keep persistent league-member identities independent of authentication, so a member can later link an account without losing tag or event history. Organizer/scorekeeper authentication and access to published assignments still need an explicit access model; the member-account decision does not settle those permissions.

Live event standings (2026-09-18): accepted for the planned league experience. Anyone may view league scores, without a member account requirement. During a round, provide an in-app toggle between My Card and League Scores so players can follow other cards without leaving the scoring flow; a shared link alone is not sufficient for this workflow. Preserve the current hole and in-progress score entry when switching views. The user cited the scorecard/live league-score toggle in UDisc as the desired interaction; no independent UDisc feature verification was performed.

Recommended display/sync mechanics: update provisional standings from saved scorekeeper submissions when online; show total strokes, relative-to-par for scored holes, holes completed, and last update. Preserve offline entries locally and sync them when connectivity returns; show cached league scores with stale/offline status rather than claiming unsynced scores are live. Different starting holes and incomplete rounds make standings provisional. Final results, tag redistribution, and CTP awards remain separate. Public viewing does not grant score editing. Organizer/scorekeeper access, conflict handling, and public event discovery still need design. This is planned behavior, not implemented.
## Course data source

Prefer a usable UDisc integration if available, otherwise manual entry. Research found no documented public course API, and the user has no UDisc course-management access for the documented assisted export route. Manual entry is the first-release approach. Future UDisc import depends on supported access and suitable data; see the technical plan for evidence and follow-up.
