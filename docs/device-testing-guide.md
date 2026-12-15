# HyzerCaddy On-Device Testing Guide

- **Target Build:** Google Play Internal Testing (`v0.1.0` · `versionCode 2` · `23ebaa38-b24a-4b3a-9142-8d20dd868842`)
- **Live Interactive Checklist:** https://jarendamm.github.io/hyzercaddy/device-testing-guide.html
- **Goal:** Walk through every offline, league, and cloud feature on a real Android phone in ~20–30 minutes (or one section at a time).

> **Tip:** You can test Sections 1–9 completely offline (try Airplane Mode in Section 10!). Only Sections 11–13 need internet / Supabase sign-in.

---

## 0. First Launch & Setup (2 min)

- [ ] **Install HyzerCaddy** via your Google Play Internal Testing invite link and launch the app.
- [ ] **Profile & Dedicated Disc Bag (Home tab):**
  1. Set your **Player Name** and tap **Save** — confirm the field locks on Home to prevent accidental finger slips, and verify you can still update it under **⚙ Settings → Player display name**.
  2. Tap **Manage bag** (or **Set up bag**) to open the dedicated **My Disc Bag** screen. Add 2–3 discs, check **Add flight numbers (optional)** to verify the Android numeric keypad, **Next** box-stepping, **± Turn sign**, and auto-scroll above the keyboard. Confirm scrolling rows are read-only with an explicit **Edit** chip and 2-step delete confirmation.
- [ ] **Theme, Layout & Appearance (Settings `⚙` top right):**
  1. Switch between **Light / Dark / System**, try a **Color Theme** palette, and check **Scoring screen layout** presets.
  2. Force-close and reopen the app — confirm your profile, bag, layout, and theme persisted.

---

## 1. Courses, Distance & Elevation, and Saved Layouts

- [ ] **Create a Course with Distance & Elevation (`Courses` → `+ New course`):**
  1. Enter a course name (e.g. `Test Park`), city, and toggle **Distance units** (`Feet (ft)` vs `Meters (m)`).
  2. Set hole count to `3` (or `9`), tap **Next: Configure holes**.
  3. On Hole 1: set **Default distance** (e.g. `285`), tap **↗ Uphill**, tap **Preset: Short/Long**.
  4. Under **Par, distance & elevation per Tee → Basket**, override `Long → Long` to Par `4`, distance `410`, and tap **Elevation** to cycle to `↘ Downhill`.
  5. Add an **OB definition** and **Play procedure** note.
  6. Configure Holes 2–3 (try **Copy Hole 1** to confirm tees, distance, elevation, and overrides copy cleanly).
  7. Tap **Review & save** → **Save course**.
- [ ] **Create a Saved Layout (`Courses` → `New layout for Test Park`):**
  1. Name it (e.g. `League Longs`), pick specific Tee → Basket combos, and save.
  2. Verify the layout appears under the course card on the Courses tab.

---

## 2. Offline QR Sharing & Import (Course + Bundled Layouts)

- [ ] **Share via QR (`Courses` → `Share / QR` on `Test Park`):**
  1. Confirm the QR code renders cleanly and notes that your saved layout (`League Longs`) is bundled inside.
  2. Tap **Copy code** (`HC1:...`).
- [ ] **Import via Paste or Second-Phone Camera (`Courses` → `Import`):**
  1. Test **Scan QR** (if you have a second phone/screen showing the QR) or switch to **Paste code** and paste the `HC1:` code.
  2. Tap **Preview course** — confirm the course name, hole count, and `Includes 1 layout: League Longs` preview appear.
  3. Tap **Save imported course** — verify the imported course kept its distances, elevations, OB notes, and bundled layout cleanly.

---

## 3. Core Scorecard, Randomizer, Distance Badge & Mid-Round Players

- [ ] **Start a Randomized Round (`Courses` → `Play course` on `Practice Pines`):**
  1. Leave **Format** on `Singles`, **Course mode** on `Randomize each hole`.
  2. Try picking a **Shotgun Starting Hole** (e.g. `Hole 2`) and notice the wrap-around note (`Hole 2 → 3, then Hole 1`).
  3. Add 2 players (e.g. your name + `Alex`), and tap **Start randomized round**.
