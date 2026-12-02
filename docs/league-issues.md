# League implementation issues — September 18, 2026

Status: **published September 18, 2026** as GitHub issues #17–#25 in JarenDamm/hyzercaddy. Verified all nine remote titles and bodies against the approved drafts. These future league slices do not change the current first-release milestone or authorize starting blocked implementation.

Source: the agreed league discussion recorded in [CONTEXT.md](../CONTEXT.md). This document packages those decisions as vertical implementation slices. Proposed behavior remains subject to [#17](https://github.com/JarenDamm/hyzercaddy/issues/17); issue creation must not promote an unresolved proposal into an accepted rule.

Published the decision gate with `question` and the other issues with `enhancement`. No autonomous-ready label exists. AFK means sufficiently specified only after all blockers and applicable decisions are resolved; it does not authorize merging. Dependencies are linked in each issue body. No parent issue was created or modified.

## Published breakdown

1. **[#17](https://github.com/JarenDamm/hyzercaddy/issues/17) — Resolve league access, synchronization, and event policies** — HITL; no blockers for design. Covers safe scorekeeper access, configurable rules, and unresolved edge cases.
2. **[#18](https://github.com/JarenDamm/hyzercaddy/issues/18) — Set up a league event and check in its members** — AFK; blocked by [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) and existing #3/#4. Covers league defaults, event overrides, roster, first tags, buy-in records, and attendance.
3. **[#19](https://github.com/JarenDamm/hyzercaddy/issues/19) — Draw doubles teams and publish starting assignments** — AFK; blocked by [#18](https://github.com/JarenDamm/hyzercaddy/issues/18). Covers random pairing/solo, starting-hole placement, solo buy-in choice, and assignment publication.
4. **[#20](https://github.com/JarenDamm/hyzercaddy/issues/20) — Form bag-tag cards and publish starting assignments** — AFK; blocked by [#18](https://github.com/JarenDamm/hyzercaddy/issues/18). Covers tag-ranked/random cards, preferred sizes, and assignment publication.
5. **[#21](https://github.com/JarenDamm/hyzercaddy/issues/21) — Score league cards offline and submit their progress** — AFK; blocked by [#19](https://github.com/JarenDamm/hyzercaddy/issues/19)/[#20](https://github.com/JarenDamm/hyzercaddy/issues/20). Covers designated scorekeepers, team/player scoring, recovery, synchronization, and organizer corrections.
6. **[#22](https://github.com/JarenDamm/hyzercaddy/issues/22) — Toggle between My Card and public live league standings** — AFK; blocked by [#21](https://github.com/JarenDamm/hyzercaddy/issues/21). Covers public read-only viewing, in-round switching, progress, and stale/offline display.
7. **[#23](https://github.com/JarenDamm/hyzercaddy/issues/23) — Report CTP flag changes and confirm prize winners** — AFK; blocked by [#21](https://github.com/JarenDamm/hyzercaddy/issues/21). Covers hole notices, player-level reports, and organizer confirmation.
8. **[#24](https://github.com/JarenDamm/hyzercaddy/issues/24) — Finalize event results and redistribute bag tags with history** — AFK; blocked by [#21](https://github.com/JarenDamm/hyzercaddy/issues/21) and existing #11. Covers confirmed results, tag exchange/ties, and durable event/tag history.
9. **[#25](https://github.com/JarenDamm/hyzercaddy/issues/25) — Validate complete league events across devices and platforms** — HITL; blocked by [#22](https://github.com/JarenDamm/hyzercaddy/issues/22)/[#23](https://github.com/JarenDamm/hyzercaddy/issues/23)/[#24](https://github.com/JarenDamm/hyzercaddy/issues/24). Covers end-to-end review and native evidence, including offline conflicts.

## [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) — Resolve league access, synchronization, and event policies

### What to build

Record the remaining decisions needed to implement the agreed doubles and bag-tag workflows without requiring accounts for every member. Define verifiable examples and access boundaries; do not reopen settled rules.

### Execution readiness

Type: HITL. Requires user decisions and design review before dependent implementation. No provisioning, paid services, league implementation, or publication of player data is authorized by this decision ticket alone.

### Acceptance criteria

- [ ] Define organizer and designated-scorekeeper authentication, card access, reassignment/revocation, and organizer corrections. Deferring member accounts does not permit anonymous score editing.
- [ ] Define public event discovery/access and which fields are public; anyone can view league scores. Separate public score data from private payment/access records.
- [ ] Define stable member identity without mandatory accounts and a future linking path that preserves history; account linking itself remains deferred.
- [ ] Resolve offline submissions, retries, duplicate writes, version/conflict handling, stale views, and finalization with missing/unsynced cards. Include two devices correcting the same score and a late-arriving offline CTP report.
- [ ] Confirm configurable within-card/event-wide tag exchange and required-tag/late-entry policies. This user's strict rules are settled; approve supported alternatives or explicitly defer them rather than invent behavior.
- [ ] Resolve doubles skill pools, multiple oversized cards, gap ties, starting priority versus spacing, capacity overflow, and bag-tag remainders for preferred sizes 3/4. Preserve random-only solo selection and the full-course hole-1 fallback.
- [ ] Define withdrawals, redraws, and corrections before/after publication, preserving fairness and an understandable change record.
- [ ] Resolve solo additional buy-in amount/confirmation and payout scope; define CTP eligibility and any required prize/rule information. Money remains collected outside the app.
- [ ] Define tag inventory/issuance, incomplete/disqualified results, concurrent events affecting the same tags, and post-finalization corrections. Preserve the accepted tie example.
- [ ] Record the dependency/release sequencing decision separately from the existing first-release backlog. Season standings, mandatory member accounts, and integrated payments stay deferred.

### Blocked by

None — design can start immediately; implementation remains separate.

## [#18](https://github.com/JarenDamm/hyzercaddy/issues/18) — Set up a league event and check in its members

### What to build

An organizer saves league defaults, creates an event using a playable course, records its participants and external buy-ins, and reaches a reliable checked-in roster ready for assignment.

### Execution readiness

Type: AFK after [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) and foundation blockers are complete. Apply their approved access, participation, and identity decisions; no new policy is silently selected here.

### Acceptance criteria

- [ ] Create/reopen league defaults and a dated event; copy defaults into event-specific settings. Changes to one event do not rewrite defaults or earlier events.
- [ ] Allow course, starting-hole priorities, CTP holes, event format, and preferred bag-tag card size 3/4 to be configured before check-in opens; use the approved editing rules afterward.
- [ ] Create stable named members without mandatory member accounts; avoid treating a name or tag number as permanent player identity.
- [ ] Record the actual physical first tag issued by the organizer before new-player check-in, following approved uniqueness/inventory rules.
- [ ] In the strict tag policy, reject league participation without a brought tag, rather than merely excluding its exchange. Support only the alternative policies approved in [#17](https://github.com/JarenDamm/hyzercaddy/issues/17).
- [ ] Record buy-in amounts and organizer-marked paid status without collecting money in the app; apply approved visibility boundaries.
- [ ] Preserve attendance and setup across reopening, enforce duplicate-check-in protection, and implement the approved check-in cutoff. The user's league admits no late arrivals once drawn.
- [ ] Verify organizer authorization, another league's isolation, saved defaults/overrides, first-tag entry, strict attendance, and roster recovery end to end.

### Blocked by

- [#17](https://github.com/JarenDamm/hyzercaddy/issues/17).
- Existing #3: shared account/backend authorization foundation.
- Existing #4: shared courses saved for offline play.

## [#19](https://github.com/JarenDamm/hyzercaddy/issues/19) — Draw doubles teams and publish starting assignments

### What to build

From a checked-in roster, the organizer draws teams and starts, resolves the solo player's permitted choice, previews the event, and publishes official assignments that players can access.

### Execution readiness

Type: AFK after blockers. [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) must settle capacity, draw constraints, corrections, and access before implementation.

### Acceptance criteria

- [ ] A master randomize action pairs checked-in players and selects the solo player randomly for odd attendance. Do not offer volunteers or organizer-picked solo selection.
- [ ] Choose active starting holes from saved priorities under the approved algorithm; normally group two teams, allowing three teams or a pair plus a solo where appropriate.
- [ ] Place larger cards using incoming gaps between actual occupied starts in course traversal order, including wraparound. Verify the 5-to-17 gap example with no active start on 15 and variable-length courses.
- [ ] When every hole is occupied and one card needs three teams, place it on hole 1. Implement [#17](https://github.com/JarenDamm/hyzercaddy/issues/17)'s approved overflow, multiple-large-card, and tied-gap cases.
- [ ] Give the random solo player one use-it-or-lose-it mulligan per hole by default, or their choice of an additional recorded buy-in for two throws per lie. Make the choice after draw and before play; lock it for the round.
- [ ] Preview cards/starts and highlight uneven groups. Only Publish assignments makes them official and visible; reopening does not redraw or silently change assignments.
- [ ] Verify controlled random draws, no missing/duplicated participants, random solo eligibility, gap placement, solo-choice timing, and publication/recovery. Corrections follow [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) without bypassing random-only solo selection.

### Blocked by

- [#18](https://github.com/JarenDamm/hyzercaddy/issues/18).

## [#20](https://github.com/JarenDamm/hyzercaddy/issues/20) — Form bag-tag cards and publish starting assignments

### What to build

The organizer creates cards for a bag-tag event using the approved exchange mode, reviews player groups and starts, and publishes official assignments.

### Execution readiness

Type: AFK after blockers and [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) approval of exchange modes, remainder handling, and starting assignments. Reuse the agreed publication behavior without requiring the doubles draw implementation.

### Acceptance criteria

- [ ] For within-card exchange, group checked-in players by current tag number ascending; use attendees rather than fixed tag ranges. Verify top tags 3/5/6/12 form the top four-player card when those are the best attending tags.
- [ ] For event-wide exchange, support the random-card behavior approved in [#17](https://github.com/JarenDamm/hyzercaddy/issues/17); random grouping is typical, not a universal rule imposed on every league.
- [ ] Respect organizer preference for three- or four-player cards and the approved remainder/capacity policy, preserving tag order when grouping by rank.
- [ ] Assign starts under approved bag-tag placement rules; do not automatically apply doubles team counts to individual-player cards.
- [ ] Preview uneven groups, then publish official assignments without exposing an unpublished draft; retain assignments through reopening and protect the starting-tag snapshot used for later ties.
- [ ] Verify absent tags, strict check-in exclusion, randomized mode, preferred sizes/remainders, complete participant coverage, and authorized publication end to end.

### Blocked by

- [#18](https://github.com/JarenDamm/hyzercaddy/issues/18).

## [#21](https://github.com/JarenDamm/hyzercaddy/issues/21) — Score league cards offline and submit their progress

### What to build

One designated scorekeeper opens an assigned card, records its scores throughout an offline round, and submits durable progress when connected; the organizer can review and correct it.

### Execution readiness

Type: AFK after blockers. Access, retries, conflicts, and corrections must follow [#17](https://github.com/JarenDamm/hyzercaddy/issues/17); mandatory accounts for ordinary members remain deferred.

### Acceptance criteria

- [ ] Give only the authorized card scorekeeper score-entry access for their card, with approved organizer review/correction access. Public viewers and other cards cannot edit it.
- [ ] Store one score per doubles team per hole, including solo teams; best shot and other playing variations share the same input. Support individual scoring for bag-tag play.
- [ ] Start from the assigned hole and traverse the course with wraparound; preserve hole/tee/basket/par snapshots and existing positive-score, skipped, and unplayed distinctions.
- [ ] Save locally before claiming a score is saved; force-stop/reopen offline preserves entries, current hole, and pending submissions. Do not require network for continued scoring.
- [ ] Submit/retry using [#17](https://github.com/JarenDamm/hyzercaddy/issues/17)'s conflict and duplicate-write rules; distinguish locally saved from shared progress. Apply organizer corrections without silently overwriting pending edits.
- [ ] Verify independent devices/cards, unauthorized edits, repeated submissions, offline recovery/reconnection, and correction conflicts. Preserve the existing non-league guest scorecard path.

### Blocked by

- [#19](https://github.com/JarenDamm/hyzercaddy/issues/19).
- [#20](https://github.com/JarenDamm/hyzercaddy/issues/20).

## [#22](https://github.com/JarenDamm/hyzercaddy/issues/22) — Toggle between My Card and public live league standings

### What to build

During play, players switch directly between their card and league-wide submitted scores. Anyone may view event scores through the approved discovery/access path without gaining editing permission.

### Execution readiness

Type: AFK after blockers and [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) public-data/access decisions. This is in-app navigation; a shared link alone does not satisfy the round experience.

### Acceptance criteria

- [ ] Provide My Card / League Scores switching inside the round; preserve current hole and unfinished score input when switching.
- [ ] Update other-card standings from submitted scores while online, with useful progress and freshness indicators under the approved display policy.
- [ ] Show strokes, relative-to-par and holes completed as approved in [#17](https://github.com/JarenDamm/hyzercaddy/issues/17); mark incomplete live rankings provisional since cards play different holes and counts.
- [ ] Anyone may view published event scores without a member account; only authorized writers can submit changes. Exclude draft assignments and private access/payment records.
- [ ] Offline, show the last available standings with clear stale/offline state; pending local scores must not be presented as already shared. Refresh safely after reconnection.
- [ ] Verify two cards exchanging updates, a public viewer denied write access, navigation with unsaved input, and disconnected/reconnected viewing. Live ranks must not trigger final tag exchanges or awards.

### Blocked by

- [#21](https://github.com/JarenDamm/hyzercaddy/issues/21).

## [#23](https://github.com/JarenDamm/hyzercaddy/issues/23) — Report CTP flag changes and confirm prize winners

### What to build

Players see CTP notices at designated event holes; card scorekeepers record who set/moved the flag, and the organizer reviews reports and confirms the final winner after play.

### Execution readiness

Type: AFK after blockers and [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) eligibility/reconciliation decisions. CTP reports identify individual players even in doubles.

### Acceptance criteria

- [ ] Preserve event-specific CTP designations and show a prominent notice on reaching each marked hole, regardless of starting hole and while offline.
- [ ] Let the designated scorekeeper select an individual member of that card as the player who set or moved the flag; associate the report with the event, hole, and reporting card.
- [ ] Retain reports and sync safely using approved offline/conflict rules. A late network arrival alone must not silently declare a final winner.
- [ ] Let the organizer review reports, resolve mistakes, and explicitly confirm the final CTP winner after play. Preserve the distinction between a report and a confirmed award.
- [ ] Enforce approved eligibility, correction, and viewing rules. Verify unauthorized reporting, restart recovery, competing/delayed reports, and final confirmation.

### Blocked by

- [#21](https://github.com/JarenDamm/hyzercaddy/issues/21).

## [#24](https://github.com/JarenDamm/hyzercaddy/issues/24) — Finalize event results and redistribute bag tags with history

### What to build

The organizer reviews submitted results, finalizes the event, and applies its bag-tag exchange rules while retaining scores and tag ownership history. Doubles events also retain confirmed team results.

### Execution readiness

Type: AFK after blockers. [#17](https://github.com/JarenDamm/hyzercaddy/issues/17) must settle incomplete results, finalization, concurrent tag ownership, and post-finalization corrections.

### Acceptance criteria

- [ ] Review complete/pending card submissions and resolve [#17](https://github.com/JarenDamm/hyzercaddy/issues/17)'s required conditions before finalization; never silently convert unplayed holes to zeroes or ignore unsynced cards.
- [ ] Apply only the event's participating tags within each card or event-wide according to its approved exchange setting.
- [ ] Rank players by score ascending, then starting tag number ascending for ties; assign participating tag numbers ascending. Starting 5 and 20 tied for best from pool 4/5/18/20 must receive 4 and 5 respectively; other players receive 18/20 according to scores.
- [ ] Finalize results and ownership changes consistently; retries cannot exchange tags twice or create duplicate ownership. Follow approved concurrent-event and correction rules.
- [ ] Reopen event results and tag history later, preserving starting/final tags and scores even after roster, course, or league-default changes. Confirmed CTP awards, when present, remain distinguishable from provisional reports.
- [ ] Verify ties at multiple ranks, within-card/event-wide boundaries, finalization retries, incomplete/withdrawn entries, authorization, and history stability. Season points/standings and automated payouts are outside this slice.

### Blocked by

- [#21](https://github.com/JarenDamm/hyzercaddy/issues/21) (includes [#20](https://github.com/JarenDamm/hyzercaddy/issues/20)'s tag assignment snapshot).
- Existing #11: saved completed scorecards/history foundation.

## [#25](https://github.com/JarenDamm/hyzercaddy/issues/25) — Validate complete league events across devices and platforms

### What to build

Run reviewable doubles and bag-tag events from setup through final results on Android and iOS, including multiple cards, public live viewers, and disrupted connectivity.

### Execution readiness

Type: HITL. Requires organizer review and native-device/simulator evidence. No automatic merge, milestone change, app-store publication, or paid service upgrade is implied.

### Acceptance criteria

- [ ] Demonstrate odd-attendance doubles, both solo options, prioritized/circular-gap starts, full-course fallback, publication, team scoring, live viewing, and confirmed CTP results.
- [ ] Demonstrate both approved bag-tag exchange modes, preferred card sizes, strict physical-tag admission, first-tag issuance, tie example, and durable ownership history.
- [ ] Exercise independent scorekeeper devices, an organizer, and a public viewer; prove read-only public access and card/league write boundaries.
- [ ] Test force-stop/reopen offline, unsent scores/reports, duplicate retries, delayed/reordered updates, and organizer correction conflicts before finalization.
- [ ] Verify My Card / League Scores switching, differing starting holes, stale indicators, keyboard/accessibility behavior, and a participant without an account.
- [ ] Record device/OS, source/build identifiers, scenarios, failures, and unresolved gaps for both platforms. Human review confirms accepted rules before league readiness is claimed.

### Blocked by

- [#22](https://github.com/JarenDamm/hyzercaddy/issues/22).
- [#23](https://github.com/JarenDamm/hyzercaddy/issues/23).
- [#24](https://github.com/JarenDamm/hyzercaddy/issues/24).
