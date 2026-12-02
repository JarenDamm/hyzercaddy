# Native offline validation for issue #2

For Android build, installation, and concrete test cases, follow the [Pixel 9 step-by-step guide](pixel-9-testing.md).

Status: **pending on both platforms**. This Windows workspace has no Android SDK/device bridge and no iOS runtime. Automated component tests, desktop SQLite tests, and bundle exports do not complete this checklist.

**Policy update (2026-12-02):** Early vertical-slice PRs (#2–#11) are no longer blocked from merging to `main` on iOS hardware access. Each slice merges on passing automated checks, iOS/Android JS exports, and available Android verification; full both-platform runtime sign-off (including physical/simulator iOS validation) is gated in Issue #12.

Use a standalone preview build with bundled JavaScript, not a development build that depends on Metro. Android target: the user's Pixel 9. iOS target: a physical device or simulator on macOS; access remains unconfirmed. The Expo project and Android signing key were provisioned on September 17, 2026. See the [Android preview build record](android-preview-2026-09-17.md) for build status and pending device checks.

For each platform, record device/OS, build identifier, date, and result:

- Install and launch the preview once, then force-close it and enable airplane mode before starting the first round.
- Cold-launch offline. Add two named players and start Practice Pines.
- Verify shared tee/basket details and independent scores. Reject zero and fractional strokes.
- Save a score, skip another player's hole, and navigate. Confirm totals include only scored holes and their par.
- Force-close after the saved indicator appears, reopen offline, and confirm names, scores, skipped/unplayed state, hole selection, and totals.
- Clear/edit a score and repeat the restart check.
- Check keyboard visibility, scrolling with several players, large system text, screen-reader labels, and Android back/iOS modal dismissal.
- Record any native persistence or layout failures before marking issue #2 complete.

The app currently holds one active round and offers no deletion or history. Preserve that round during testing; uninstalling or clearing storage resets app data. Install updates over the existing app using the same signing key. Failed-write behavior is covered by automated tests; manual storage-failure testing is optional if the runtime permits it safely.
