# Test HyzerCaddy on a Pixel 9

This guide installs a standalone Android APK directly on your phone and checks offline scoring. It does not publish to Google Play. You do not need Android Studio, a USB cable, or USB debugging for this route.

## Start here: use the existing preview

The September 17 preview build completed successfully. Open [Download APK](https://expo.dev/artifacts/eas/Y6-J8d3kgWwBacBEXfCFzYDRcW9rD27rHFFBxhX_E94.apk) on your Pixel 9, then continue at **3. Install on your Pixel**. You can skip computer preparation and building when testing this artifact. See the [build record](android-preview-2026-09-17.md) for its source and build identifier.

If already installed, continue at **4. Start a round with no connection**. If you already have a saved round, preserve it and use the recovery checks in section 6. Installation and device-test results are still unconfirmed; the completed build alone does not establish that those checks pass.

Sections 1–2 are for creating a replacement build after source changes. No replacement is needed to test the existing preview.

Native testing is still pending. Completing these steps supplies Android evidence for [issue #2](https://github.com/JarenDamm/hyzercaddy/issues/2); iOS requires separate testing.

## 1. Prepare your computer

1. Create an [Expo account](https://expo.dev/signup), or use an existing account.
2. Install Node **24.21.0**, the version pinned in `.nvmrc`. Open a new PowerShell window afterward.
3. Open the repository and verify your Node version:

   ```powershell
   cd C:\Projects\hyzercaddy
   node --version
   git status --short
   ```

   Node should report `v24.21.0`. The local folder rename to `hyzercaddy` is complete. Preserve any unrelated local changes.

4. While PR #16 is unmerged, use its branch:

   ```powershell
   git switch issue-2-offline-scorecard
   ```

   After it merges, use an up-to-date `main` instead. Record the source commit so results identify exactly what was tested:

   ```powershell
   git rev-parse HEAD
   npm.cmd ci
   ```

   The `.cmd` suffix avoids Windows PowerShell's unsigned `npm.ps1` restriction.

## 2. Build the standalone APK

1. Sign in to Expo from PowerShell:

   ```powershell
   npx.cmd eas-cli login
   ```

2. Start the build:

   ```powershell
   npx.cmd eas-cli build --platform android --profile preview
   ```

3. On the first build, follow the prompts to create/link the HyzerCaddy project under your Expo account. If prompted to generate a new Android signing keystore, choose **Yes** and let EAS manage it. Keep using that project and signing key for subsequent updates.
4. Wait for the build to finish. Open the build URL printed in the terminal and retain it with your test results. A build failure means there is no installable artifact yet; capture its failed step and logs.

The committed `preview` profile creates an APK with JavaScript bundled into the app. Use **preview**, not **development**, for offline startup tests. EAS may add its project ID to `app.json`; retain this configuration change for review. No Supabase account, Google Play account, or app login is needed for this sample.

Cloud builds use your Expo account's available build allowance. GitHub Actions billing is separate. Check the Expo dashboard if a build is blocked by quota or account setup; do not assume a paid upgrade is required.

## 3. Install on your Pixel

1. Open the completed build's installation link on your Pixel, or scan its QR code.
2. Download the `.apk`, then open the downloaded file.
3. If Android asks, open **Settings** from the prompt and enable **Allow from this source** for the browser or file manager opening the APK. Return to the download and tap **Install**. You can turn that permission off again afterward.
4. Open **HyzerCaddy**. Expect the fictional **Practice Pines** sample course and player-name setup.

For later builds, install the new APK over the existing app to retain the scorecard. If Android rejects an update, record the message and check that the application ID and signing key match. Uninstalling or clearing storage deletes the local round.

## 4. Start a round with no connection

These examples assume a fresh installation with no saved round. The preview keeps one round and has no in-app reset/history yet. If a round already exists, use it for persistence checks; only clear app storage if you deliberately want to discard its data and repeat fresh setup.

1. Close the app: long-press its icon, tap **App info**, then **Force stop** and confirm.
2. Enable airplane mode. Explicitly turn **Wi-Fi off** too, since Android can leave Wi-Fi enabled in airplane mode.
3. Open HyzerCaddy while still offline.
4. Enter **Alex** as Player 1. Tap **Add player** and enter **Taylor** as Player 2.
5. Tap **Start sample round**.
6. Confirm Hole 1 shows **Pine tunnel**, **Short** tee, **Short** basket, and **Par 3**. Both players should be unplayed, with no scored holes yet.

## 5. Check scoring and totals

1. Tap Alex's score. Enter `0` and tap **Save score**. Expect a positive-whole-number error, with nothing saved. Also try `1.5` by pasting it if the numeric keyboard has no decimal key; expect rejection.
2. Replace the input with `4` and save. Wait for **Saved on this device**. Alex should show **4 strokes**, **+1**, and **1 played**. Taylor remains unplayed.
3. Tap Taylor's score, enter `3`, and save. Taylor should show **3 strokes**, **E**, and **1 played**.
4. Tap **Next hole**. Confirm **Meadow bend**, **Long** tee, **Middle** basket, and **Par 4**.
5. Enter `5` for Alex and save. Alex's total should be **9 strokes**, **+2**, and **2 played**.
6. Open Taylor's score and tap **Skip hole**. Taylor should remain **3 strokes**, **E**, and **1 played**, with **1 skipped**. The skipped hole's par must not affect that total.

## 6. Prove offline recovery

1. On Hole 2, wait for **Saved on this device**. Capture a screenshot of the scorecard.
2. Force-stop HyzerCaddy through **App info** again. Keep airplane mode on and Wi-Fi off.
3. Reopen the app. Expect Hole 2, the same names and selections, Alex's `5`, Taylor's **Skip**, and unchanged totals.
4. Go to **Previous hole**. Confirm Alex's `4` and Taylor's `3` survived too.
5. Open Alex's score and tap **Clear score**. Alex's Hole 1 becomes unplayed; their total becomes **5 strokes**, **+1**, and **1 played**, from Hole 2 alone.
6. Enter `3` for Alex on Hole 1. Their total becomes **8 strokes**, **+1**, and **2 played**.
7. Wait for the saved indicator, force-stop, and reopen offline again. Confirm that edit persisted and Hole 1 is still selected.
8. Visit Hole 3 without entering scores. Confirm unplayed holes do not add strokes or par, and the round is marked incomplete.

Do not uninstall the app during these checks: this tests restart recovery, not recovery after deleting app data.

## 7. Check usability

- Open a score editor and use Android's Back gesture/button. It should close the editor without changing the score.
- Confirm the keyboard does not hide the score input or prevent reaching **Save score**.
- Increase system font size and check that labels and controls remain readable and reachable by scrolling.
- If using TalkBack, verify player score buttons and input fields have understandable labels.
- For a separate fresh setup, try several players and confirm that the player list scrolls.

## 8. Record your results

Copy this into the PR or issue when reporting results. Record a failure even if retrying later works; include reproduction steps and a screenshot where useful. Do not include account credentials or signing keys.

```text
Device: Google Pixel 9
Android version:
Test date:
Git commit:
Expo build URL / build ID:
Installed preview APK: pass / fail
Fresh round started in airplane mode with Wi-Fi off: pass / fail
Separate player scores and validation: pass / fail
Skipped/unplayed totals match examples: pass / fail
Force-stop and offline reopen retain scores and current hole: pass / fail
Clear/edit followed by offline reopen: pass / fail
Keyboard, scrolling, large text, Back gesture: pass / fail / not tested
TalkBack: pass / fail / not tested
Failure steps, expected behavior, actual behavior:
```

Successful Android results complete only the Android portion of the [native validation checklist](native-validation.md).

## Troubleshooting and references

- **App asks for a development server:** rebuild with `--profile preview`. Do not use `npm start` or Expo Go for this standalone offline test.
- **PowerShell blocks npm/npx:** use `npm.cmd` and `npx.cmd` as shown above.
- **Wrong Node version:** install/select the pinned version and reopen PowerShell before retrying.
- **Build or install fails:** save the exact message and build URL before changing configuration.
- **Data is missing after restarting:** keep the installed app/data intact, record whether the saved indicator appeared, and report the exact sequence.

Official references: [Expo build setup](https://docs.expo.dev/build/setup/), [Android APK builds](https://docs.expo.dev/build-reference/apk/), and [internal distribution](https://docs.expo.dev/build/internal-distribution/).
