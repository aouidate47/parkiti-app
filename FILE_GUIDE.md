# PARKITI File Guide

This guide describes the tracked files in the current checkout and the role each plays. It covers the root app repository and the nested `parking-api` Git submodule; ignored files such as `.env`, `node_modules`, build outputs, and local secrets are intentionally not listed.

## Inventory Scope

The root app repository has **120 tracked paths**, one of which (`parking-api`) is a Git submodule pointer rather than a regular file. The submodule has **23 tracked files**. That is 142 regular tracked files across both repositories, plus the submodule pointer record. So the current Git inventory is not exactly 122. The `.expo` metadata under the backend is tracked but is local development metadata, not application source.

## Root App Repository

### Project, Environment, and Documentation

| File | Role |
|---|---|
| `.env.example` | Safe template showing client-side and local configuration variable names; contains no production credentials. |
| `.firebaserc` | Firebase CLI project aliases; `default` currently points to `marrakech-smart-parking`. |
| `.github/skills/parkiti-bugfix-security-workflow/SKILL.md` | Parkiti-specific guidance for debugging workflows and handling Firebase/API security changes. |
| `.gitignore` | Excludes local environments, credentials, dependencies, build output, and editor files from Git. |
| `.gitmodules` | Declares `parking-api` as a separate Git repository used as a submodule. |
| `.vscode/extensions.json` | Recommended VS Code extensions for this workspace. |
| `App.js` | Expo application entry point; loads the app navigation. |
| `README.md` | Project overview, setup instructions, release notes, and test commands. |
| `PILOT.md` | Instructions for running the isolated, local pilot with demo accounts and emulators. |
| `SECURITY-REVIEW.md` | Security findings, deployment risks, and rollout requirements for the app and backend. |
| `app.json` | Expo app identity, native permissions, icons, plugins, and iOS/Android configuration. |
| `babel.config.js` | Babel configuration used to transform JavaScript and React Native code. |
| `eas.json` | EAS build and store-submission profiles. |
| `eslint.config.js` | Repository lint rules. |
| `firebase.json` | Firebase deployment configuration for Firestore rules/indexes, Storage rules, Functions, and emulators. |
| `firebase.pilot.json` | Separate local Firebase emulator configuration for pilot Auth, Firestore, and Storage. |
| `firestore.indexes.json` | Composite Firestore indexes required by app queries. |
| `firestore.rules` | Server-enforced authorization and validation for Firestore documents. |
| `storage.rules` | Server-enforced access, file-size, and image-type rules for private guard ID uploads. |
| `metro.config.js` | Metro bundler configuration for the Expo / React Native app. |
| `package.json` | App dependencies and scripts for start, lint, and tests. |
| `package-lock.json` | Exact root app dependency versions for repeatable npm installs. |
| `parking-api` | Git submodule pointer to the independently versioned backend repository; its source files are listed below. |
| `render_pdf_pages.py` | Utility that rasterizes pages from a local PDF into PNG images; expects its source PDF to be present locally. |

### App Artwork and Web Assets

