# React native + Javascript

PARKITI is an Expo mobile app for drivers and parking guards. It supports maps, reservations, cash and wallet payments, QR check-in, chat, ratings, live location, and notifications.

## Structure

- `App.js`, `src/screens`, `src/navigation`: mobile UI and navigation.
- `src/services`: authenticated API clients and authorized Firestore reads/profile operations.
- `functions`: retained Cloud Functions implementations, rating aggregates and push notifications; deploying these requires Blaze.
- `parking-api`: independent Express/Railway Git submodule for reservations, expiry/refunds, registration/OTP, Claude, CMI and owner tools.
- `firestore.rules`, `firestore.indexes.json`, `firebase.json`: Firebase access controls and deployment configuration.
- `app.json`, `eas.json`: Expo/native configuration.
- `tests`: local tests and credential/import scanners.

## Local setup

For a no-cost Expo Go phone test with fictional accounts and local Firebase emulators, follow [PILOT.md](PILOT.md). This mode does not load production environment files or require SMS, Railway or Firebase billing.

Install the app, Functions and API dependencies separately with `npm ci` in each directory. Functions and API declare Node 24; use that runtime for deployment. Copy each applicable `.env.example` to a local ignored `.env` and supply your own configuration.

Run `npm start` in the root for Expo. Run `npm start` in `parking-api` for Express. The API loads its own `.env`, independently of the shell's working directory, and fails with a configuration message when Admin credentials are missing.

Firebase client configuration and Expo `EXPO_PUBLIC_*` values are public. Private Anthropic, Meta, Firebase Admin and CMI credentials belong only in Railway/server settings. Never copy server credentials into the Expo project.

The existing Railway URL remains the default client API endpoint; override it with `EXPO_PUBLIC_API_BASE_URL` for a separate environment. Reservations use authenticated HTTP endpoints in parking-api, not Cloud Functions. Deploy the updated standalone API before running this mobile version. Supply server-side Firebase Admin credentials for the same project as the app.

Reservations do not require the Firebase Blaze plan. The API checks expired reservations every minute while running and catches up on startup, using the normal Firestore single-field index. Railway availability and hosting charges still apply, as do Firestore quotas. This change does not migrate Cloud Function push delivery, rating aggregation or guard reminders; in-app reservation notifications are written by the API itself.

## Security rollout

Read [SECURITY-REVIEW.md](SECURITY-REVIEW.md) before deploying. This patch intentionally requires coordinated backend, rules and mobile releases: old clients can no longer write reservation/payment records directly.

New registrations verify a six-digit Meta WhatsApp authentication code once, then sign in with a phone number and password; the code is not requested at every login. The shared login screen accepts phone numbers only. Phone numbers are normalized and mapped to an internal Firebase Auth identifier, so users do not need to enter an email. Email-only legacy accounts require migration or recovery before they can use phone-only login. Production signup requires an approved Meta authentication template and server-side Cloud API settings; set `OTP_ENABLED=true` and keep `OTP_REQUIRED=true` only after testing delivery. Keep Meta tokens and the OTP HMAC secret on the API host, never in Expo. The local pilot uses seeded accounts and does not send OTP messages.

The step-by-step tutorial remains available without the animated Parki mascot; the mascot is deferred for a future update.

CMI top-ups return a safe 503 until the official merchant-specific adapter is implemented and validated. Cash bookings and existing wallet balances remain supported. Do not invent CMI hashes or enable the old placeholder implementation.

## Checks

- `npm run lint`
- `npm run test:unit`
- `npm run test:api`
- `npm run test:workflow` (requires the isolated emulator)
- `node tests/check-imports.cjs`
- `node tests/security-scan.cjs --history`

See [tests/README.md](tests/README.md) for test isolation and limitations. Scanners report filenames/categories, never credential values.

## Git repositories

The root and `parking-api` have independent Git histories. Review both working trees. The submodule URL is the actual existing Git remote, not a JavaScript environment expression. Keep the submodule; commit and push backend changes first, then update the parent repository's gitlink so it points to a commit reachable from the backend remote. Review production deployments separately from Git pushes.
