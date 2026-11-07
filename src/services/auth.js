// ─────────────────────────────────────────────
//  AUTH SERVICE
//  Login / logout for guards and drivers
// ─────────────────────────────────────────────

import {
  signInWithEmailAndPassword,

  signOut,
  onAuthStateChanged,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";
import { doc, setDoc, getDoc, updateDoc } from "firebase/firestore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { auth, db } from "../config/firebase";
import { updatePublicProfile } from "./firestore";
import { apiRequest } from "./apiClient";
import { pseudoEmailFromPhone } from "../utils/phone";
// DEMO-ONLY
import { isDemoMode } from "../demo/isDemoMode";
import { getDemoProfile, registerDemoPhoneUser, sendDemoOtp, verifyDemoOtp } from "../demo/demoAuth";
// END DEMO-ONLY

export const changeUserPassword = async (currentPassword, newPassword) => {
  const user = auth.currentUser;
  if (!user?.email || !user.providerData.some(provider => provider.providerId === 'password')) {
    throw new Error('Password sign-in is required.');
  }
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
  if (auth.currentUser?.uid !== user.uid) throw new Error('Account changed. Sign in again.');
  await updatePassword(user, newPassword);
};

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

export const sendPhoneVerificationCode = (phone) => {
  // DEMO-ONLY
  if (isDemoMode()) return sendDemoOtp(phone);
  // END DEMO-ONLY
  return apiRequest('/send-otp', { phone, channel: 'whatsapp' }, false);
};

export const verifyPhoneVerificationCode = (phone, challengeId, code) => {
  // DEMO-ONLY
  if (isDemoMode()) return verifyDemoOtp(phone, challengeId, code);
  // END DEMO-ONLY
  return apiRequest('/verify-otp', { phone, challengeId, code }, false);
};

export const registerPhoneUser = async (phone, password, name, role, verification = {}) => {
  // DEMO-ONLY
  if (isDemoMode()) return registerDemoPhoneUser(phone, password, name, role);
  // END DEMO-ONLY
  const { challengeId, proof } = verification;
  await apiRequest('/register', {
    phone,
    password,
    name,
    role,
    challengeId,
    proof,
  }, false);

  const email = pseudoEmailFromPhone(phone);
  return (await signInWithEmailAndPassword(auth, email, password)).user;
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
  // DEMO-ONLY
  if (isDemoMode()) {
    const localProfile = await getDemoProfile(uid, auth.currentUser?.email);
    if (localProfile) {
      try {
        const snap = await getDoc(doc(db, "users", uid));
        if (snap.exists()) return { ...localProfile, ...snap.data() };
      } catch (_) {}
      return localProfile;
    }
  }
  // END DEMO-ONLY
  const snap = await getDoc(doc(db, "users", uid));
  return snap.exists() ? snap.data() : null;
};

// Logout
export const logoutUser = () => 
  signOut(auth);

// Auth state listener
export const onAuthChange = (callback) => 
  onAuthStateChanged(auth, callback);
