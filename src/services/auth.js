// ─────────────────────────────────────────────
//  AUTH SERVICE
//  Login / logout for guards and drivers
// ─────────────────────────────────────────────

import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";
import { doc, setDoc, getDoc, updateDoc } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { auth, db } from "../config/firebase";
import { getRandomAvatarId } from "../config/avatars";
import { createPublicProfile, updatePublicProfile } from "./firestore";

// ── Client-side login lockout (first layer only) ──
// Keyed by whatever string is passed as `email` — since the app now logs
// in with a phone-derived pseudo-email (see utils/phone.js), this still
// throttles per-account correctly, it just isn't a real email address.
//
// This is a first layer only: it lives in AsyncStorage on-device, so it
// stops fumbled re-entries and casual abuse of one installed app instance,
// but NOT a determined attacker hitting the Firebase Auth REST API directly
// (reinstalling the app clears it too). Real protection for that needs
// Firebase App Check or server-side rate limiting on your own backend —
// this is a cheap, worthwhile addition, not the full fix.
const FAILED_LOGIN_KEY = "failedLoginAttempts";
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000; // 1 minute

const getFailedAttempts = async (email) => {
  try {
    const raw = await AsyncStorage.getItem(`${FAILED_LOGIN_KEY}:${email.toLowerCase()}`);
    return raw ? JSON.parse(raw) : { count: 0, lockedUntil: 0 };
  } catch {
    // If storage read fails, fail open rather than locking the user out permanently
    return { count: 0, lockedUntil: 0 };
  }
};

const setFailedAttempts = async (email, data) => {
  try {
    await AsyncStorage.setItem(`${FAILED_LOGIN_KEY}:${email.toLowerCase()}`, JSON.stringify(data));
  } catch (_) {
    // Non-fatal — worst case, throttling just doesn't persist this attempt
  }
};

// Register a new user (driver or guard)
// NOTE: no sendEmailVerification here — `email` is a synthetic address
// derived from the phone number (see utils/phone.js), not a real inbox,
// so a verification email would never be deliverable. If you want a
// verification step later, it needs to be phone-based (OTP), not email.
export const registerUser = async (email, password, name, role, phone, extra = {}) => {
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  await setDoc(doc(db, "users", cred.user.uid), {
    name,
    email,
    phone,
    role,
    lotId: null,
    avatarId: getRandomAvatarId(),
    createdAt: new Date().toISOString(),
    ...extra,   // ← spreads in { cin } for guards, {} for drivers
  });

  // Mirror the public-facing subset into publicProfiles/{uid} so other
  // users (the driver/guard on the other side of a reservation) can view
  // this profile — the users/{uid} doc itself is only readable by its owner.
  try {
    await createPublicProfile({
      uid: cred.user.uid,
      name,
      avatar: null,
      role,
      createdAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("createPublicProfile error:", e);
    // Non-fatal — registration still succeeds; profile viewing/rating for
    // this user just won't work until publicProfiles/{uid} exists.
  }

  return cred.user;
};

// Keeps publicProfiles/{uid} in sync whenever name/avatar change (e.g. from
// DrawerMenuScreen's profile editor). Firestore rules only allow the owner
// to update these two fields (plus lotId, set separately by GuardSetupScreen)
// on their own publicProfiles doc — ratingSum/ratingCount are never touched
// here, only by the onRatingCreated Cloud Function.
export const updateUserProfile = async (uid, updates) => {
  const ref = doc(db, "users", uid);
  await updateDoc(ref, updates);

  const { name, avatar } = updates;
  const publicUpdates = {};
  if (name !== undefined) publicUpdates.name = name;
  if (avatar !== undefined) publicUpdates.avatar = avatar;
  if (Object.keys(publicUpdates).length > 0) {
    try {
      await updatePublicProfile(uid, publicUpdates);
    } catch (e) {
      console.error("updatePublicProfile sync error:", e);
    }
  }
};

export const saveExpoPushToken = async (uid, token) => {
  if (!uid || !token) return;

  try {
    await setDoc(doc(db, "users", uid), { expoPushToken: token }, { merge: true });
  } catch (e) {
    console.error("saveExpoPushToken error:", e);
  }
};

// Login
export const loginUser = async (email, password) => {
  const attempts = await getFailedAttempts(email);

  if (attempts.lockedUntil > Date.now()) {
    const waitSec = Math.ceil((attempts.lockedUntil - Date.now()) / 1000);
    throw new Error(`Trop de tentatives. Réessayez dans ${waitSec}s.`);
  }

  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    await setFailedAttempts(email, { count: 0, lockedUntil: 0 }); // reset on success
    return cred.user;
  } catch (e) {
    const newCount = attempts.count + 1;
    const lockedUntil = newCount >= MAX_ATTEMPTS ? Date.now() + LOCKOUT_MS : 0;
    await setFailedAttempts(email, { count: newCount, lockedUntil });
    throw e;
  }
};

// Get user profile (role, name, assigned lot for guards)
export const getUserProfile = async (uid) => {
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
};

// Logout
export const logoutUser = () => 
  signOut(auth);

// Auth state listener
export const onAuthChange = (callback) => 
  onAuthStateChanged(auth, callback);