- [ ] **Randomize, Basket Availability & Manual Override:**
  1. On a movable-basket hole, toggle one basket sleeve empty and tap **Randomize hole** — confirm it never draws the empty basket.
  2. Tap **Pick manually** (or tap the Tee/Basket target card), select `Long → Long` on Hole 1, and confirm the target badge updates to **`415 ft · ↗ Uphill`** and **Par 4**!
  3. Test **Ghost-Par scoring & 1-tap `All Par` / `Rest Par`**: confirm unplayed boxes show a muted dashed Par preview (e.g. `3 / PAR`), tap `−` for Birdie, tap the center box for Par, tap `+` for Bogey, or tap **`All Par` / `Rest Par`** to fill all remaining unscored players in 1 tap. Tap a player's name to open the exact stroke/Skip/Clear modal.
  4. Test **Customizable Scorecard `Layout`**: tap the **`Layout`** chip in the Scorecard header, try **Scores at Top** and **Minimal** presets, toggle **Compact 1-row bar**, **Show / Collapsed / Hide** for **My Caddy Book** & **Hole Rules**, and reorder cards with `↑` / `↓`.
  5. Move to the next hole — confirm **TEE ORDER (HONORS)** updates with the `BOX` badge on the lowest scorer.
- [ ] **Mid-Round Latecomer / Rename / Drop (`Players` chip in Scorecard header):**
  1. On your second hole played, tap **`Players`**.
  2. Add a latecomer (`Sam`) with **`Skip 1 prior hole ✓`** enabled.
  3. Tap **Rename** on `Alex` → rename to `Al`.
  4. Close the modal: verify `Sam` shows `1 skipped` (for the hole already played in shotgun order!) and `Al` keeps all previously scored strokes.
  5. Open **`Players`** again and remove `Sam` (`×`) — confirm `Sam` is cleanly removed without affecting other players.
- [ ] **Full Grid & Share:**
  1. Tap **Full grid** to view the color-coded full-course matrix, tap a hole row to jump straight to it, and tap **Share** to confirm the summary text looks clean.

---

## 4. Optional Throw & Putting Stats (`FWY`, `C1`, `C2`, `OB`)

- [ ] **Enable Mid-Round & Log Stats:**
  1. Confirm the per-player stats bar is **hidden** by default on casual rounds (clean scorecard).
  2. Tap the **`Stats`** chip in the Scorecard header (`Stats ✓`).
  3. For your player on each hole, tap to cycle:
     - **FWY**: `FWY` → `FWY ✓` (green) → `FWY ✗` (amber) → `FWY`
     - **C1**: `C1` → `C1 ✓` → `C1 ✗` → `C1`
     - **C2**: `C2` → `C2 ✓` → `C2 ✗` → `C2`
     - **OB**: `OB` → `OB +1` → `OB +2` → `OB +3` → `OB`
  4. Toggle **`Stats`** off and back on — confirm your entered tags are preserved.
  5. Tap **Finish round** → **Confirm finish round**.

---

## 5. Side Games: Skins (Carry-Overs) & Match Play

- [ ] **Skins Round (`Courses` → `Play course` → `Fixed layout`):**
  1. Under **Side game**, choose **Skins**, enter `5` in `$/skin`, add 2+ players, and start.
  2. **Hole 1:** Give both players Par → confirm the banner updates to **`2 skins on the line (1 pushed)`**.
  3. **Hole 2:** Give Player 1 Birdie and Player 2 Par → confirm Player 1 collects **`2 ($10)`**!
  4. Finish the round and verify the **SKINS RESULT** summary card appears in Round History.
- [ ] **Match Play Round:**
  1. Start a 2-player **Match Play** round.
  2. Score Hole 1 (`2` vs `3`) → confirm banner shows **`Player 1 is 1 UP (thru 1)`**.
  3. Score Hole 2 (`2` vs `3`) on a 3-hole course → confirm **`2 UP · Dormie`** or early win (`2 & 1`) displays cleanly.

---

## 6. Caddy Book & Personal Course Analytics

- [ ] **Caddy Book (`Courses` → `Caddy book` on `Practice Pines`):**
  1. Verify **YOUR COURSE STATS · SINGLES** shows your finished rounds count, Avg `+/-`, Best score, **Easiest / Toughest hole** pills, and **FWY / C1 / C2 / OB** pills from Section 4!
  2. Select Hole 1 and switch between `Short → Short` (`Par 3 · 275 ft · → Flat`) and `Long → Long` (`Par 4 · 415 ft · ↗ Uphill`) — confirm Par, distance, elevation, and combo-specific scoring history update.
  3. Tag 1–2 discs from **My Bag** and type a shot note for `Short → Short`.
