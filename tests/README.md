# Local workflow tests

These tests use only `demo-parkiti-workflow` at `127.0.0.1:8189` and clear that local project's data. They do not load `.env` or access the production Firebase project.

Start the installed Firestore emulator in a separate PowerShell terminal from the project directory:

```powershell
java '-Duser.language=en' '-Duser.country=US' -jar "$env:USERPROFILE\.cache\firebase\emulators\cloud-firestore-emulator-v1.21.0.jar" --host 127.0.0.1 --port 8189 --project_id demo-parkiti-workflow --single_project_mode true --rules firestore.rules
```

The English locale avoids a missing French resource bundle in this emulator version. Restart the emulator after changing rules.

```powershell
npm run test:unit
npm run test:workflow
```

The workflow tests run the app's actual Firestore service with separate authenticated driver, guard and unrelated-user sessions against the actual local rules. They cover reservation creation, cash confirmation/dispute, QR validation, cancellation, wallet refund, server refund idempotency, concurrent final-space booking, concurrent confirmation/cancellation, live status delivery and access checks. GPS tests use a fake location provider to verify asynchronous watcher cleanup, not real GPS accuracy. Notification tests verify recipient selection, not device delivery.

## Deployment and device checks

Changes to `firestore.rules` and `functions/` are local until deployed to the intended Firebase project. Guard cancellation needs the updated rules; the existing refund trigger must be deployed for guard-initiated wallet refunds. The new `onReservationWritten` trigger sends reservation push messages, with persisted delivery claims and Expo ticket IDs. Expo accepting a ticket is not proof of device delivery; receipt monitoring is not included. A network failure after provider acceptance may still result in a retry/duplicate push.

Android remote push is unsupported in Expo Go in the installed Expo version. Use an Expo development build on a physical Android device. Two device sessions are still required for visual interaction, real GPS, camera/QR, foreground/background notifications and app restart checks. No live payment provider was exercised.

The numbered parking image is illustrative. New bookings reserve lot capacity, not a numbered bay.

Expired reservations can be cancelled but are not automatically released by a scheduler. Disputes retain capacity until manually resolved. Completing a stay and reconciling cash refunds still need a defined operator workflow.
