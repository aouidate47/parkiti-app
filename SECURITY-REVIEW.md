# PARKITI local security review and rollout report

Review date: 2026-10-06. Local changes only. Both the root repository and the independent parking-api repository are on feature/my-change. No commit, push, merge, history rewrite, production data write or deployment was performed. Existing private .env files were not edited.

Handoff verification on 2026-10-08 confirmed both feature branches, unstaged local changes, clean diff whitespace checks, ignored environment-file variants and no tracked service-account files matching the checked patterns. The final import check resolved 349 references without failures. Test and bundle results below were obtained during implementation; no production services were exercised.

## 1. Problems fixed

The local API's circular Firebase Admin import, missing cors declaration, wrong package entry point and conflicting Firebase deployment definition are corrected. Claude requests no longer expose a private key in the mobile client. Reservation pricing, capacity, statuses, wallet deductions, refunds, arrival and notifications are now server-owned. Registration consumes server-verified OTP proof when required. CMI placeholder signing is removed and the integration fails closed. Misleading project documentation and duplicate unused server files in src/screens are cleaned up.

The review also repaired guard reminders to use parkingLots/users instead of an unused guards schema, allowed legitimate notification settings writes, preserved optional day-cap setup, added server-maintained public activity counts, added guard stay completion and owner dispute/cash-refund resolution, and secured public waitlist intake.

## 2. Files modified or added

Root configuration/documentation:
- .gitignore, .gitmodules, .env.example, README.md, SECURITY-REVIEW.md
- package.json, package-lock.json, eslint.config.js
- firebase.json, firestore.rules, firestore.indexes.json

Firebase Functions:
- functions/createReservation.js, functions/reservationCore.js, functions/index.js
- functions/reservationMessages.js, functions/reservationPush.js, functions/remindguardstoupdate.js

Mobile:
- src/config/api.js
- src/services/apiClient.js, reservations.js, auth.js, claudeService.js, firestore.js, liveLocation.js
- src/screens/DriverMapScreen.js, RegisterScreen.js, RequestGuardHistoryScreen.js, reservationScreen.js
- Removed src/screens/Functionswalletcancellation.js and src/screens/Onratingcreated.js after confirming no imports. The actual exported implementations in functions remain.

Root tests:
- tests/README.md, location-and-notifications.cjs, workflow.cjs
- tests/security-scan.cjs, check-imports.cjs

Inside the independent parking-api repository:
- .gitignore, .env.example, README.md, package.json, package-lock.json
- server.js, app.js, config/firebaseAdmin.js
- lib/security.js, payments.js, cmiAdapter.js
- routes/assistant.js, registration.js, cmiPayments.js, Owneradmin.js
- tests/api.cjs

The parent gitlink still references the existing submodule commit; its worktree is dirty because changes are intentionally uncommitted. Review the nested diff separately.

## 3. Security vulnerabilities fixed

- Removed the committed Anthropic key from current source and mobile requests.
- Added revoked-token checks, profile checks, bounded input, timeouts and shared server quotas to the assistant.
- Denied direct client reservation, wallet, ledger and notification creation/update privileges.
- Made price/capacity/wallet/inbox changes atomic; generated unpredictable tickets on the server.
- Added request-ID deduplication and a per-driver active reservation lock. Same request retries return the existing result.
- Made cancellation/refunds and CMI credits atomic and idempotent under concurrent requests.
- Restricted location visibility to the driver and the destination lot's assigned guard.
- Locked public aggregate/admin fields; enforced rating counterpart, status, integer stars, deterministic ID and immutability.
- Bound chat sender identity/role and timestamps; restricted notification updates to marking read.
- Added phone normalization, shared OTP budgets, expiry, serialized verification and one-use registration proof.
- Escaped payment form fields and matched exact callback redirect URLs. Redirects still cannot credit wallets.

## 4. Architecture

React Native uses Firebase Auth and permitted direct Firestore reads/profile/location/chat writes. Sensitive reservation operations use Firebase callable functions with Admin SDK access.

