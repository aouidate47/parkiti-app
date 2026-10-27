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
  serverTimestamp,
  query,
  where,
  runTransaction,
} from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { createReservation as createTrustedReservation, reservationAction } from "./reservations";
import * as FileSystem from "expo-file-system/legacy";
// DEMO-ONLY
import { isDemoMode } from "../demo/isDemoMode";
import { saveDemoRating } from "../demo/demoReservations";
// END DEMO-ONLY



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

export const createReservation = createTrustedReservation;
export const confirmReservation = id => reservationAction(id, 'confirm');
export const requestCashPaymentConfirmation = id => reservationAction(id, 'requestCash');
export const disputeCashPayment = id => reservationAction(id, 'disputeCash');
export const confirmCashPayment = id => reservationAction(id, 'confirmCash');
export const markDriverArrived = id => reservationAction(id, 'arrive');
export const completeReservation = id => reservationAction(id, 'complete');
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

export const cancelReservation = id => reservationAction(id, 'cancel');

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
// double-rating the same reservation impossible (the rules reject a second write).
// hasRated() lets the UI stop it from trying again.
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
  if (auth.currentUser?.uid !== raterId) throw new Error('Connexion requise.');
  // DEMO-ONLY
  if (isDemoMode() && reservationId.startsWith("demo-res-")) {
    return saveDemoRating({
      reservationId,
      raterId,
      raterRole,
      ratedUserId,
      stars,
      raterName,
      comment: comment?.trim() || null,
    });
  }
  // END DEMO-ONLY
  const ownProfile = (await getDoc(doc(db, 'users', raterId))).data();
  if (!ownProfile) throw new Error('Profil introuvable.');
  const ratingRef = doc(db, "ratings", getRatingId(reservationId, raterId));
  await setDoc(ratingRef, {
    reservationId,
    raterId,
    raterRole,
    ratedUserId,
    stars,
    raterName: ownProfile.name,
    comment: comment?.trim() || null,
    createdAt: serverTimestamp(),
  });
};

// Public activity totals are maintained by the trusted booking transaction.
// Viewing another user's profile does not grant access to their reservations.
export const getUserProfileStats = async (uid, role) => {
  const snap = await getDoc(doc(db, "publicProfiles", uid));
  if (!snap.exists()) return null;
  const profile = snap.data();

  const activityCount = profile.activityCount || 0;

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
  if (!uri) throw new Error("uploadProfilePhoto: missing uri");

  const result = await FileSystem.uploadAsync(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    uri,
    {
      httpMethod: "POST",
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: "file",
      mimeType: "image/jpeg",
      parameters: {
        upload_preset: CLOUDINARY_UPLOAD_PRESET,
        public_id: `${uid}_${Date.now()}`,
      },
    }
  );

  let data = {};
  try {
    data = JSON.parse(result.body);
  } catch (_) {}

  if (result.status < 200 || result.status >= 300 || !data.secure_url) {
    throw new Error(data?.error?.message || `Upload failed (${result.status})`);
  }
  return data.secure_url;
};