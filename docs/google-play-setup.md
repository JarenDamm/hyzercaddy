# Google Play Internal Testing Setup Guide (HyzerCaddy)

This guide walks through publishing **HyzerCaddy** (`com.jarendamm.hyzercaddy`) to **Google Play Internal Testing** so invited friends can install and receive automatic updates directly through the official Google Play Store — with **zero "unknown source" warnings** and **strictly invite-only access** (unlisted in Play Store search).

---

## Step 1: Enable GitHub Pages for Privacy Policy & Account Deletion URLs (Free, 1 minute)

Google Play requires public HTTPS URLs for your Privacy Policy and Account Deletion instructions (because HyzerCaddy supports optional email sign-in for Cloud Backup). Both pages are already in this repo under `docs/`:

1. Open **https://github.com/JarenDamm/hyzercaddy/settings/pages**
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Select Branch: **`main`**, Folder: **`/docs`**, and click **Save**.
4. Wait ~1 minute and verify these two HTTPS URLs load:
   - **Privacy Policy URL:** `https://jarendamm.github.io/hyzercaddy/privacy.html`
   - **Account Deletion URL:** `https://jarendamm.github.io/hyzercaddy/account-deletion.html`

---

## Step 2: Create Your Google Play Console Account & App

1. Sign up at **https://play.google.com/console** (\$25 one-time developer registration fee + standard Google identity verification).
2. Click **Create app**:
   - **App name:** `HyzerCaddy`
   - **Default language:** `English (United States)`
   - **App or game:** `App`
   - **Free or paid:** `Free`
   - Confirm Developer Program Policies & US export laws → **Create app**.

---

## Step 3: Build Your First Android App Bundle (`.aab`) with EAS

Google Play accepts `.aab` (Android App Bundle) rather than `.apk`. The `play-internal` profile is already configured in `eas.json` with:
- `buildType: "app-bundle"`
- `environment: "preview"` (automatically injects `EXPO_PUBLIC_SUPABASE_URL` & `EXPO_PUBLIC_SUPABASE_ANON_KEY`)
- `autoIncrement: true` (automatically bumps Android `versionCode` on every Play build)
- Same Expo-managed upload keystore (`cSddppbpp7`)
- `RECORD_AUDIO` microphone permission stripped from `expo-camera` (camera only for QR scanning!)

Run:

```powershell
npx eas-cli build --platform android --profile play-internal
```

When finished, download the `.aab` file from the Expo build link (you only need to upload manually **once** — Google Play requires the very first `.aab` upload to happen in the Play Console web UI).

---

## Step 4: Complete Required Play Console App Content Declarations

