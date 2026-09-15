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
} from "firebase/firestore";
import { db,} from "../config/firebase";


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
  const snap = await getDoc(ref);
  if (!snap.exists()) return;

  const data = snap.data();
  const newAvailable = Math.min(Math.max((data.available || 0) + delta, 0), data.capacity);
  const newOccupied = Math.max(data.capacity - newAvailable - (data.reserved || 0), 0);

  await updateDoc(ref, {
    available: newAvailable,
    occupied: newOccupied,
    lastUpdated: serverTimestamp(),
  });
};

// ── RESERVATIONS ──────────────────────────────

export const createReservation = async ({
  lotId, driverId, driverName, lotName,
  amount, estimatedArrival, paymentMethod, ticketCode, guardId, duration, status, time,
}) => {

  // ✅ declare first
  let resId;

  const ref = await addDoc(collection(db, "reservations"), {
    lotId, driverId, driverName, lotName, amount,
    estimatedArrival, paymentMethod, duration,
    ticketCode: ticketCode || null,
    guardId: guardId || null,
    status: status || "pending",
    time: time || null,
    createdAt: serverTimestamp(),
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });

  // ✅ then assign
  resId = ref.id;

  await runTransaction(db, async (transaction) => {
    const lotRef = doc(db, "parkingLots", lotId);
    const lotSnap = await transaction.get(lotRef);
    if (!lotSnap.exists()) throw new Error("Lot not found");

    const data = lotSnap.data();
    if ((data.available || 0) <= 0) throw new Error("No spots available");

    transaction.update(lotRef, {
      reserved: (data.reserved || 0) + 1,
      available: Math.max((data.available || 0) - 1, 0),
    });
  });

  // ── Notify driver
  await sendNotification({
    uid: driverId,
    title: "Réservation créée 🎫",
    message: `Votre place au ${lotName} est réservée. Présentez votre ticket à l'arrivée.`,
    type: "reservation",
  });

  if (guardId) {
    await sendNotification({
      uid: guardId,
      title: "Nouveau conducteur 🚗",
      message: `${driverName} a réservé une place dans votre lot.`,
      type: "arrival",
    });
  }

  return resId;
};

// Guard confirms a reservation
export const confirmReservation = async (reservationId, { driverId, lotName, lotId } = {}) => {
  const ref = doc(db, "reservations", reservationId);
  await updateDoc(ref, { status: "confirmed" });

  if (lotId) {
    const lotRef = doc(db, "parkingLots", lotId);
    const lotSnap = await getDoc(lotRef);
    if (lotSnap.exists()) {
      const data = lotSnap.data();
      await updateDoc(lotRef, {
        reserved: Math.max((data.reserved || 0) - 1, 0),
        occupied: (data.occupied || 0) + 1,
      });
    }
  }

  if (driverId) {
    await sendNotification({
      uid: driverId,
      title: "Place confirmée ✅",
      message: `Le gardien a confirmé votre arrivée au ${lotName}.`,
      type: "reservation",
    });
  }
};

// Get pending reservations for a parking lot (real-time)
export const subscribeToPendingReservations = (lotId, callback) => {
  const q = query(
    collection(db, "reservations"),
    where("lotId", "==", lotId),
    where("status", "in", ["pending", "paid"])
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
  const q = query(
    collection(db, "reservations"),
    where("ticketCode", "==", ticketCode),
    where("status", "in", ["pending", "paid"])
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return null;
  const docSnap = snapshot.docs[0];
  const data = docSnap.data();
  await updateDoc(docSnap.ref, { status: "confirmed" });

  if (data.lotId) {
    const lotRef = doc(db, "parkingLots", data.lotId);
    const lotSnap = await getDoc(lotRef);
    if (lotSnap.exists()) {
      const lotData = lotSnap.data();
      await updateDoc(lotRef, {
        reserved: Math.max((lotData.reserved || 0) - 1, 0),
        occupied: (lotData.occupied || 0) + 1,
      });
    }
  }

  return { id: docSnap.id, ...docSnap.data() };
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