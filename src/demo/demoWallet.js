import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import { useTheme } from "../config/theme";
import { getDemoProfile } from "./demoAuth";

const DEFAULT_BALANCE = 500;
const TOP_UP_PRESETS = [50, 100, 200];
const listeners = new Map();
const balanceCache = new Map();

const walletKey = (uid) => `demo-wallet:${uid}`;

const emit = (uid, balance) => {
  const entries = listeners.get(uid);
  if (!entries) return;
  entries.forEach((listener) => {
    try {
      listener(balance);
    } catch (_) {}
  });
};

const readBalance = async (uid) => {
  if (balanceCache.has(uid)) return balanceCache.get(uid);
  try {
    const raw = await AsyncStorage.getItem(walletKey(uid));
    const parsed = raw == null ? DEFAULT_BALANCE : Number(raw);
    const balance = Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_BALANCE;
    balanceCache.set(uid, balance);
    if (raw == null) await AsyncStorage.setItem(walletKey(uid), String(balance));
    return balance;
  } catch (_) {
    balanceCache.set(uid, DEFAULT_BALANCE);
    return DEFAULT_BALANCE;
  }
};

export const getDemoWalletBalance = (uid) => readBalance(uid);

export const setDemoWalletBalance = async (uid, value) => {
  const balance = Math.max(0, Math.round((Number(value) || 0) * 100) / 100);
  balanceCache.set(uid, balance);
  await AsyncStorage.setItem(walletKey(uid), String(balance));
  emit(uid, balance);
  return balance;
};

export const creditDemoWallet = async (uid, amount) => {
  const current = await readBalance(uid);
  return setDemoWalletBalance(uid, current + (Number(amount) || 0));
};

export const debitDemoWallet = async (uid, amount) => {
  const current = await readBalance(uid);
  const debit = Math.round((Number(amount) || 0) * 100) / 100;
  if (debit <= 0) return current;
  if (current < debit) throw new Error("Solde démo insuffisant.");
  return setDemoWalletBalance(uid, current - debit);
};

export const subscribeDemoWallet = (uid, onData) => {
  let active = true;
  const listener = (balance) => {
    if (active) onData(balance);
  };
  const entries = listeners.get(uid) || new Set();
  entries.add(listener);
  listeners.set(uid, entries);

  readBalance(uid).then((balance) => {
    if (active) onData(balance);
  });

  return () => {
    active = false;
    const current = listeners.get(uid);
    if (!current) return;
    current.delete(listener);
    if (current.size === 0) listeners.delete(uid);
  };
};

const loadProfile = async (uid) => {
  const local = await getDemoProfile(uid);
  let remote = null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) remote = snap.data();
  } catch (_) {}
  return {
    ...(remote || {}),
    ...(local || {}),
    uid,
    name: local?.name || remote?.name || "Conducteur démo",
    role: local?.role || remote?.role || "driver",
    demo: true,
  };
};

export const subscribeDemoProfile = (uid, onData, onError) => {
  let active = true;
  let walletUnsubscribe = null;

  Promise.all([readBalance(uid), loadProfile(uid)])
    .then(([balance, profile]) => {
      if (!active) return;
      let current = { ...profile, walletBalance: balance };
      onData(current);
      walletUnsubscribe = subscribeDemoWallet(uid, (nextBalance) => {
        current = { ...current, walletBalance: nextBalance };
        onData(current);
      });
    })
    .catch((error) => {
      if (active && onError) onError(error);
    });

  return () => {
    active = false;
    if (walletUnsubscribe) walletUnsubscribe();
  };
};

export function DemoTopUpSheet({ visible, uid, initialAmount, onClose, onSuccess }) {
  const theme = useTheme();
  const [amount, setAmount] = useState(Number(initialAmount) || 50);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible) return;
    setAmount(Number(initialAmount) || 50);
    setError("");
  }, [visible, initialAmount]);

  const handleTopUp = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 1 || value > 10000) {
      setError("Saisissez un montant entre 1 et 10 000 DH.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const balance = await creditDemoWallet(uid, value);
      if (onSuccess) onSuccess(balance, value);
      if (onClose) onClose();
    } catch (topUpError) {
      setError(topUpError?.message || "Recharge de test impossible.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={Boolean(visible)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.title, { color: theme.text }]}>Recharge de test</Text>
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                Mode démo — aucun paiement CMI réel.
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer">
              <Text style={[styles.close, { color: theme.textMuted }]}>✕</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.presets}>
            {TOP_UP_PRESETS.map((preset) => {
              const selected = Number(amount) === preset;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.preset,
                    { backgroundColor: selected ? "#C5F135" : theme.surfaceAlt, borderColor: theme.border },
                  ]}
                  onPress={() => setAmount(preset)}
                  accessibilityRole="button"
                  accessibilityLabel={`Recharge de test ${preset} dirhams`}
                >
                  <Text style={{ color: selected ? "#172005" : theme.text, fontWeight: "800" }}>
                    {preset} DH
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[styles.summary, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.summaryLabel, { color: theme.textMuted }]}>Montant fictif à ajouter</Text>
            <Text style={[styles.summaryAmount, { color: theme.text }]}>{Number(amount) || 0} DH</Text>
          </View>

          {!!error && <Text style={styles.error}>{error}</Text>}

          <TouchableOpacity
            style={[styles.confirm, saving && { opacity: 0.5 }]}
            onPress={handleTopUp}
            disabled={saving}
            accessibilityRole="button"
          >
            {saving ? (
              <ActivityIndicator color="#172005" />
            ) : (
              <Text style={styles.confirmText}>Ajouter le solde de test</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 24,
  },
  sheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  title: { fontSize: 20, fontWeight: "900" },
  subtitle: { fontSize: 12, marginTop: 4 },
  close: { fontSize: 22, fontWeight: "700", paddingHorizontal: 4 },
  presets: { flexDirection: "row", gap: 10 },
  preset: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  summary: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  summaryLabel: { fontSize: 12, fontWeight: "600" },
  summaryAmount: { fontSize: 20, fontWeight: "900" },
  error: { color: "#FF4D6A", fontSize: 12, fontWeight: "700" },
  confirm: {
    backgroundColor: "#C5F135",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
  },
  confirmText: { color: "#172005", fontWeight: "900", fontSize: 15 },
});
