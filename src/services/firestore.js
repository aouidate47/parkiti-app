// ─────────────────────────────────────────────
//  FIRESTORE SERVICE
//  All database read/write functions
// ─────────────────────────────────────────────

import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  setDoc,
  onSnapshot,
  addDoc,
  serverTimestamp,
  query,
  where,
  runTransaction,
  arrayUnion,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";


export const createParkingLot = async ({
  name, streetName, capacity, normalPrice,
  latitude, longitude, ownerId, ownerName,
}) => {
  const price = Number(normalPrice) || 10;
  const ref = await addDoc(collection(db, "parkingLots"), {
    name,
    streetName,
    capacity,
    normalPrice: price,
    reservationPrice: Math.round(price * 1.5),
    tarif: price,
    pricing: { "1h": price },
    latitude,
    longitude,
    ownerId,
    ownerName,
    occupied: 0,
    available: capacity,
    reserved: 0,
    createdAt: serverTimestamp(),
  });
  return ref.id;
};

// ── NOTIFICATIONS ─────────────────────────────

export const sendNotification = async ({ uid, title, message, type = "system" }) => {
  await addDoc(collection(db, "notifications"), {
    uid,
    title,
    message,
    type,
    read: false,
    createdAt: serverTimestamp(),
  });
};

// ── PARKING LOTS ──────────────────────────────
export const subscribeToParkingLots = (onData, onError) => {
  const q = collection(db, "parkingLots");
  return onSnapshot(
    q,
    (snapshot) => {
      const lots = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      onData(lots);
    },
    (error) => {
      console.error("subscribeToParkingLots error:", error.code, error.message);
      if (onError) onError(error);
    }
  );
};

// services/firestore.js
export const subscribeToUserNotifications = (uid, callback, onError) => {
  const q = query(
    collection(db, "notifications"),
    where("uid", "==", uid)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const notifs = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      callback(notifs);
    },
    (error) => {
      console.error("subscribeToUserNotifications error:", error.code, error.message);
      if (onError) onError(error);
    }
  );
};

export const markNotificationRead = async (notifId) => {
  await updateDoc(doc(db, "notifications", notifId), { read: true });
};