- [ ] **Live Scorecard Integration:**
  1. Start a new round on `Practice Pines` (`Fixed layout`, using your profile display name).
  2. Confirm your **MY CADDY BOOK** card appears right on Hole 1 showing your tagged discs, shot note, and personal Hole 1 average + `FWY / C1` stats!

---

## 7. Round History Search, Filters, Trends & CSV Export

- [ ] **Open `History` tab:**
  1. Verify the **SCORE TREND** card shows Rounds, Avg `+/-`, Best, `Latest vs avg` delta, and tappable date pills.
  2. Filter by **Singles / Doubles**, tap a **Course filter chip**, and type a player or course name in **Search**.
  3. Open a finished round where you tracked throw stats — confirm:
     - Color-coded score pills (`Birdie`, `Par`, `Bogey`, etc.)
     - `FWY`, `C1`, `C2`, `OB` summary pills under Final Totals
     - Inline `FWY ✓ C1 ✓ OB +1` tags on individual hole pills
  4. Tap **Export CSV** (top right) and inspect/share the CSV text — confirm it includes `FairwayPct,C1PuttPct,C2PuttPct,OBStrokes`.

---

## 8. League Night: Doubles & CTP, A/B Skill Pools, Templates, Ace Pot & Bonus Ace Hole

- [ ] **Director Setup (`League` → `Director` → `Doubles`):**
  1. **Ace Pot & Random Bonus Ace Hole:**
     - Add `$5` to **Main Ace Pot** and `$5` to **Bonus Ace Pool**.
     - Toggle eligible holes if desired, then tap **Randomize bonus hole** — confirm a Bonus Ace Hole is chosen (e.g. `Hole 1 · +$5 bonus`).
  2. **League Templates:**
     - Pick a course, toggle a **CTP hole** (e.g. Hole 2), set Buy-in to `5`, enter template name `Thursday Doubles`, and tap **Save**.
     - Change Buy-in to `10`, then tap **Load** on `Thursday Doubles` — confirm `$5` and your CTP hole restore cleanly.
  3. **A/B Skill Pool Draw:**
     - Check in 4+ players (mark some Paid / Unpaid — verify pot total updates).
     - Toggle **A/B Skill Pools**, assign half to `Pool A` and half to `Pool B`, and tap **Master randomize teams & cards** — confirm A-pool players pair with B-pool players!
- [ ] **Player View Privacy & Live Bonus Ace Banner:**
  1. Switch to **Player** view:
     - Confirm **★ BONUS ACE HOLE** banner is visible to players.
     - Confirm **private Director buy-in & pot totals are NOT shown** in Player view.
  2. Launch the scorecard for the Bonus Ace Hole's card — confirm **`★ BONUS ACE POT HOLE`** alert banner shows right on that hole, and the **⚑ CTP PRIZE HOLE** card lets you log a flag claim on your CTP hole!
- [ ] **Record Ace Payout & Archive Night (back in `Director`):**
  1. Confirm the CTP winner, tap **Record Ace payout** on the Bonus Ace Hole to test combined Main + Bonus payout, and tap **Archive league event**.
  2. Switch to **Player** view — confirm archived event shows CTP winner but hides the `$` pot.

---

## 9. Bag Tags, 1v1 Putting League & Season/Handicap Standings

- [ ] **Bag Tags (`League` → `Bag Tags` → `Director`):**
  1. Issue 4 tags (e.g. `#4`, `#5`, `#18`, `#20`), check all 4 in, tap **Generate bag tag cards** (confirm `NOT PUBLISHED` hides it from Player view), then tap **Publish assignments**.
  2. Enter tied scores (e.g. `#5` and `#20` both shoot `52`, `#4` and `#18` both shoot `55`) — confirm tie-break preview awards `#4` to `#5` and `#5` to `#20` (lower starting tag wins ties!).
  3. Tap **Apply tag swaps & save history** and verify **Tag History** in Player view.
- [ ] **1v1 Putting League (`League` → `Putting` → `Director`):**
  1. Check in 3 or 4 players, mark Paid with `$5` buy-in.
  2. Select **Double Elim**, **Seeded order** (test `↑` / `↓` seed buttons), **First to 11**, and tap **Generate putting bracket**.
  3. Tap **Score match** on a Ready match: tap makes for both players (check `All-made bonus` 2/2 = 3 pts, try **Undo**), then advance winners through Winners, Losers, and Grand Final (try letting the Losers Champ win Grand Final Match 1 to watch **Grand Final Reset** unlock!).
  4. Crown a Champion, tap **Archive night**, and switch to **Player** view to confirm Champion/Runner-Up show cleanly with private `$` pot hidden.