The Railway Express service remains independent and owns Anthropic, Meta WhatsApp registration, CMI and owner administration. There is no backend migration to a different platform. Providers and credentials remain server-side.

The submodule was preserved. Its actual existing remote, found in local Git configuration, replaced the invalid JavaScript expression in .gitmodules. A feature/my-change branch was created inside parking-api before editing it because it was initially on main.

## 5. Environment configuration

Only names are shown below. Templates contain blanks or safe non-secret defaults.

Mobile/root:
- EXPO_PUBLIC_FIREBASE_API_KEY
- EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN
- EXPO_PUBLIC_FIREBASE_PROJECT_ID
- EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET
- EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
- EXPO_PUBLIC_FIREBASE_APP_ID
- EXPO_PUBLIC_API_BASE_URL

Railway/API:
- FIREBASE_PROJECT_ID
- FIREBASE_CLIENT_EMAIL
- FIREBASE_PRIVATE_KEY
- ANTHROPIC_API_KEY
- ANTHROPIC_MODEL
- WHATSAPP_ACCESS_TOKEN
- WHATSAPP_PHONE_NUMBER_ID
- WHATSAPP_OTP_TEMPLATE_NAME
- WHATSAPP_OTP_TEMPLATE_LANGUAGE
- META_GRAPH_API_VERSION
- OTP_CODE_SECRET
- OWNER_UID
- OTP_ENABLED
- OTP_REQUIRED
- CORS_ORIGINS
- TRUST_PROXY_HOPS
- PORT

Reserved for the eventual verified CMI adapter:
- APP_URL
- CMI_STORE_KEY
- CMI_MERCHANT_ID
- CMI_GATEWAY_URL

The local API environment must use the required Firebase Admin identity/private-key variable names; do not substitute EXPO_PUBLIC Firebase values for service-account credentials. Rotate any previously configured provider credentials if they were real, even after removing their local configuration.

Functions use the deployed service account through Application Default Credentials; they do not need the Railway private key copied into their source or the mobile app.

## 6. Credentials to revoke/rotate

MANDATORY: revoke/rotate the Anthropic key previously in src/services/claudeService.js. The scan confirmed it in a reachable committed blob. Removal from today's worktree does not remove it from history, previous builds, clones or published artifacts.

The local ignored parking-api/.env contains private credentials, including a Stripe secret. No additional committed private credential was found by the heuristic scan of reachable history in either repository. This is not a claim about inaccessible remotes, external logs, backups, or previously distributed files.

Firebase web configuration, Google Maps client keys, Cloudinary cloud/preset names and Stripe publishable keys are public configuration, not server secrets. Configure appropriate provider restrictions; they were not indiscriminately removed.

No credential value is reproduced in this report.

## 7. Firebase changes

New exports: createReservation, reservationAction, expireReservations. Existing rating, cancellation-refund and push triggers remain. The legacy refund trigger checks refunded state and cannot double-refund new atomic cancellations.

createReservation uses trusted lot pricing and 30-minute billing blocks, the existing daily cap/20-percent default fee, integer minor-unit accounting, 30–1440 minute durations in 15-minute steps, driver role, online lot and coherent nonnegative capacity. It rejects a stale expected quote rather than silently charging another price.

reservationAction supports cash request/confirmation/dispute, guard check-in, driver arrival, cancellation and guard completion. A server-only expiry path releases eligible held capacity. Quotas apply per authenticated caller to callable operations. Existing cash/wallet concepts and inbox/push behavior are retained.

New protected collections include activeReservations and functionLimits; the API also uses apiLimits, otpChallenges and cmiEvents. Public activity totals increment in the booking transaction.

The expiry index is versioned in firestore.indexes.json. Verify any existing app query indexes in staging; the local emulator does not reproduce all production index requirements.

## 8. Firestore rules

Clients cannot create or mutate reservation/payment/wallet records or server notification content. Users cannot create their own privileged profile; the API provisions it atomically with the public profile after Auth creation. Role, phone verification, balances and aggregates are protected.

