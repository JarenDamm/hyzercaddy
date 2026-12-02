# HyzerCaddy

Working app name: **HyzerCaddy**. The name is provisional and may change.

An offline-capable disc golf scorecard app for playing personal layouts or randomizing tee and basket selections per hole. Shared course information is reusable by everyone; one scorekeeper manages the group's round.

The first app slice supports an offline guest scorecard on a bundled fictional three-hole course. Add players, enter strokes or skip a hole, see running totals, and resume the saved round after reopening. It currently retains one round; course editing, randomization, layouts, and round history are later slices.

## Run

For installation and manual testing on your phone, follow the [step-by-step Pixel 9 testing guide](docs/pixel-9-testing.md).

Use Node 24.21.0 (see `.nvmrc`), then `npm ci`.

- Android: install Android Studio and its SDK, enable USB debugging on a connected device, then `npm run android`.
- iOS: on macOS with Xcode, run `npm run ios`.
- After installing a development build, `npm start` starts Metro for development. A development server is not an offline release build.
- For standalone testing, `eas build --platform android --profile preview` produces an APK using your configured Expo account. The `simulator` profile supports an iOS simulator build; physical iOS distribution requires signing. No cloud project or signing credentials are included.

`eas.json` defines development and standalone preview profiles. Sample course data is bundled and saves use device SQLite. No account or backend configuration is needed for this slice. Uninstalling the app removes its local scorecard.

## Verify

```sh
npm run lint
npm run typecheck
npm test -- --runInBand
npm run test:sqlite
npx expo install --check
npx expo export --platform android --output-dir dist/android
npx expo export --platform ios --output-dir dist/ios
```

CI runs these checks. The SQLite integration test uses Node's SQLite engine against a temporary file; component tests exercise scoring and recovery. Bundle exports verify JavaScript compilation, not native installation or runtime behavior.

Before closing [issue #2](https://github.com/JarenDamm/hyzercaddy/issues/2), run the [native offline checklist](docs/native-validation.md) on Android and iOS.

- [Domain language and product decisions](CONTEXT.md)
- [Technical plan, costs, and verification approach](docs/technical-plan.md)
- [Implementation issues and dependencies](docs/implementation-issues.md)
- [Session handoff — September 16, 2026](docs/handoff-2026-09-16.md)
