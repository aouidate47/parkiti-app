# Remove Parkiti demo mode

Demo mode is active only when `EXPO_PUBLIC_DEMO_MODE=true`. It is enabled in the
`preview` and `preview-arm64` EAS profiles and is absent from `production`.

Demo behavior:

- WhatsApp OTP is skipped; the code is always `123456`.
- The wallet starts at 500 MAD and test top-ups of 50, 100, or 200 MAD are local.
- Reservations and wallet payments are local, with no backend call.
- Backend OTP, registration, payment, reservation, and assistant calls are mocked.
- A small `MODE DÉMO` banner is visible.
- Firebase Auth and Firestore remain active. Demo-created accounts have a local
  profile because Firestore rules only allow the registration backend to create
  `users/{uid}`.
- Demo reservations are device-local and cannot be seen by a guard device.
- If the Firebase project has no parking lots, a local fallback lot list is used.

## Created files

Delete:

- `src/demo/isDemoMode.js`
- `src/demo/demoAuth.js`
- `src/demo/demoWallet.js`
- `src/demo/demoReservations.js`
- `src/demo/mockServer.js`
- `src/demo/DemoBanner.js`
- `REMOVE_DEMO.md`

After removing the hooks below, delete the now-empty `src/demo/` directory.

## Modified files and exact cleanup

Every demo hook is wrapped in `DEMO-ONLY` / `END DEMO-ONLY` markers. Remove the
marked blocks and any import that becomes unused.

1. `eas.json`
   - Remove `EXPO_PUBLIC_DEMO_MODE` from `build.preview.env` and
     `build.preview-arm64.env`. Keep `production` unchanged.

2. `App.js`
   - Remove the `DemoBanner` import block.
   - Remove the `DemoBanner` render block.

3. `src/services/apiClient.js`
   - Remove demo imports and the `if (isDemoMode()) return mockApiResponse(...)`
     early return.

4. `src/services/auth.js`
   - Remove demo imports.
   - Remove the demo branches in `sendPhoneVerificationCode`,
     `verifyPhoneVerificationCode`, and `registerPhoneUser`.
   - Remove the local-profile fallback in `getUserProfile`.

5. `src/services/reservations.js`
   - Remove demo imports.
   - Remove the demo branches from `createReservation` and `reservationAction`.

6. `src/services/firestore.js`
   - Remove demo imports.
   - Remove the local `submitRating` branch.

7. `src/navigation/AppNavigator.js`
   - Remove demo imports.
   - Remove the missing-profile fallback after `getDoc` and the fallback in the
     `catch` block.

8. `src/screens/WalletScreen.js`
   - Remove demo imports.
   - Remove the demo profile subscription branch and restore the original
     `onSnapshot` effect.
   - Remove the demo note and demo CTA label.
   - Remove `DemoTopUpSheet`.
   - Restore the real modal line to:
     `{checkout && <TopUpModal visible initialAmount={amount} onClose={()=>setCheckout(false)} onSuccess={()=>Alert.alert('Portefeuille','Recharge confirmée.')}/>}`

9. `src/screens/reservationScreen.js`
   - Remove demo imports.
   - Remove the demo wallet subscription branch and restore the original
     `onSnapshot` effect.
   - Remove the demo cash-reservation subscription branch.
   - Remove the demo early return before the real wallet refresh.

10. `src/screens/RegisterScreen.js`
    - Remove demo imports.
    - Remove the demo OTP hint and the `demoHint` style block.

11. `src/screens/DriverMapScreen.js`
    - Remove demo imports.
    - Remove local reservation restore, ticket `hasReservation`, local
      reservation subscription, local arrival data, and fallback-lot blocks.

## Verify removal

Run this from the project root:

```powershell
Get-ChildItem -Recurse -File -Include *.js,*.json,*.md | Where-Object { $_.FullName -notmatch '\\node_modules\\|\\.git\\|\\.expo\\' } | Select-String -Pattern 'DEMO-ONLY|EXPO_PUBLIC_DEMO_MODE|src/demo|demo-res-'
```

The command must return no results after removal.

Then run:

```powershell
npm run lint
npm run test:unit
```

## Demo build commands

```powershell
npx eas-cli build --platform android --profile preview
```

For the smaller arm64-only APK:

```powershell
npx eas-cli build --platform android --profile preview-arm64
```

## Production notes

- Do not add `EXPO_PUBLIC_DEMO_MODE` to the `production` profile.
- Real OTP, CMI, and reservation transactions require the backend.
- Rating aggregation needs a deployed Cloud Function (Blaze plan).
- Guard CIN upload uses Firebase Storage and guard setup writes `users/{uid}` and
  `parkingLots/{lotId}`; demo-created accounts cannot complete guard setup under
  the current Firestore rules.
- Push notification delivery requires a server-side sender.