Guard lot creation is restricted to that guard's deterministic lot ID, validated initial capacity and pricing. Subsequent direct updates cover online state and walk-in occupancy only, preserving booked capacity.

Location sharing remains available during navigation to a lot, including navigation without a booking. Only that destination's guard and the driver can read it. Clearing navigation deletes the location document. Review real-device lifecycle behavior to ensure sharing stops as intended.

Rating and chat identities are checked against the actual reservation. Public profile edits remain limited to name/avatar/linked lot. Support intake timestamps/status and guard heartbeat timestamps are validated. Direct waitlist writes are replaced by the validated API endpoint.

## 9. CMI changes and blocker

The payment transaction service validates identity, request ID, amount precision/bounds, order, currency and provider transaction deduplication; it reads pending state inside the same transaction as wallet credit. Tests prove repeated/concurrent callbacks cannot credit twice.

The shipping CMI adapter always returns 503. No env flag can switch on placeholder signing. Complete the adapter only with the merchant-specific official request/callback signing field lists, canonicalization, algorithm, encoding, status codes, merchant binding, acknowledgement/retry semantics, provider IDs, sandbox credentials and official positive/negative test vectors.

See parking-api/README.md for the exact adapter contract. Live CMI is not claimed to work. Existing pending legacy orders need provider reconciliation; do not treat them as authenticated evidence.

Official merchant entry point: https://www.cmi.co.ma/fr/solutions-paiement-ecommerce

## 10. OTP changes

The mobile signup flow requests a Meta WhatsApp authentication template. Production registration requires a consumed phone-bound verification proof by default. Approve the copy-code authentication template, configure the Meta API and HMAC secret on the API host, then enable `OTP_ENABLED=true` while keeping `OTP_REQUIRED=true`.

The application code deadline is five minutes; each challenge permits five attempts. Shared limits survive process restarts/replicas and resends: one send/minute, five sends/hour/phone, ten checks/ten minutes/phone and IP quotas. Proofs last five minutes and are single-use.

OTP_REQUIRED=false is an explicit development-only escape hatch for unverified registration, recorded as phoneVerified:false. Never use it as a production workaround. Existing accounts are not retroactively verified. Lost successful registration responses should be recovered by signing in; provisioning errors require a fresh code.

Reference: https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/authentication-templates/copy-code-button-authentication-templates

## 11. Tests/checks

- JavaScript lint with ESLint 10: passed.
- Location/notification unit tests: 7 passed.
- Local HTTP/API tests: 9 passed, including Admin initialization with a generated certificate and no network credentials.
- Firestore emulator suite: 18 passed, including the final rules and public activity counts.
- Import/dependency resolution: 349 references checked, no missing/undeclared references.
- Offline Android JS/Hermes export: passed; no private credential pattern found in the exported bundle at the scan.
- Current source/history credential scan, .env ignore checks and diff whitespace checks performed.
- Provider calls in tests use doubles; payment transaction concurrency uses the real Firestore emulator.
- Local runtime: Node 20.20.2. API/Functions target Node 24; repeat staging CI on Node 24.
- No native APK/IPA build, physical device test, cloud callable transport test, production IAM validation, push receipt check or live provider transaction was performed.

## 12. Remaining constraints

CMI provider integration, Anthropic key rotation, real server credentials and Meta template approval/configuration are external prerequisites. The current local API environment lacks Admin credentials.

Existing data may lack explicit online state/pricing/coherent counters, public profiles/activity counts or active-reservation locks. Do not silently rewrite production data or assume old monetary records are trustworthy. Public historical activity counts require a reviewed backfill.

Push provider acceptance is not proof of device delivery; receipt monitoring remains outside this patch. Cloudinary's existing unsigned public upload preset still needs account-level file-type/size restrictions; no Cloudinary private key was found. Firebase Storage is initialized but profile uploads currently use Cloudinary.

Owner dispute resolution has a secured callable contract, not a new owner dashboard UI. Its real-world cash evidence and business decisions cannot be automated from source code.

