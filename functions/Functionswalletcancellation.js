const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");

if (!admin.apps.length) admin.initializeApp();

const db = admin.firestore();

exports.onReservationCancelled = onDocumentUpdated(
  "reservations/{reservationId}",
  async (event) => {
    const before = event.data?.before?.data();
    const after = event.data?.after?.data();
    const reservationRef = event.data?.after?.ref;
    const reservationId = event.params.reservationId;

    if (!before || !after || !reservationRef) return null;
    if (before.status === "cancelled" || after.status !== "cancelled") return null;
    if (after.paymentMethod !== "wallet") return null;
    if (before.status !== "paid") return null;

    const { driverId, amount, lotId } = after;
    if (!driverId || typeof amount !== "number" || amount <= 0) {
      throw new Error(`Reservation ${reservationId} has invalid refund data`);
    }

    const userRef = db.collection("users").doc(driverId);

    await db.runTransaction(async (transaction) => {
      const reservationSnap = await transaction.get(reservationRef);
      if (!reservationSnap.exists || reservationSnap.data().refunded === true) return;

      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists) throw new Error(`User ${driverId} not found`);

      const currentBalance = Number(userSnap.data().walletBalance || 0);
      const newBalance = Number((currentBalance + amount).toFixed(2));
      const transactionRef = db.collection("walletTransactions").doc();

      transaction.update(userRef, { walletBalance: newBalance });
      transaction.update(reservationRef, {
        refunded: true,
        refundedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      transaction.set(transactionRef, {
        userId: driverId,
        reservationId,
        lotId: lotId || null,
        type: "refund",
        amount,
        balanceBefore: currentBalance,
        balanceAfter: newBalance,
        method: "wallet",
        reason: "reservation_cancelled",
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    });

    return null;
  }
);
