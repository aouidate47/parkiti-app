# Free local phone pilot

Use Expo Go on an iPhone or Android phone and a computer on the same trusted private Wi-Fi. No Railway, SMS, payment or app-store purchase is needed for this test. This is fictional demo data, not a public release. Firebase emulators accept test credentials; never expose their ports to the internet or use a public tunnel for them.

1. Start the local emulators from the project root (Node, Java and Firebase CLI required):
   `firebase emulators:start --project demo-parkiti-pilot --config firebase.pilot.json --only auth,firestore,storage`
2. In a second terminal: `npm run pilot -- YOUR_COMPUTER_WIFI_IPV4`
3. On your phone, open `http://YOUR_COMPUTER_WIFI_IPV4:3001/health`. It must show `{"ok":true}`. If it cannot connect, check Wi-Fi isolation and Windows private-network firewall permissions. Do not open router ports.
4. Open Expo Go using the QR code printed by Expo. On iPhone, scan with Camera. If prompted, allow local-network access. Expo Go must support the project's Expo SDK version. If Expo offers a development-build QR instead, press `s` in its terminal to switch to Expo Go.

Test logins (do not create new accounts):

| Role | Phone | Password |
|---|---|---|
| Driver | 0600000001 | Pilot-Only-2026! |
| Guard | 0600000002 | Pilot-Only-2026! |

These public test passwords work only in the local demo Authentication emulator. Public registration remains protected by OTP requirements; no SMS verification is bypassed in the real app. Existing environment files are not edited or loaded by the pilot launcher. Pilot mode uses a separate Firebase app name to keep its saved login separate, and is rejected in release builds.

## First journey

1. Sign in as the guard. Complete parking setup near your actual test location, with a small capacity and normal pricing, then make it online.
2. Sign out and sign in as the driver. Find that test parking and reserve with cash.
3. Note the ticket code. As the guard, request cash confirmation; as the driver, confirm the fictional payment.
4. As the guard, validate the ticket and complete the stay. Verify availability returns to its original count.
5. Make another reservation and cancel it; verify capacity is restored.

One phone can switch accounts for most steps. Camera QR scanning needs a second screen/device to display the ticket. Use only pretend cash. ID photos in the pilot are stored only in the local Storage emulator; do not upload real identity documents. Do not test top-ups, AI, SMS, profile photo uploads or real customer accounts. Push delivery and rating aggregation are outside this local pilot. Location permissions and camera behavior still need physical-device verification; iPhone tests do not replace Android tests.

Keep both terminals and the computer running. Ctrl+C stops each terminal. Emulator data is disposable and starts empty after restart; the launcher recreates test accounts without overwriting an existing test session. The API and Expo use ports 3001 and 8081; Firestore, Auth and Storage use 8188, 9099 and 9198. Normal `npm start` keeps the regular project configuration.

## Phone registration

New signups use a phone number and password. The app requests a six-digit WhatsApp code; the API verifies the code and consumes a phone-bound proof before creating the account. New accounts sign in with the phone number and password. Existing email accounts and older phone-derived accounts remain supported.

The local pilot disables outbound OTP and provides seeded accounts, so it does not exercise new registration. Real signup requires an approved Meta WhatsApp authentication template and the server-side Meta settings, with `OTP_ENABLED=true` and `OTP_REQUIRED=true` on the production API. Configure credentials only in the API host, never in Expo. No production Meta or Firebase flow was exercised here.