export const getParkingLot = async (lotId) => {
  const ref = doc(db, "parkingLots", lotId);
  const snap = await getDoc(ref);
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

export const updateSpotCount = async (lotId, delta) => {
  const ref = doc(db, "parkingLots", lotId);
  return runTransaction(db, async (transaction) => {
  const snap = await transaction.get(ref);
  if (!snap.exists()) return;

  const data = snap.data();
  const newAvailable = Math.min(Math.max((data.available || 0) + delta, 0), Math.max(data.capacity - (data.reserved || 0), 0));
  const newOccupied = Math.max(data.capacity - newAvailable - (data.reserved || 0), 0);

  transaction.update(ref, {
    available: newAvailable,
    occupied: newOccupied,
    lastUpdated: serverTimestamp(),
  });
  });
};

// ── RESERVATIONS ──────────────────────────────

// Persist the inbox event with its state change, so a notification failure cannot
// make a committed reservation look unsuccessful and invite a duplicate retry.
const notifyInTransaction = (transaction, reservationId, uid, title, message) => {
  if (!uid) return;
  transaction.set(doc(collection(db, "notifications")), {
    uid, title, message, reservationId, type: "reservation", read: false,
    createdAt: serverTimestamp(),
  });
};

export const createReservation = async ({
  lotId, driverId, driverName, lotName, spotNumber,
  amount, parkingCost, reservationFee, estimatedArrival, paymentMethod,
  ticketCode, guardId, duration, durationMinutes, status, time,
}) => {
  if (auth.currentUser?.uid !== driverId) throw new Error("Connexion requise.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Montant invalide.");
  if (!["wallet", "especes"].includes(paymentMethod)) throw new Error("Paiement non pris en charge.");
  const reservationRef = doc(collection(db, "reservations"));
  await runTransaction(db, async (transaction) => {
    const lotRef = doc(db, "parkingLots", lotId);
    const lotSnap = await transaction.get(lotRef);
    if (!lotSnap.exists()) throw new Error("Lot not found");

    const userRef = doc(db, "users", driverId);
    const userSnap = paymentMethod === "wallet" ? await transaction.get(userRef) : null;

    const data = lotSnap.data();
    if (data.isOnline === false) throw new Error("Ce parking est fermé.");
    if (!data.ownerId) throw new Error("Gardien introuvable.");
    if ((data.available || 0) <= 0) throw new Error("No spots available");
    if (paymentMethod === "wallet") {
      const balance = Number(userSnap?.data()?.walletBalance || 0);
      if (balance < Number(amount)) throw new Error("Insufficient wallet balance");
    }

    transaction.set(reservationRef, {
      lotId, driverId, driverName, lotName, spotNumber: spotNumber || null,
      amount, parkingCost: parkingCost ?? null, reservationFee: reservationFee ?? null,
      estimatedArrival, paymentMethod, duration, durationMinutes: durationMinutes ?? null,
      ticketCode: ticketCode || null,
      guardId: data.ownerId,
      status: paymentMethod === "wallet" ? "paid" : "pending",
      time: time || null,
      createdAt: serverTimestamp(),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    transaction.update(lotRef, {
      reserved: (data.reserved || 0) + 1,
      available: Math.max((data.available || 0) - 1, 0),
      lastReservationId: reservationRef.id,
    });

    if (paymentMethod === "wallet") {
      const balance = Number(userSnap.data().walletBalance || 0);
      const newBalance = Number((balance - Number(amount)).toFixed(2));
      transaction.update(userRef, { walletBalance: newBalance });
      transaction.set(doc(collection(db, "walletTransactions")), {
        userId: driverId,
        type: "payment",
        amount: -Number(amount),
        balance: newBalance,
        lotId,
        reservationId: reservationRef.id,
        method: "wallet",
        createdAt: serverTimestamp(),
      });
    }
    notifyInTransaction(transaction, reservationRef.id, driverId, "Réservation créée 🎫", `Votre place au ${lotName} est réservée.`);
    notifyInTransaction(transaction, reservationRef.id, data.ownerId, "Nouveau conducteur 🚗", `${driverName} a réservé une place dans votre lot.`);
  });

  return reservationRef.id;
};

// Guard confirms a reservation
export const confirmReservation = async (reservationId) => {
  const ref = doc(db, "reservations", reservationId);
  return runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    if (!snap.exists()) throw new Error("Réservation introuvable.");
    const reservation = snap.data();
    if (reservation.guardId !== auth.currentUser?.uid) throw new Error("Gardien non autorisé.");
    if (reservation.status === "confirmed") return { id: snap.id, ...reservation };
    if (reservation.status !== "paid") throw new Error("Le paiement doit être confirmé avant l'arrivée.");
    if (reservation.expiresAt?.toMillis?.() <= Date.now()) throw new Error("Le délai d'arrivée est dépassé. Annulez la réservation pour libérer la place.");
    const lotRef = doc(db, "parkingLots", reservation.lotId);
    const lotSnap = await transaction.get(lotRef);
    if (!lotSnap.exists()) throw new Error("Parking introuvable.");
    const lot = lotSnap.data();
    if (Number(lot.reserved) < 1) throw new Error("Compteurs du parking incohérents.");
    transaction.update(ref, { status: "confirmed" });
    transaction.update(lotRef, {
      reserved: Number(lot.reserved) - 1,
      occupied: Number(lot.occupied || 0) + 1,
      lastReservationId: reservationId,
    });
    notifyInTransaction(transaction, reservationId, reservation.driverId, "Place confirmée ✅", `Le gardien a confirmé votre arrivée au ${reservation.lotName}.`);
    return { id: snap.id, ...reservation, status: "confirmed" };
  });
};


export const requestCashPaymentConfirmation = async (reservationId) => {
  const ref = doc(db, "reservations", reservationId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Réservation introuvable.");
    const r = snap.data();
    if (r.guardId !== auth.currentUser?.uid || r.paymentMethod !== "especes" || r.status !== "pending") throw new Error("Confirmation non autorisée.");
    tx.update(ref, {status:"awaiting_driver_confirmation",paymentLog:arrayUnion({by:"guard",uid:r.guardId,action:"marked_paid",timestamp:Date.now()})});
    notifyInTransaction(tx, reservationId, r.driverId, "Confirmez le paiement", "Le gardien a indiqué avoir reçu le paiement. Confirmez ou signalez un problème.");
  });
};

export const disputeCashPayment = async (reservationId) => {
  const ref = doc(db, "reservations", reservationId);
  return runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Réservation introuvable.");
    const r = snap.data();
    if (r.driverId !== auth.currentUser?.uid || r.paymentMethod !== "especes" || r.status !== "awaiting_driver_confirmation") throw new Error("Contestation non autorisée.");
    tx.update(ref, {status:"disputed",paymentLog:arrayUnion({by:"driver",uid:r.driverId,action:"disputed",timestamp:Date.now()})});
    notifyInTransaction(tx, reservationId, r.guardId, "Paiement contesté", "Le conducteur a signalé un problème avec le paiement.");
  });
};

