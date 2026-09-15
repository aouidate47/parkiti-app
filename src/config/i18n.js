// ─────────────────────────────────────────────
//  i18n.js — Parkiti 
//  Supported: "fr" | "ar" | "darija" | "en"
// ─────────────────────────────────────────────

import { createContext, useContext, useEffect, useState, useRef } from "react";
import { I18nManager } from "react-native";
import * as Updates from "expo-updates";
import { doc, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { auth, db } from "./firebase";
import { translations } from "./translations";

const LangContext = createContext(null);

// Languages that should render right-to-left
const RTL_LANGS = ["ar", "darija"];

function isRTL(lang) {
  return RTL_LANGS.includes(lang);
}

export function LangProvider({ children, defaultLang = "fr" }) {
  const [lang, setLangState] = useState(defaultLang);
  const [restarting, setRestarting] = useState(false);
  const isFirstRun = useRef(true);

  // Apply RTL layout direction whenever lang changes.
  // On first mount we only sync the flag (no reload needed, since native
  // layout direction is already set from the previous app launch).
  // On subsequent lang changes, if RTL-ness actually flips, we need a
  // real reload for RN to re-layout everything correctly.
  useEffect(() => {
    const wantsRTL = isRTL(lang);

    if (isFirstRun.current) {
      isFirstRun.current = false;
      // Make sure native RTL flag matches current lang on cold start.
      if (I18nManager.isRTL !== wantsRTL) {
        I18nManager.allowRTL(wantsRTL);
        I18nManager.forceRTL(wantsRTL);
        // Don't reload here — this is already the first render for
        // this launch, reloading now would just loop.
      }
      return;
    }

    if (I18nManager.isRTL !== wantsRTL) {
      I18nManager.allowRTL(wantsRTL);
      I18nManager.forceRTL(wantsRTL);
      setRestarting(true);
      // Give React a tick to flush state, then reload the app so RN
      // re-renders with the correct native layout direction.
      Updates.reloadAsync().catch(() => {
        // Fallback for environments without expo-updates (e.g. Expo Go
        // dev client without OTA support) — user will need to manually
        // reload; the language preference is already persisted in Firestore.
        setRestarting(false);
      });
    }
  }, [lang]);

  useEffect(() => {
    let unsubscribeUser = null;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setLangState(defaultLang);
        unsubscribeUser?.();
        unsubscribeUser = null;
        return;
      }
      const userRef = doc(db, "users", user.uid);
      unsubscribeUser = onSnapshot(
        userRef,
        (snap) => setLangState(snap.exists() ? snap.data()?.lang || defaultLang : defaultLang),
        () => setLangState(defaultLang)
      );
    });
    return () => {
      unsubscribeAuth();
      unsubscribeUser?.();
    };
  }, [defaultLang]);

  const t = translations[lang] || translations["fr"];

  // Exposed so screens can trigger a manual language change (e.g. from a
  // settings screen) even before the Firestore write round-trips back down.
  const setLang = (newLang) => setLangState(newLang);

  return (
    <LangContext.Provider value={{ lang, setLang, t, isRTL: isRTL(lang), restarting }}>
      {children}
    </LangContext.Provider>
  );
}

// Any component, anywhere, calls this — no props needed
export function useT() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useT must be used inside <LangProvider>");
  return ctx.t;
}

export function useLang() {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang must be used inside <LangProvider>");
  return { lang: ctx.lang, setLang: ctx.setLang, isRTL: ctx.isRTL, restarting: ctx.restarting };
}