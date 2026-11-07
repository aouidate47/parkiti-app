# Local checks

The workflow suite uses only project `demo-parkiti-workflow` at `127.0.0.1:8189`. It clears only that local demo project's data and never loads `.env`.

Start the installed emulator from the root in a separate terminal:

```powershell
java '-Duser.language=en' '-Duser.country=US' -jar "$env:USERPROFILE\.cache\firebase\emulators\cloud-firestore-emulator-v1.22.0.jar" --host 127.0.0.1 --port 8189 --project_id demo-parkiti-workflow --single_project_mode true --rules firestore.rules
```

Restart after changing rules. The English locale avoids the installed emulator's missing French resource bundle.

```text
npm run lint
npm run test:unit
npm run test:api
npm run test:workflow
node tests/check-imports.cjs
node tests/security-scan.cjs --history
```

The workflow suite runs the standalone API reservation/payment transaction services with the API's Firebase Admin dependency against the emulator. The actual mobile Firestore, reservation and HTTP-client modules call a local Express server; only ID-token verification is replaced with fixed test identities. Direct Firestore operations use separately authenticated driver, guard and unrelated-user client sessions against the actual rules. The suite checks parity with the retained Functions transaction source and tests the API expiry sweep without a cloud scheduler.

Coverage includes authoritative pricing, duration/role/availability validation, idempotent retries, final-space concurrency, refunds, cash confirmation/dispute, QR check-in, stay completion, expiry, owner dispute resolution, live status, settings/setup, notifications, location privacy, rating forgery and CMI callback concurrency.

API tests use local HTTP and in-memory database/provider doubles. The Admin initialization test generates an ephemeral certificate and makes no Firebase network request. OTP tests exercise expiry, attempt limits, resend limits, phone binding, and one-use proof consumption. No real SMS, Anthropic or CMI calls are made.

The credential scanner includes first-party source, configuration, ignored local environment files and logs; it skips dependency/cache directories and oversized files. `--history` scans reachable blobs in both local repositories, not unseen remote branches or external logs. Findings are heuristic; absence of matches is not proof of complete historical secrecy. Optional `--bundle <directory>` scans exported JS/Hermes bundle strings.

## Limits

These tests do not validate deployed IAM/configuration, real Firebase token verification, real GPS, camera/QR hardware, payment providers, push receipt delivery, or native Android/iOS binaries. Offline Expo export checks the JavaScript dependency graph and bundle, not an APK.

Use two physical device sessions and an Expo development build for driver/guard and push acceptance testing. Test a production-equivalent Node 24 runtime; local checks in this session used Node 20.20.2 and the installed Java emulator.

New bookings reserve lot capacity, not a numbered bay. Pending and paid bookings have a 30-minute arrival deadline. The server scheduler releases eligible expired bookings and refunds wallet payments. Awaiting/disputed cash payments require an owner decision; cash is never converted automatically into a wallet credit. Guards explicitly complete confirmed stays to release occupancy.