| File | Role |
|---|---|
| `assets/adaptive-icon.png` | Android adaptive launcher icon foreground artwork. |
| `assets/icon.png` | Main Expo application icon. |
| `assets/introlog.mp4` | Intro video shown by the splash / intro screen. |
| `logo/cmi.png` | CMI payment-provider logo used in wallet payment UI. |
| `logo/loginlogo.png` | PARKITI logo displayed on the login screen. |
| `logo/walletlogo.png` | PARKITI wallet branding used by wallet components. |
| `public/android-chrome-192x192.png` | 192px web/PWA icon. |
| `public/android-chrome-512x512.png` | 512px web/PWA icon. |
| `public/apple-touch-icon.png` | Apple touch icon for web links saved to a home screen. |
| `public/favicon-16x16.png` | 16px browser favicon. |
| `public/favicon-32x32.png` | 32px browser favicon. |
| `public/favicon.ico` | Multi-size browser favicon. |
| `public/site.webmanifest` | Web app name, icons, and install/display metadata. |
| `reservationpngs/blackparking.png` | Parking-status artwork used by the reservation screen. |
| `src/assets/1.png` | Numbered static image asset; no direct source import was found in the current app search. |
| `src/assets/2.png` | Numbered static image asset; no direct source import was found in the current app search. |
| `src/assets/3.png` | Numbered static image asset; no direct source import was found in the current app search. |
| `src/assets/4.png` | Numbered static image asset; no direct source import was found in the current app search. |
| `src/assets/5.png` | Numbered static image asset; no direct source import was found in the current app search. |
| `src/assets/pincolors/blackcolor.png` | Closed-parking marker artwork. |
| `src/assets/pincolors/greencolor.png` | High-availability parking marker artwork. |
| `src/assets/pincolors/redcolor.png` | Low/no-availability parking marker artwork. |
| `src/assets/pincolors/yellowcolor.png` | Medium-availability parking marker artwork. |

### Cloud Functions

| File | Role |
|---|---|
| `functions/.gitignore` | Excludes generated dependencies and local artifacts from the Functions package. |
| `functions/package.json` | Cloud Functions dependencies, Node runtime, and Firebase CLI scripts. |
| `functions/package-lock.json` | Locked Cloud Functions dependency versions. |
| `functions/index.js` | Initializes and exports the deployed Cloud Functions. |
| `functions/createReservation.js` | Callable reservation actions and scheduled expiry logic retained in the Functions deployment. |
| `functions/reservationCore.js` | Server-side reservation business logic used by the Functions implementation. |
| `functions/reservationMessages.js` | Builds reservation-related message and notification text. |
| `functions/reservationPush.js` | Reservation Firestore trigger that delivers push notifications. |
| `functions/Functionswalletcancellation.js` | Firestore trigger that refunds eligible wallet-paid cancellations; coordinate with API refunds to avoid duplicate behavior. |
| `functions/OnRatingCreated.js` | Rating-created trigger that aggregates rating totals onto user/public profile documents. |
| `functions/remindguardstoupdate.js` | Scheduled guard reminder notifications. |

### React Native Components

| File | Role |
|---|---|
| `src/components/BottomNavBar.js` | Persistent guard navigation bar with home, chat, reservations, scan, and menu actions. |
| `src/components/CarIcon.js` | Lightweight car marker rendered on the guard map. |
| `src/components/ParkiMascot.js` | Three-dimensional animated mascot component; currently unused in the UI and deferred for a future update. |
| `src/components/ParkiTutorial.js` | Reusable step-by-step tutorial overlay and launcher; current tutorials work without the mascot. |
| `src/components/TopUpModal.js` | Wallet top-up UI and provider WebView flow; real CMI payments remain disabled until the merchant adapter is implemented and verified. |
| `src/components/WalletCard.js` | Wallet balance and payment branding display. |

### App Configuration and Shared Data

| File | Role |
|---|---|
| `src/config/api.js` | Selects the app API base URL and protects the local pilot endpoint from release builds. |
| `src/config/avatars.js` | Available avatar identifiers and related lookup data. |
| `src/config/firebase.js` | Initializes Firebase client services and connects local pilot builds to emulators. |
| `src/config/helpTranslations.js` | Localized text for driver and guard help screens. |
| `src/config/i18n.js` | Language selection and translation hook/context. |
| `src/config/mapStyle.js` | Shared dark Google Maps style used by map screens. |
| `src/config/screenTranslations.js` | Screen-level translated strings and message helpers. |
| `src/config/theme.js` | Shared theme colors, tokens, and theme hook. |
| `src/config/translations.js` | Shared translated labels and localized UI strings. |

### Navigation