In Play Console → **Monitor and improve → Policy and programs → App content**, fill out these quick forms (accurate to HyzerCaddy's codebase):

| Form | Recommended Answers |
| --- | --- |
| **Privacy policy** | `https://jarendamm.github.io/hyzercaddy/privacy.html` |
| **App access** | **All functionality is available without special access** (offline play, scorecard, courses, bag, caddy book, and local leagues require no sign-in; cloud backup is optional). |
| **Ads** | **No, my app does not contain ads.** |
| **Content rating (IARC)** | Category: **Utility, Productivity, Communication, or Other** → Answer **No** to violence, sexual content, profanity, drugs, gambling/real-money wagering (side-game Skins/Ace Pot are manual score/tracker displays only; the app processes zero payments or wagers). |
| **Target audience** | **13–15, 16–17, 18 and over** (general sports audience; not directed at children under 13). |
| **News / COVID-19 / Financial / Health** | **No** to each. |
| **Data safety** | See exact checklist below. |
| **Government apps** | **No.** |

### Exact Data Safety Form Answers
- **Does your app collect or share any of the required user data types?** → **Yes** (only if users opt in to optional cloud sign-in / backup / shared courses).
- **Is all of the user data collected by your app encrypted in transit?** → **Yes** (HTTPS/TLS via Supabase).
- **Do you provide a way for users to request that their data is deleted?** → **Yes** → Delete account URL: `https://jarendamm.github.io/hyzercaddy/account-deletion.html`.
- **Data types collected (all optional, never shared with third parties):**
  - **Personal info → Email address:** Collected (optional), for **Account management**, encrypted in transit.
  - **Personal info → Name:** Collected (optional, only if user syncs Personal Cloud Backup or joins a Live League), for **App functionality**.
  - **App activity / Other user-generated content (Course/Round/Bag/Caddy data):** Collected (optional, only when user taps Sync Backup, publishes a Shared Course, or submits Live League scores), for **App functionality**.
- **Not collected:** Location, Photos/Videos (camera QR frames stay strictly on-device and are never stored/uploaded), Audio, Contacts, Financial info, Device/Advertising IDs.

---

## Step 5: Store Listing Assets & Copy (Ready to Paste)

Ready-to-upload Play Store graphics are in `assets/store/`:
- **App icon (512×512 PNG):** `assets/store/play-icon-512.png`
- **Feature graphic (1024×500 PNG):** `assets/store/play-feature-graphic-1024x500.png`
- **Phone screenshots:** Use any 2–8 screenshots from your Android phone (or from `docs/device-testing-guide.html`).
- **App category:** `Sports`

**Short description (≤ 80 chars):**
> Offline-first disc golf scorecard, tee/basket randomizer, Caddy Book & leagues.

**Full description:**
> HyzerCaddy is a fast, offline-first disc golf scorecard, personal Caddy Book, and club league companion built for real courses with multiple tees, movable baskets, and poor cell signal.
>
> • Offline-First Scorecard: Intuitive ghost-Par scoring, 1-tap All Par / Rest Par, customizable scorecard layout, optional FWY / C1 / C2 / OB stats, shotgun starts, PDGA honors tee order, and mid-round latecomers.
> • Course Builder & Randomizer: Configure multi-tee and multi-basket holes with per-combo Par, Distance (ft/m), Elevation, and OB/Play Procedure notes. Randomize tee/basket combos or play saved layouts, and share courses offline via QR code.
> • Personal Disc Bag & Caddy Book: Manage your bag privately and save disc picks and shot notes per Tee → Basket combo, paired with live hole scoring averages.
> • Side Games & Club League Night: Skins with carry-overs, Match Play, Doubles A/B skill-pool draws, CTP & Bonus Ace Hole tracking, Bag Tags, 1v1 Putting League brackets, and Season Points with auto-calculated handicaps.
> • Optional Cloud Backup: Sign in with a one-time email code anytime to safely merge your personal data across devices or publish shared courses. Zero ads, zero tracking.

---

## Step 6: Upload to Internal Testing & Invite Your Friends

1. In Play Console → **Test and release → Testing → Internal testing**.
2. Click **Create new release** (if prompted about **Play App Signing**, click **Continue** to let Google manage the app signing key while EAS keeps your upload key).
3. Upload the `.aab` downloaded in Step 3, enter brief release notes (e.g. `Initial internal test build`), click **Next → Save → Start rollout to Internal testing**.
4. Switch to the **Testers** tab:
   - Create an email list (e.g. `Disc Golf Friends`) and enter your friends' Gmail addresses (up to 100 testers).
   - Check the list and click **Save changes**.
   - Click **Copy link** under *How testers join your test* and send that link to your friends!
5. Friends tap the link → **Accept invite** → **Download it on Google Play**.
   - *Tip:* Make sure each friend is signed into the Play Store with the same Gmail address you added to the list.

---

## Step 7 (Optional): One-Command Future Updates via `eas submit`

After your first manual `.aab` upload in Step 6, you can automate future Internal Testing releases:

1. In Play Console → **Setup → API access** (or Google Cloud Console linked project), create a Service Account with **Release to testing tracks** permission and download its JSON key.
2. Save that JSON key as `google-play-service-account.json` in the repo root (it is already in `.gitignore` so it will never be committed!).
3. For every future update, just run:

```powershell
npx eas-cli build --platform android --profile play-internal --auto-submit
```
(Or run `npm run build:android:play-internal` followed by `npm run submit:android:play-internal`.)
