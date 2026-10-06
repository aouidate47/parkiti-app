---
name: parkiti-bugfix-security-workflow
description: 'Use when fixing bugs, hardening security, or testing driver and guard workflows in the Parkiti Expo/Firebase app. Covers root-cause debugging, Firestore/API/function access controls, isolated emulator tests, and honest device verification.'
argument-hint: 'Describe the bug, security concern, or app workflow to investigate'
---

# Parkiti Bug Fix, Security, and Workflow Testing

Use this workflow to investigate and fix a concrete Parkiti app issue, review a security boundary, or verify an end-to-end driver or guard flow. Keep changes focused on the requested behavior and preserve unrelated work in the repository.

## Procedure

1. **Set the scope and safety boundary.** Identify the affected user role, workflow, and owning code path. Read the relevant app screen/service, backend route or Cloud Function, Firestore rules, neighboring tests, and repo instructions. Do not print or expose `.env` contents, credentials, tokens, or production data. Do not point tests at production, deploy rules/functions, or make live payment or messaging calls without explicit authorization.

2. **Reproduce and trace.** State a falsifiable local hypothesis for the failure or security weakness and name the cheapest check that could disprove it. Trace data and authorization from the app through Firebase/API/functions to the persisted state or response. For security issues, verify both the intended user's access and a different or unauthenticated user's denial where relevant; do not treat client-side checks as authorization.

3. **Make the smallest root-cause fix.** Follow existing patterns and keep public interfaces stable unless the issue requires a contract change. Validate untrusted inputs and enforce role/ownership constraints at the trusted backend or Firestore-rules boundary. Avoid logging secrets or sensitive personal/payment data. Add or update a focused regression test for the demonstrated bug or access-control case.

4. **Run focused checks, then the relevant suites.** Start with the narrowest test that can falsify the fix. Run `npm run test:unit` for location/notification behavior and `npm run test:workflow` for reservation, cash confirmation/dispute, QR validation, cancellation/refund, capacity concurrency, live status, and access-control workflows as applicable. The workflow suite requires the local Firestore emulator described in `tests/README.md`; it uses the `demo-parkiti-workflow` project at `127.0.0.1:8189` and clears that emulator's data. Verify the target is local before running it. Restart the emulator after changing `firestore.rules`.

5. **Check the app flow at the level available.** If no specific journey is requested, prioritize a driver-to-guard journey: the driver creates or views a reservation, then the guard sees and acts on that reservation. Run the app with the project's Expo scripts and manually exercise the affected role-based flow when a suitable simulator or device is available. The emulator tests do not verify visual interaction, real GPS, camera/QR hardware, push delivery, or live payment-provider behavior. Use two device sessions when a workflow needs both driver and guard; use a development build for Android remote push. Never claim these checks passed unless they were actually performed.

6. **Review the result and report clearly.** Inspect the final diff for scope, accidental secret exposure, and regressions. Summarize the root cause, fix, security impact, exact checks run, and any unverified device/provider/deployment requirements. Distinguish confirmed vulnerabilities from hardening recommendations. Mention deployment requirements without deploying them.

## Parkiti-specific verification notes

- Use `tests/README.md` for the exact local Firestore emulator command and documented test limitations.
- Changes to `firestore.rules` and `functions/` are not deployed automatically. Report this when relevant; do not deploy without explicit authorization.
- A passing local workflow suite is not proof of real device delivery or production configuration correctness.