| File | Role |
|---|---|
| `src/navigation/AppNavigator.js` | Auth-aware root stack; chooses login, driver map, guard setup, or guard shell. |
| `src/navigation/GuardShell.js` | Persistent guard tabs, QR scanner modal, shared drawer, and guard screen content. |

### Screens

| File | Role |
|---|---|
| `src/screens/ChatScreen.js` | Reservation-linked conversation between driver and guard. |
| `src/screens/DrawerMenuScreen.js` | Shared navigation drawer and profile/menu actions. |
| `src/screens/DriverMapScreen.js` | Driver map, parking search, route display, live location, reservations, and arrival flow. |
| `src/screens/GuardChatsScreen.js` | Guard conversation list and unread chat count. |
| `src/screens/GuardDashboard.js` | Guard home/dashboard content, parking status, driver map, and occupancy actions. |
| `src/screens/GuardSetupScreen.js` | Initial guard parking setup, ID recto/verso capture, location, pricing, and terms acceptance. |
| `src/screens/HelpDriverScreen.js` | Driver help and tutorial entry points. |
| `src/screens/HelpGuardScreen.js` | Guard help and tutorial entry points. |
| `src/screens/HomeScreen.js` | Home content reachable from app navigation/menu. |
| `src/screens/LocationPickerScreen.js` | Full-screen map/search/GPS picker used to set a parking location. |
| `src/screens/LoginScreen.js` | Shared phone-only login for drivers and guards. |
| `src/screens/NotificationScreen.js` | User notification list and read-state actions. |
| `src/screens/ProfileInfoScreen.js` | Other user's public profile, rating summary, and profile details. |
| `src/screens/QrScanScreen.js` | Standalone QR scan screen retained in the repository; the active guard scanner is currently implemented in `GuardShell.js`. |
| `src/screens/RegisterScreen.js` | New account registration with six-digit WhatsApp phone verification. |
| `src/screens/RequestDriverHistoryScreen.js` | Driver reservation/request history. |
| `src/screens/RequestGuardHistoryScreen.js` | Guard reservation history, rendered as a guard-shell tab. |
| `src/screens/SavedPlacesScreen.js` | Driver's saved parking places. |
| `src/screens/SecurityScreen.js` | Account security actions, including password changes. |
| `src/screens/SettingsScreen.js` | User settings such as language and preferences. |
| `src/screens/SplashScreen.js` | Intro video and splash transition before navigation. |
| `src/screens/SupportScreen.js` | Support and contact/help content. |
| `src/screens/VerifyEmailScreen.js` | Verification UI for accounts that still use email verification. |
| `src/screens/WalletScreen.js` | Wallet balance, transactions, and top-up entry point. |
| `src/screens/reservationScreen.js` | Reservation checkout, duration/pricing display, and payment selection. |

### Client Services and Utilities

| File | Role |
|---|---|
| `src/services/apiClient.js` | Authenticated HTTP client for the standalone backend API. |
| `src/services/auth.js` | Login, registration handoff, profile lookup, and password/account auth helpers. |
| `src/services/claudeService.js` | Sends assistant requests through the backend rather than exposing provider credentials in the app. |
| `src/services/firestore.js` | Firestore profile, parking, chat, notification, and authorized workflow helpers. |
| `src/services/liveLocation.js` | Publishes and clears active driver location for the assigned guard. |
| `src/services/locationTracking.js` | Starts/stops shared foreground GPS and heading watchers. |
| `src/services/reservations.js` | Reservation HTTP client wrappers for backend-owned reservation actions. |
| `src/services/walletDisplay.js` | Wallet formatting and display helpers. |
| `src/utils/phone.js` | Moroccan phone validation/normalization and phone-to-internal-auth-ID mapping. |

### Tests and Audits

| File | Role |
|---|---|
| `tests/README.md` | Explains emulator isolation, test suites, and what local tests do not prove. |
| `tests/check-imports.cjs` | Checks that local JavaScript imports resolve. |
| `tests/location-and-notifications.cjs` | Unit tests for location and notification behavior. |
| `tests/password-change.cjs` | Tests password-change requirements and behavior. |
| `tests/pilot-config.cjs` | Ensures pilot API/Firebase configuration stays isolated from release builds. |
| `tests/security-scan.cjs` | Scans source/configuration and optionally Git history for credential-like strings. |
| `tests/wallet-display.cjs` | Tests wallet balance and transaction display helpers. |
| `tests/workflow.cjs` | Local Firestore/API workflow tests for reservations, payments, rules, notifications, and related flows. |
| `scripts/audit-ui-text.cjs` | Reports UI strings for copy/translation review. |
| `scripts/pilot-seed.cjs` | Seeds fictional data for the local pilot environment. |
| `scripts/pilot-start.cjs` | Starts the local pilot API and Expo app using a LAN address. |

## `parking-api` Git Submodule

These files belong to an independent backend repository. Commit/push backend changes there first; then update the parent app repository's `parking-api` pointer.

| File | Role |
|---|---|
| `parking-api/.env.example` | Safe server environment-variable template; no production secrets. |
| `parking-api/.expo/README.md` | Expo-generated directory note; unrelated to backend runtime behavior. |
| `parking-api/.expo/devices.json` | Local Expo development-device metadata; not backend or production application logic. |
| `parking-api/.gitignore` | Backend ignore rules for dependencies, local environment, and generated files. |
| `parking-api/README.md` | Backend setup, configuration, and deployment notes. |
| `parking-api/app.js` | Builds the Express app, middleware, and API routes without starting the listener. |
| `parking-api/config/firebaseAdmin.js` | Initializes Firebase Admin for the backend's project credentials. |
| `parking-api/lib/cmiAdapter.js` | Fail-closed CMI provider adapter placeholder; returns 503 until official merchant details and test vectors are implemented. |
| `parking-api/lib/payments.js` | Payment-session and transaction state logic, including callback verification flow. |
| `parking-api/lib/reservationCore.js` | Authoritative backend reservation, payment, capacity, and state-transition logic. |
| `parking-api/lib/reservationExpiry.js` | Finds and processes expired reservations/refunds. |
| `parking-api/lib/reservationMessages.js` | Reservation notification/message text builder shared with the Functions implementation. |
| `parking-api/lib/security.js` | Input validation, phone normalization, authentication helpers, and rate limiting. |
| `parking-api/package.json` | Backend dependencies, Node version, and run/test scripts. |
| `parking-api/package-lock.json` | Locked backend dependency versions. |
| `parking-api/pilot.cjs` | Starts the backend in local pilot mode with emulator-safe configuration. |
| `parking-api/routes/Owneradmin.js` | Owner-only administration and dispute/parking management endpoints. |
| `parking-api/routes/assistant.js` | Authenticated assistant endpoint proxied through the server. |
| `parking-api/routes/cmiPayments.js` | CMI session creation, callback, success, and failure routes. |
| `parking-api/routes/registration.js` | WhatsApp OTP challenges, verification proof, and account registration endpoints. |
| `parking-api/routes/reservations.js` | Authenticated HTTP routes that expose reservation service operations. |
| `parking-api/server.js` | Loads backend configuration and starts the Express HTTP listener. |
| `parking-api/tests/api.cjs` | API regression tests using local HTTP and provider/database doubles. |

## Notes

- The route calculator in the current driver/guard map code calls public OSRM; map rendering and routing are separate systems.
- `ParkiMascot.js` remains in the repository but is not currently rendered. The active tutorial is `ParkiTutorial.js`.
- `QrScanScreen.js` remains tracked, but the active guard QR flow is in `GuardShell.js`.
- The numbered images under `src/assets/` have no direct static import found in the current source search; verify their use before deleting them.
- `functions/` contains deployed Cloud Functions code, while `parking-api/` is the standalone HTTP backend. They have separate deployment and Git histories.
