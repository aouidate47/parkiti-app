// functions/createReservation.js
//
// Callable Cloud Function: creates a reservation and (for wallet payments)
// charges the wallet. The price is computed HERE from the lot's Firestore
// document — the app never sends the amount to charge, only what the driver
// chose. Requires firebase-functions v4+ (v2 API) and the Blaze plan.
//
// Add this line to functions/index.js:
//   exports.createReservation = require("./createReservation").createReservation;
//
// If functions/package.json has "type": "module", convert the require()
// calls below to import statements.

const crypto = require("crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");

if (!getApps().length) initializeApp();
const db = getFirestore();

const DURATION_MIN = 30;
const DURATION_MAX = 1440;
const DURATION_STEP = 15;
const TIME_ZONE = "Africa/Casablanca";

// ── Pricing (must match getLotPricing / calculateParkingCost in the app) ──
function getLotPricing(lot) {
  const p = lot.pricing || {};
  return {
    basePricePerHour: Number(p.pricePerHour ?? lot.pricePerHour ?? p.basePricePerHour ?? 5),
    dayCapPrice: Number(p.dayPrice ?? lot.dayPrice ?? p.dayCapPrice ?? 25),
    reservationFeePercent: Number(p.reservationFeePercent ?? 0.2),
  };
}

function calculateParkingCost(durationMinutes, pricing) {
  const { basePricePerHour, dayCapPrice, reservationFeePercent } = pricing;
  const blocks30min = Math.max(1, Math.ceil(durationMinutes / 30));
  const rawCost = blocks30min * (basePricePerHour / 2);
  const parkingCost = Math.min(rawCost, dayCapPrice);
  const reservationFee = Number((parkingCost * reservationFeePercent).toFixed(2));
  const total = Number((parkingCost + reservationFee).toFixed(2));
  return { parkingCost, reservationFee, total };
}

function formatDuration(minutes) {
  if (minutes >= 1440) return "Journée";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${m}`;
}

exports.createReservation = onCall(async (request) => {
  // 1. Who is asking — taken from the verified login, never from the payload.
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const uid = request.auth.uid;

  // 2. Validate what the app sent. Anything about price or identity is ignored.
  const {
    lotId, spotNumber, durationMinutes, paymentMethod,
    expectedAmount, routeDurationMinutes,
  } = request.data || {};

  if (typeof lotId !== "string" || !lotId) {
    throw new HttpsError("invalid-argument", "Missing lot.");
  }
  if (!["wallet", "especes"].includes(paymentMethod)) {
    throw new HttpsError("invalid-argument", "Invalid payment method.");
  }
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < DURATION_MIN ||
    durationMinutes > DURATION_MAX ||
    durationMinutes % DURATION_STEP !== 0
  ) {
    throw new HttpsError("invalid-argument", "Invalid duration.");
  }
  const spot = Number.isInteger(spotNumber) && spotNumber > 0 && spotNumber < 1000 ? spotNumber : null;
  const navMin =
    Number.isFinite(routeDurationMinutes) && routeDurationMinutes >= 0 && routeDurationMinutes <= 600
      ? routeDurationMinutes
      : null;

  const reservationRef = db.collection("reservations").doc();
  const ticketCode = `PKT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  // 3. One atomic transaction: price, availability, wallet, reservation, ledger.
  return db.runTransaction(async (tx) => {
    const lotRef = db.collection("parkingLots").doc(lotId);
    const userRef = db.collection("users").doc(uid);
    const [lotSnap, userSnap] = await Promise.all([tx.get(lotRef), tx.get(userRef)]);

    if (!lotSnap.exists) throw new HttpsError("not-found", "Lot not found.");
    if (!userSnap.exists) throw new HttpsError("failed-precondition", "User profile not found.");
    const lot = lotSnap.data();
    const user = userSnap.data();

    if ((lot.available || 0) <= 0) {
      throw new HttpsError("failed-precondition", "No spots available.", { code: "NO_SPOTS" });
    }

    const cost = calculateParkingCost(durationMinutes, getLotPricing(lot));

    // If the price the driver saw is out of date, stop instead of charging a different amount.
    if (typeof expectedAmount === "number" && Math.abs(expectedAmount - cost.total) > 0.01) {
      throw new HttpsError("failed-precondition", "Price changed.", {
        code: "PRICE_CHANGED",
        amount: cost.total,
      });
    }

    let newBalance = null;
    if (paymentMethod === "wallet") {
      const balance = Number(user.walletBalance || 0);
      if (balance < cost.total) {
        throw new HttpsError("failed-precondition", "Insufficient wallet balance.", {
          code: "INSUFFICIENT_BALANCE",
        });
      }
      newBalance = Number((balance - cost.total).toFixed(2));
    }

    const now = new Date();
    const timeStr = now.toLocaleString("fr-FR", { timeZone: TIME_ZONE });
    const estimatedArrival = navMin != null
      ? new Date(now.getTime() + (navMin + 20) * 60000).toLocaleString("fr-FR", { timeZone: TIME_ZONE })
      : "Inconnue";

    tx.set(reservationRef, {
      lotId,
      driverId: uid,
      driverName: user.name || "Conducteur",
      lotName: lot.name || "Parking",
      spotNumber: spot,
      amount: cost.total,
      parkingCost: cost.parkingCost,
      reservationFee: cost.reservationFee,
      estimatedArrival,
      paymentMethod,
      duration: formatDuration(durationMinutes),
      durationMinutes,
      ticketCode,
      guardId: lot.ownerId || null,
      status: paymentMethod === "wallet" ? "paid" : "pending",
      time: timeStr,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(Date.now() + 30 * 60 * 1000),
    });

    tx.update(lotRef, {
      reserved: FieldValue.increment(1),
      available: FieldValue.increment(-1),
      lastReservationId: reservationRef.id,
    });

    if (paymentMethod === "wallet") {
      tx.update(userRef, { walletBalance: newBalance });
      tx.set(db.collection("walletTransactions").doc(), {
        userId: uid,
        type: "payment",
        amount: -cost.total,
        balance: newBalance,
        lotId,
        reservationId: reservationRef.id,
        method: "wallet",
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      reservationId: reservationRef.id,
      ticketCode,
      amount: cost.total,
      parkingCost: cost.parkingCost,
      reservationFee: cost.reservationFee,
      newBalance,
      time: timeStr,
    };
  });
});