- [ ] **Season Points & Auto-Handicaps (`League` → `Season` → `Director`):**
  1. Scroll to **Player Handicaps** — verify your finished singles rounds from Sections 3–5 auto-calculated an `HCP`! Try switching `80% / 90% / 100%` factor and adding a manual HCP override for a guest player.
  2. Create a season (`2026 Club Series`), tap **Edit rules**, toggle **`Net HCP On ✓`**, pick **`Best 4`**, and save.
  3. Tap **Load tonight's league** (pulls checked-in players), enter Gross scores (notice auto-filled editable HCPs and live `#Rank · Net · +Pts` preview!), toggle a `CTP` or `Ace` bonus chip, and tap **Save week to standings**.
  4. Switch to **Player** view — verify the **Season Leaderboard** and tap **Share**.

---

## 10. Offline Resilience & Persistence Check

- [ ] Turn on **Airplane Mode**.
- [ ] Start a round, score 2 holes with throw stats, add a Caddy Book note, and record a Putting frame.
- [ ] **Force-close** HyzerCaddy from Android recents and reopen it (still in Airplane Mode).
- [ ] Confirm your active round, hole position, scores, stats, Caddy note, and putting bracket all reopened identically with zero data loss.
- [ ] Turn **Airplane Mode** off.

---

## 11. Cloud Auth & Personal Cloud Backup (Requires Internet)

- [ ] **Sign In (`Cloud` tab or `Settings`):**
  1. Enter your email, tap **Send sign-in code**, enter the 6-digit Email OTP code, and confirm you're signed in.
- [ ] **Personal Cloud Backup (`Settings` → `Cloud backup & sync`):**
  1. Tap **Sync & back up now**.
  2. Confirm you see `Synced (Rev N)` and your summary counts (courses, layouts, rounds, discs, caddy notes).
  3. *(Optional cross-device test)* Sign in on a second device or web preview (`http://localhost:8081`) and tap **Sync & back up now** — confirm your bag, courses, layouts, rounds, seasons, and archives merge cleanly without overwriting local data!

---

## 12. Shared Cloud Courses & Official Layouts (Requires Internet)

- [ ] **Publish Course + Official Layouts (`Courses`):**
  1. Edit your local `Test Park` course → Step 3 (`Review`) → tap **Publish shared course**.
  2. Back on `Courses`, tap **Publish layouts** on `Test Park` — confirm `Published 1 official layout`.
- [ ] **Search & Download (`Cloud` tab):**
  1. Search for `Test Park` (or any published course) and tap **Save for offline play** — confirm it downloads both the course and its official layouts automatically.
  2. Test submitting a **Report an issue** note on a shared course and checking Creator reports.

---

## 13. Live Multi-Card League Sync & QR Join (Best with 2 Devices, or 1 Phone + Web Preview)

- [ ] **Host Live Doubles Event (`League` → `Director` → `Doubles`):**
  1. Check in 4+ players, run **Master randomize teams & cards**, and tap **Go live**.
  2. Note the 6-char **Event Code** and per-card 4-char **Card Codes**, and tap **Show QR** to display the `HCL1:` QR modal.
- [ ] **Join & Score as Card Scorekeeper (2nd device or Player view):**
  1. Tap **Scan QR** (or enter Event Code + Card Code) → tap **Claim & score card**.
  2. Score Hole 1, then toggle **`My Card | League Scores`** in the Scorecard header — confirm standings load and toggling back to **`My Card`** preserves your exact hole & scores.
  3. Turn on **Airplane Mode**, score Hole 2, open **`League Scores`** (confirm `OFFLINE · CACHED` + `UNSYNCED` + `Sync now (1)`), reconnect, and tap **Sync now** — confirm status returns to `LIVE`.
- [ ] **Director Live Controls (`League` → `Director`):**
  1. Test **Reissue code** on a card (confirm new 4-char code generates).
  2. Test **Edit scores** (Director score override).
  3. Test **Finalize event** (locks further card scorekeeper writes) and **Reopen** if needed.

---

## Notes / Bugs Spotted During Testing

*(Jot down anything that feels off, cramped, slow, or surprising on your phone and share it back so we can polish it before the next build!)*

- Layout / keyboard / scrolling issues:
- Any confusing wording or button labels:
- Crashes or sync errors:
