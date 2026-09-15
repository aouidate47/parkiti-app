// ─────────────────────────────────────────────
//  FIREBASE CLOUD FUNCTION
//  onRatingCreated — aggregates a new rating into the rated
//  user's publicProfiles/{uid} (and users/{uid}) doc.
//
//  Deploy: firebase deploy --only functions
//  Place this in: functions/index.js (merge with your existing
//  onReservationCancelled export)
// ─────────────────────────────────────────────

const functions = require("firebase-functions");
const admin     = require("firebase-admin");

if (!admin.apps.length) admin.initializeApp();

const db = admin.firestore();

/**
 * Triggered whenever a client creates a `ratings/{ratingId}` document
 * (see submitRating() in services/firestore.js — the client only ever
 * WRITES the rating itself, never the rated user's aggregate stats).
 *
 * This function does the privileged part: incrementing ratingSum/ratingCount
 * on the rated user's publicProfiles doc. It runs with the Admin SDK, so it
 * bypasses Firestore rules — which is exactly why the aggregation lives
 * here and not on the client (a client can't write another user's doc,
 * and shouldn't be trusted to do the arithmetic even if it could).
 *
 * Idempotency: Cloud Functions triggers are at-least-once, so this can
 * fire more than once for the same rating document (retries after a
 * timeout, transient errors, etc). Same pattern as onReservationCancelled:
 * a `processed` flag on the rating doc, checked and set inside the same
 * transaction that updates the aggregate, so a duplicate fire can't
 * double-count a rating.
 */
exports.onRatingCreated = functions.firestore
  .document("ratings/{ratingId}")
  .onCreate(async (snap, context) => {
    const { ratingId } = context.params;
    const rating = snap.data();
    const { ratedUserId, stars } = rating;

    if (!ratedUserId || !stars) {
      console.error(`Rating ${ratingId}: missing ratedUserId/stars — skipping.`);
      return null;
    }

    const ratingRef  = snap.ref;
    const publicRef  = db.collection("publicProfiles").doc(ratedUserId);
    const userRef    = db.collection("users").doc(ratedUserId);

    try {
      await db.runTransaction(async (tx) => {
        const ratingSnap = await tx.get(ratingRef);
        if (ratingSnap.data()?.processed === true) {
          console.log(`Rating ${ratingId}: already processed, skipping duplicate.`);
          return;
        }

        const publicSnap = await tx.get(publicRef);
        const prevSum   = publicSnap.exists ? (publicSnap.data().ratingSum   || 0) : 0;
        const prevCount = publicSnap.exists ? (publicSnap.data().ratingCount || 0) : 0;
        const newSum    = prevSum + stars;
        const newCount  = prevCount + 1;

        tx.set(publicRef, { ratingSum: newSum, ratingCount: newCount }, { merge: true });
        // Mirror onto users/{uid} too, in case you ever want to show a
        // guard/driver their own rating from a private, owner-only screen.
        tx.set(userRef, { ratingSum: newSum, ratingCount: newCount }, { merge: true });

        tx.update(ratingRef, { processed: true });
      });

      console.log(`✓ Rating ${ratingId} (${stars}★) aggregated for user ${ratedUserId}`);
      return null;
    } catch (err) {
      console.error(`✗ Rating aggregation failed for ${ratingId}:`, err);
      throw err; // re-throw so Cloud Functions retries automatically
    }
  });