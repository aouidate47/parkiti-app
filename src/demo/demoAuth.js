import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from "firebase/auth";
import { auth } from "../config/firebase";
import { pseudoEmailFromPhone } from "../utils/phone";
import { DEMO_OTP } from "./isDemoMode";

const PROFILE_PREFIX = "demo-profile:";
const PENDING_PREFIX = "demo-pending-profile:";

let activeChallenge = null;

const profileKey = (uid) => `${PROFILE_PREFIX}${uid}`;
const pendingKey = (email) => `${PENDING_PREFIX}${String(email || "").toLowerCase()}`;

const readJson = async (key) => {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
};

const writeJson = (key, value) => AsyncStorage.setItem(key, JSON.stringify(value));

export const sendDemoOtp = (phone) => {
  activeChallenge = {
    phone,
    challengeId: `demo-${Date.now()}`,
    createdAt: Date.now(),
  };
  return {
    success: true,
    challengeId: activeChallenge.challengeId,
    message: `Code de démonstration : ${DEMO_OTP}`,
  };
};

export const verifyDemoOtp = (phone, challengeId, code) => {
  if (String(code || "").trim() !== DEMO_OTP) {
    return {
      success: false,
      message: `Code incorrect. En mode démo, utilisez ${DEMO_OTP}.`,
    };
  }
  const resolvedChallengeId = challengeId || activeChallenge?.challengeId || `demo-${Date.now()}`;
  activeChallenge = { phone, challengeId: resolvedChallengeId, createdAt: activeChallenge?.createdAt || Date.now() };
  return {
    success: true,
    challengeId: resolvedChallengeId,
    proof: `demo-proof-${Date.now()}`,
  };
};

export const getDemoProfile = async (uid, email) => {
  const resolvedUid = uid || auth.currentUser?.uid;
  if (resolvedUid) {
    const stored = await readJson(profileKey(resolvedUid));
    if (stored) return stored;
  }

  const resolvedEmail = email || auth.currentUser?.email;
  if (!resolvedEmail) return null;

  const pending = await readJson(pendingKey(resolvedEmail));
  if (!pending) return null;

  const profile = { ...pending, uid: resolvedUid || pending.uid || null };
  if (resolvedUid) {
    await writeJson(profileKey(resolvedUid), profile);
    await AsyncStorage.removeItem(pendingKey(resolvedEmail)).catch(() => {});
  }
  return profile;
};

export const saveDemoProfile = async (uid, updates) => {
  if (!uid) return null;
  const current = (await readJson(profileKey(uid))) || {};
  const next = { ...current, ...updates, uid };
  await writeJson(profileKey(uid), next);
  return next;
};

export const registerDemoPhoneUser = async (phone, password, name, role) => {
  const email = pseudoEmailFromPhone(phone).toLowerCase();
  const pending = {
    phone,
    email,
    name,
    role,
    createdAt: new Date().toISOString(),
    demo: true,
  };
  await writeJson(pendingKey(email), pending);

  let user;
  try {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    user = credential.user;
  } catch (error) {
    if (error?.code !== "auth/email-already-in-use") {
      await AsyncStorage.removeItem(pendingKey(email)).catch(() => {});
      throw error;
    }
    const credential = await signInWithEmailAndPassword(auth, email, password);
    user = credential.user;
  }

  try {
    await updateProfile(user, { displayName: name });
  } catch (_) {}

  const existing = await getDemoProfile(user.uid, email);
  const profile = {
    ...(existing || {}),
    ...pending,
    uid: user.uid,
    createdAt: existing?.createdAt || pending.createdAt,
  };
  await writeJson(profileKey(user.uid), profile);
  await AsyncStorage.removeItem(pendingKey(email)).catch(() => {});
  return user;
};