export const confirmCashPayment = async (reservationId) => {
  const resRef = doc(db, "reservations", reservationId);
  return runTransaction(db, async (transaction) => {
    const resSnap = await transaction.get(resRef);
    if (!resSnap.exists()) throw new Error("Réservation introuvable.");
    const resData = resSnap.data();

    if (resData.driverId !== auth.currentUser?.uid || resData.paymentMethod !== "especes") throw new Error("Confirmation non autorisée.");

    if (resData.status !== "awaiting_driver_confirmation") {
      throw new Error("Cette réservation n'est plus en attente de confirmation.");
    }

    transaction.update(resRef, {
      status: "paid",
      paymentLog: arrayUnion({
        by: "driver",
        uid: resData.driverId,
        action: "confirmed",
        timestamp: Date.now(),
      }),
    });
    notifyInTransaction(transaction, reservationId, resData.guardId, "Paiement confirmé", "Le conducteur a confirmé le paiement. Vous pouvez valider son arrivée.");

    return resData;
  });
};

export const subscribeToPendingReservations = (lotId, callback) => {
  const q = query(
    collection(db, "reservations"),
    where("lotId", "==", lotId),
    where("status", "in", ["pending", "paid", "awaiting_driver_confirmation"])
  );
  return onSnapshot(q, (snapshot) => {
    const reservations = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
    callback(reservations);
  });
};

export const updateParkingStatus = async (lotId, isOnline) => {
  const ref = doc(db, "parkingLots", lotId);
  await updateDoc(ref, {
    isOnline,
    lastUpdated: serverTimestamp(),
  });
};

export const validateTicketCode = async (ticketCode) => {
  const guardUid = auth.currentUser?.uid;
  if (!guardUid) return null;
  const q = query(
    collection(db, "reservations"),
    where("ticketCode", "==", ticketCode),
    where("guardId", "==", guardUid),
    where("status", "==", "paid")
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;
  const docSnap = snapshot.docs[0];
  return confirmReservation(docSnap.id);
};

// A cancellation releases exactly one held space and preserves the history.
// Drivers refund their own wallets atomically; a guard cancellation is refunded
// by the existing server trigger, since guards cannot read a driver's balance.
export const cancelReservation = async (reservationId) => {
  const ref = doc(db, "reservations", reservationId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Réservation introuvable.");
    const r = snap.data();
    const uid = auth.currentUser?.uid;
    const isDriver = r.driverId === uid;
    if (!isDriver && r.guardId !== uid) throw new Error("Annulation non autorisée.");
    if (r.status === "cancelled") return;
    if (!["pending", "paid"].includes(r.status)) throw new Error("Cette réservation ne peut plus être annulée.");
    const lotRef = doc(db, "parkingLots", r.lotId);
    const lotSnap = await tx.get(lotRef);
    if (!lotSnap.exists()) throw new Error("Parking introuvable.");
    const refund = isDriver && r.paymentMethod === "wallet" && r.status === "paid" && !r.refunded;
    const userRef = doc(db, "users", r.driverId);
    const userSnap = refund ? await tx.get(userRef) : null;
    const lot = lotSnap.data();
    if (Number(lot.reserved) < 1) throw new Error("Compteurs du parking incohérents.");
    const updates = { status: "cancelled", paymentLog: arrayUnion({by: isDriver ? "driver" : "guard", uid, action: "cancelled", timestamp: Date.now()}) };
    if (refund) {
      if (!userSnap.exists() || !Number.isFinite(r.amount) || r.amount <= 0) throw new Error("Remboursement impossible.");
      const balance = Number(userSnap.data().walletBalance || 0);
      const newBalance = Number((balance + r.amount).toFixed(2));
      updates.refunded = true;
      tx.update(userRef, {walletBalance: newBalance, lastRefundReservationId: reservationId});
      tx.set(doc(collection(db, "walletTransactions")), {userId:r.driverId,type:"refund",amount:r.amount,balanceBefore:balance,balanceAfter:newBalance,method:"wallet",reservationId,lotId:r.lotId,createdAt:serverTimestamp()});
    }
    tx.update(ref, updates);
    tx.update(lotRef, {available:Number(lot.available || 0)+1,reserved:Number(lot.reserved)-1,lastReservationId:reservationId});
    notifyInTransaction(tx, reservationId, isDriver ? r.guardId : r.driverId, "Réservation annulée", `${r.lotName} : la réservation a été annulée.${!isDriver && r.paymentMethod === "wallet" ? " Remboursement en cours." : ""}`);
  });
};

