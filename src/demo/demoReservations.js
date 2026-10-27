import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { getDemoProfile } from "./demoAuth";
import { creditDemoWallet, debitDemoWallet } from "./demoWallet";

const RESERVATIONS_KEY = "demo-reservations";
const RATINGS_KEY = "demo-ratings";
const reservationListeners = new Map();
const FALLBACK_LOTS = {
  "central-a": { id: "central-a", name: "Parking Central Zone A", ownerId: "demo-guard", ownerName: "Gardien démo" },
  "medina-c": { id: "medina-c", name: "Parking Medina Zone C", ownerId: "demo-guard", ownerName: "Gardien démo" },
  "izdihar-s": { id: "izdihar-s", name: "Parking Izdihar Zone S", ownerId: "demo-guard", ownerName: "Gardien démo" },
  "dawdiat-q": { id: "dawdiat-q", name: "Parking Dawdiat Zone Q", ownerId: "demo-guard", ownerName: "Gardien démo" },
  "charaf-r": { id: "charaf-r", name: "Parking Charaf Zone R", ownerId: "demo-guard", ownerName: "Gardien démo" },
};

const readJson = async (key, fallback) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
};

const readReservations = async () => {
  const value = await readJson(RESERVATIONS_KEY, []);
  return Array.isArray(value) ? value : [];
};

const writeReservations = (reservations) =>
  AsyncStorage.setItem(RESERVATIONS_KEY, JSON.stringify(reservations));

const withId = (reservation) => ({
  ...reservation,
  id: reservation.reservationId,
});

const emitReservation = (reservation) => {
  const entries = reservationListeners.get(reservation.reservationId);
  if (!entries) return;
  entries.forEach((listener) => {
    try {
      listener(withId(reservation));
    } catch (_) {}
  });
};

const resolveProfile = async (uid) => {
  const local = await getDemoProfile(uid, auth.currentUser?.email);
  if (local) return local;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) return snap.data();
  } catch (_) {}
  return { name: "Conducteur démo", role: "driver" };
};

const resolveLot = async (lotId) => {
  if (!lotId) return null;
  try {
    const snap = await getDoc(doc(db, "parkingLots", lotId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : FALLBACK_LOTS[lotId] || null;
  } catch (_) {
    return FALLBACK_LOTS[lotId] || null;
  }
};

const makeTicketCode = () => `DEMO-${Math.floor(10000000 + Math.random() * 90000000)}`;

export const getDemoReservation = async (reservationId) => {
  const reservations = await readReservations();
  const reservation = reservations.find((item) => item.reservationId === reservationId);
  return reservation ? withId(reservation) : null;
};

export const getDemoActiveReservation = async (uid) => {
  const reservations = await readReservations();
  const activeStatuses = ["pending", "paid", "awaiting_driver_confirmation", "confirmed"];
  return (
    reservations
      .filter((item) => item.driverId === uid && activeStatuses.includes(item.status))
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      .map(withId)[0] || null
  );
};

export const createDemoReservation = async (data) => {
  const user = auth.currentUser;
  if (!user) throw new Error("Connexion requise.");

  const reservations = await readReservations();
  if (data?.requestId) {
    const existing = reservations.find((item) => item.requestId === data.requestId);
    if (existing) return withId(existing);
  }

  const [profile, lot] = await Promise.all([
    resolveProfile(user.uid),
    resolveLot(data?.lotId),
  ]);

  const durationMinutes = Number(data?.durationMinutes) || 60;
  const amount = Math.max(0, Math.round((Number(data?.expectedAmount) || 0) * 100) / 100);
  const paymentMethod = data?.paymentMethod === "especes" ? "especes" : "wallet";

  if (paymentMethod === "wallet") {
    await debitDemoWallet(user.uid, amount);
  }

  const now = new Date();
  const reservationId = `demo-res-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const reservation = {
    id: reservationId,
    reservationId,
    requestId: data?.requestId || null,
    lotId: data?.lotId || null,
    lotName: lot?.name || "Parking démo",
    driverId: user.uid,
    driverName: profile?.name || user.displayName || "Conducteur démo",
    guardId: lot?.ownerId || "demo-guard",
    guardName: lot?.ownerName || "Gardien démo",
    durationMinutes,
    paymentMethod,
    amount,
    expectedAmount: amount,
    routeDurationMinutes: data?.routeDurationMinutes ?? null,
    status: paymentMethod === "wallet" ? "paid" : "pending",
    ticketCode: paymentMethod === "wallet" ? makeTicketCode() : null,
    time: now.toLocaleString("fr-FR"),
    createdAt: now.toISOString(),
    createdAtMs: now.getTime(),
  };

  reservations.unshift(reservation);
  try {
    await writeReservations(reservations);
  } catch (error) {
    if (paymentMethod === "wallet") {
      await creditDemoWallet(user.uid, amount).catch(() => {});
    }
    throw error;
  }
  emitReservation(reservation);
  return withId(reservation);
};

const updateDemoReservation = async (reservationId, updates) => {
  const reservations = await readReservations();
  const index = reservations.findIndex((item) => item.reservationId === reservationId);
  if (index === -1) throw new Error("Réservation de démonstration introuvable.");
  const reservation = { ...reservations[index], ...updates };
  reservations[index] = reservation;
  await writeReservations(reservations);
  emitReservation(reservation);
  return withId(reservation);
};

export const demoReservationAction = async (reservationId, action) => {
  const reservation = await getDemoReservation(reservationId);
  if (!reservation) throw new Error("Réservation de démonstration introuvable.");

  if (action === "cancel") {
    if (
      reservation.paymentMethod === "wallet" &&
      reservation.amount > 0 &&
      reservation.status !== "cancelled" &&
      reservation.status !== "completed"
    ) {
      await creditDemoWallet(reservation.driverId, reservation.amount);
    }
    return updateDemoReservation(reservationId, {
      status: "cancelled",
      cancelledAt: new Date().toISOString(),
    });
  }

  if (action === "arrive") {
    return updateDemoReservation(reservationId, {
      status: "confirmed",
      driverArrivedAt: new Date().toISOString(),
    });
  }

  const statuses = {
    confirm: "paid",
    requestCash: "awaiting_driver_confirmation",
    disputeCash: "disputed",
    confirmCash: "paid",
    complete: "completed",
  };

  return updateDemoReservation(reservationId, {
    status: statuses[action] || reservation.status,
    lastAction: action,
    lastActionAt: new Date().toISOString(),
  });
};

export const subscribeDemoReservation = (reservationId, onData, onError) => {
  let active = true;
  const listener = (reservation) => {
    if (active) onData(reservation);
  };
  const entries = reservationListeners.get(reservationId) || new Set();
  entries.add(listener);
  reservationListeners.set(reservationId, entries);

  getDemoReservation(reservationId)
    .then((reservation) => {
      if (active && reservation) onData(reservation);
    })
    .catch((error) => {
      if (active && onError) onError(error);
    });

  return () => {
    active = false;
    const current = reservationListeners.get(reservationId);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) reservationListeners.delete(reservationId);
  };
};

export const saveDemoRating = async (rating) => {
  const ratings = await readJson(RATINGS_KEY, []);
  const list = Array.isArray(ratings) ? ratings : [];
  const key = `${rating.reservationId}_${rating.raterId}`;
  if (list.some((item) => `${item.reservationId}_${item.raterId}` === key)) {
    throw new Error("Vous avez déjà noté cette réservation.");
  }
  const saved = { ...rating, createdAt: new Date().toISOString() };
  list.push(saved);
  await AsyncStorage.setItem(RATINGS_KEY, JSON.stringify(list));
  return saved;
};
