// ─────────────────────────────────────────────
//  FIREBASE CLOUD FUNCTION
//  onReservationCancelled — wallet refund logic
//
//  Deploy: firebase deploy --only functions
//  Place this in: functions/index.js (or merge into it)
// ─────────────────────────────────────────────

const functions = require("firebase-functions");
const admin     = require("firebase-admin");

// Only call initializeApp once (guard for merging into existing index.js)
if (!admin.apps.length) admin.initializeApp();

const db = admin.firestore();

/**
 * Triggered whenever a reservation document is updated.
 * When status changes to "cancelled":
 *   1. Refund price back to driver's walletBalance (wallet-only, no CMI call)
 *   2. Log a walletTransaction document
 *
 * Idempotency: Cloud Functions triggers are at-least-once, so this same
 * event can fire more than once for the same document change (retries
 * after a timeout, transient errors, etc). We guard against double-refunding
 * by checking a `refunded` flag on the reservation INSIDE the same
 * transaction that pays out the refund, so the check-and-set can't race.
 */
exports.onReservationCancelled = functions.firestore
  .document("reservations/{reservationId}")
  .onUpdate(async (change, context) => {
    const before = change.before.data();
    const after  = change.after.data();
    const { reservationId } = context.params;

    // Only act when status flips to "cancelled"
    if (before.status === "cancelled" || after.status !== "cancelled") return null;

    // Only refund wallet payments (especes are handled at the parking lot)
    if (after.paymentMethod !== "wallet") {
      console.log(`Reservation ${reservationId}: paymentMethod=${after.paymentMethod} — no wallet refund needed.`);
      return null;
    }

    const { driverId, amount, lotId } = after;
    if (!driverId || !amount) {
      console.error(`Reservation ${reservationId}: missing driverId or amount — skipping refund.`);
      return null;
    }

    const userRef        = db.collection("users").doc(driverId);
    const reservationRef = change.after.ref;

    try {
      // Run in a transaction to safely increment the balance AND guard
      // against a duplicate refund if this function retries/fires twice.
      await db.runTransaction(async (tx) => {
        // Re-read the reservation inside the transaction — this is the
        // source of truth for "has this already been refunded", checked
        // and set atomically alongside the balance update.
        const reservationSnap = await tx.get(reservationRef);
        if (!reservationSnap.exists) throw new Error(`Reservation ${reservationId} not found`);

        if (reservationSnap.data().refunded === true) {
          console.log(`Reservation ${reservationId}: already refunded, skipping duplicate refund.`);
          return;
        }

        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) throw new Error(`User ${driverId} not found`);

        const currentBalance = userSnap.data().walletBalance || 0;
        const newBalance     = parseFloat((currentBalance + amount).toFixed(2));

        // Update wallet balance
        tx.update(userRef, { walletBalance: newBalance });

        // Mark the reservation as refunded so a retry of this same event
        // (or any other trigger) can never pay it out twice.
        tx.update(reservationRef, {
          refunded:   true,
          refundedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // Log transaction
        const txRef = db.collection("walletTransactions").doc();
        tx.set(txRef, {
          userId:        driverId,
          reservationId,
          lotId:         lotId || "unknown",
          type:          "refund",
          amount:        +amount,         // positive = money back
          balanceBefore: currentBalance,
          balanceAfter:  newBalance,
          method:        "wallet",
          reason:        "reservation_cancelled",
          createdAt:     admin.firestore.FieldValue.serverTimestamp(),
        });
      });

      console.log(`✓ Wallet refund of ${amount} DH → user ${driverId} for reservation ${reservationId}`);
      return null;
    } catch (err) {
      console.error(`✗ Wallet refund failed for reservation ${reservationId}:`, err);
      // Re-throw so Cloud Functions retries automatically
      throw err;
    }
  });