The expiry scheduler handles up to 200 eligible records per run; review backlog and malformed records operationally. Real-time quotas are application limits, not a substitute for provider spend controls.

## 13. Manual preparation

1. Rotate the exposed Anthropic credential and configure the new key only on Railway.
2. Review changes in BOTH feature branches. Nothing has been committed.
3. Populate server variables and the public Expo config for a staging environment.
4. Configure and approve a Meta authentication copy-code template, assign a system-user token access to the WhatsApp business phone number, and set OTP server secrets.
5. Inspect/backfill legacy profiles, guard lot links, pricing/capacity and public activityCount with a separately reviewed Admin migration.
6. Reconcile existing live reservations and seed activeReservations/<driverUid> with their reservationId, or drain them before cutover. Resolve multiple active reservations rather than choosing silently.
7. Configure TTL for apiLimits.expiresAt and otpChallenges.expiresAt; review retention for location and audit records.
8. Assign the trusted owner role in Firestore and OWNER_UID on Railway. Clients cannot assign themselves that role.
9. Obtain the CMI integration package and validate the adapter in its sandbox.
10. Review Maps key and Cloudinary preset restrictions in their provider consoles.

## 14. Deployment requirements (not executed)

Railway: deploy parking-api as Express, run npm ci and npm start with Node 24, set the server variables and health check /health. It is removed from the Firebase functions codebases.

Firebase: review/deploy the functions, rules and indexes to the intended project only. Confirm service-account permissions and scheduled-function billing/configuration. New clients need the callable functions available, and hardened rules reject older direct-write app versions.

Expo: configure public settings for the same Firebase project/API, then build and distribute the mobile update. Preserve the existing navigation/design; the only new guard control is explicit stay completion in history. Coordinate a maintenance window/minimum supported version so there is no period of insecure legacy client writes.

Do not deploy only the mobile client or only the rules without planning this compatibility boundary.

## 15. Before production

Use staging to repeat tests on Node 24 and exercise driver/guard booking, cash confirmation/dispute, QR arrival, cancellation/refund, completion, expiry, OTP and assistant failures with real devices. Test provider sandbox signatures and replay/amount mismatch cases before any wallet top-up goes live.

Owner operations call reservationAction as a signed-in owner:
- resolveDisputePaid: reservationId, action and a reason; restores a paid booking with a new arrival deadline after operator investigation.
- resolveDisputeCancelled: reservationId, action, reason, cashRefundRequired boolean; releases held capacity without inventing a wallet refund.
- confirmCashRefund: reservationId, action, reason documenting physical repayment; clears the outstanding-cash-refund flag.

Keep CMI disabled until verified. Review all diffs and external prerequisites before authorizing any future commit, push or deployment.

## 2026-10-08 reservation hosting update

The attempted Firebase deployment was blocked by the project's Spark plan; reservation Functions were not deployed. The mobile reservation client now uses the existing parking-api HTTP service. This supersedes earlier callable deployment instructions for reservations. The standalone API owns booking and action transactions, verifies revoked Firebase ID tokens, enforces quotas and runs an index-independent expiry worker every minute while online. No new billing plan or Cloud Functions scheduler is required for these reservation operations. Deploying the updated API is still necessary; these local edits do not update Railway automatically. No commit or push was made for this migration.

In-app inbox messages and wallet refunds are handled directly. Other Functions (push delivery, ratings aggregation and guard reminders) are retained and are outside this reservation migration. Hosting downtime delays automatic expiry; Firestore and Railway quotas/costs still apply. Existing production data reconciliation and server credential requirements remain applicable.

Verification completed 2026-10-09: 21 workflow tests passed through the real local HTTP client and Express routes against a fresh isolated emulator; 16 API/notification regression tests passed, lint passed and 357 imports resolved. The test setup was corrected to use each standalone service's own Admin SDK references. One run on the long-lived emulator failed with a transaction timeout; the fresh-emulator run passed. No Railway deployment or device acceptance test was performed. Production security still requires the reviewed Firestore rules and consistent existing data.