// ── PUBLIC PROFILES ───────────────────────────
// publicProfiles/{uid} is a denormalized, readable-by-any-authenticated-user
// subset of a person's data (name, avatar, role, createdAt, ratingSum,
// ratingCount, lotId for guards). It exists so a driver and a guard can view
// each other's profile/rating after a reservation, WITHOUT exposing the full
// users/{uid} doc (which holds phone, pseudo-email, walletBalance, CIN, etc —
// see firestore.rules, which only lets a user read their own users/{uid}).

// Created once at registration (see services/auth.js registerUser).
export const createPublicProfile = async ({ uid, name, avatar, role, createdAt }) => {
  await setDoc(doc(db, "publicProfiles", uid), {
    name: name || "",
    avatar: avatar || null,
    role,
    createdAt,
    ratingSum: 0,
    ratingCount: 0,
  });
};

// Called whenever the user edits their own name/avatar (DrawerMenuScreen).
// Firestore rules restrict client updates on this doc to name/avatar/lotId
// only — ratingSum/ratingCount can only be written by the onRatingCreated
// Cloud Function (Admin SDK bypasses rules), never directly by a client.
export const updatePublicProfile = async (uid, updates) => {
  await setDoc(doc(db, "publicProfiles", uid), updates, { merge: true });
};

// Called once a guard finishes GuardSetupScreen and gets a lotId — lets
// getUserProfileStats() below compute "how many reservations at their lot"
// without needing to read the private users/{uid} doc.
export const setPublicProfileLot = async (uid, lotId) => {
  await setDoc(doc(db, "publicProfiles", uid), { lotId }, { merge: true });
};

// ── RATINGS ────────────────────────────────────
// One rating per (reservationId, raterId) — a deterministic doc ID makes
// double-rating the same reservation impossible (the second write just
// overwrites the first rather than creating a duplicate, and hasRated()
// below lets the UI stop it from even trying).
export const getRatingId = (reservationId, raterId) => `${reservationId}_${raterId}`;

export const hasRated = async (reservationId, raterId) => {
  const snap = await getDoc(doc(db, "ratings", getRatingId(reservationId, raterId)));
  return snap.exists();
};

// Only creates the rating document. Aggregating it into the rated user's
// ratingSum/ratingCount happens server-side (onRatingCreated Cloud Function) —
// the client is never trusted to increment someone else's stats directly,
// and your Firestore rules wouldn't allow that write anyway (see users/{uid}).
export const submitRating = async ({ reservationId, raterId, raterRole, raterName, ratedUserId, stars, comment }) => {
  if (!reservationId || !raterId || !ratedUserId || !stars) {
    throw new Error("Informations de notation manquantes.");
  }
  const ratingRef = doc(db, "ratings", getRatingId(reservationId, raterId));
  await setDoc(ratingRef, {
    reservationId,
    raterId,
    raterRole,
    ratedUserId,
    stars,
    raterName: raterName || "",
    comment: comment?.trim() || null,
    createdAt: serverTimestamp(),
  });
};

// Profile stats for ProfileInfoScreen — combines the public profile doc with
// a role-specific activity count:
//   driver → number of reservations they've made
//   guard  → number of reservations made at their parking lot
export const getUserProfileStats = async (uid, role) => {
  const snap = await getDoc(doc(db, "publicProfiles", uid));
  if (!snap.exists()) return null;
  const profile = snap.data();

  let activityCount = 0;
  try {
    if (role === "guard") {
      if (profile.lotId) {
        const q = query(collection(db, "reservations"), where("lotId", "==", profile.lotId));
        const activitySnap = await getDocs(q);
        activityCount = activitySnap.size;
      }
    } else {
      const q = query(collection(db, "reservations"), where("driverId", "==", uid));
      const activitySnap = await getDocs(q);
      activityCount = activitySnap.size;
    }
  } catch (e) {
    console.error("getUserProfileStats activity count error:", e);
  }

  return {
    uid,
    name: profile.name || "",
    avatar: profile.avatar || null,
    createdAt: profile.createdAt || null,
    ratingSum: profile.ratingSum || 0,
    ratingCount: profile.ratingCount || 0,
    activityCount,
  };
};

const CLOUDINARY_CLOUD_NAME = "janwakrv";
const CLOUDINARY_UPLOAD_PRESET = "profil_photos";

export const uploadProfilePhoto = async (uid, uri) => {
  const formData = new FormData();
  formData.append("file", {
    uri,
    type: "image/jpeg",
    name: `${uid}.jpg`,
  });
  formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

  const res = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    { method: "POST", body: formData }
  );
  const data = await res.json();
  if (!data.secure_url) throw new Error(data.error?.message || "Upload failed");
  return data.secure_url;
};
