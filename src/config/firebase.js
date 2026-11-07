// ─────────────────────────────────────────────
//  FIREBASE CONFIG
//  1. Go to https://console.firebase.google.com
//  2. Create a new project called "marrakech-parking"
//  3. Add a Web App inside the project
//  4. Copy your config values below
// ─────────────────────────────────────────────

import { initializeApp } from "firebase/app";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";
import { initializeAuth, getReactNativePersistence, connectAuthEmulator } from "firebase/auth";
import ReactNativeAsyncStorage from "@react-native-async-storage/async-storage";

export const firebaseConfig = {
  apiKey:            process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain:        process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId:         process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket:     process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId:             process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

const pilotHost = process.env.EXPO_PUBLIC_PILOT_HOST;
if (pilotHost && !__DEV__) throw new Error('Local pilot is only available in development.');
const app = initializeApp(pilotHost ? {
  apiKey: 'demo-pilot-key', projectId: 'demo-parkiti-pilot', appId: 'demo-pilot-app',
  authDomain: 'demo-parkiti-pilot.firebaseapp.com',
} : firebaseConfig, pilotHost ? 'parkiti-local-pilot' : '[DEFAULT]');

export const db = getFirestore(app);
export const storage = getStorage(app);
export const auth = initializeAuth(app, {
  persistence: getReactNativePersistence(ReactNativeAsyncStorage),
});
if (pilotHost) {
  connectAuthEmulator(auth, `http://${pilotHost}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, pilotHost, 8188);
  connectStorageEmulator(storage, pilotHost, 9198);
}

export default app;
