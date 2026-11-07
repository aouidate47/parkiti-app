// ─────────────────────────────────────────────
//  REQUEST DRIVER HISTORY SCREEN
//  Shows the driver's past reservations — dark/light aware
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { collection, query, where, orderBy, getDocs, onSnapshot } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { SHADOW, useTheme } from "../config/theme";
import { useLang, useT } from "../config/i18n";
import { Ionicons } from "@expo/vector-icons";

const STATUS_COLORS = {
  pending:   "#eab308",
  confirmed: "#16a34a",
  cancelled: "#dc2626",
  paid: "#16a34a",
  awaiting_driver_confirmation: "#3b82f6",
  disputed: "#dc2626",
};

export default function RequestDriverHistoryScreen({ navigation }) {
  const [reservations, setReservations] = useState([]);
  const [loading,      setLoading]      = useState(true);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const lang = useLang("fr");
  const t = useT(lang);
  const statusLabels = {
    pending:   t.statusPending,
    confirmed: t.statusConfirmed,
    cancelled: t.statusCancelled,
    paid: t.statusPaid ?? "Payé",
    awaiting_driver_confirmation: t.statusAwaitingConfirmation ?? "En attente de confirmation",
    disputed: t.statusDisputed ?? "Litige",
  };

  const uid = auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) { setLoading(false); return; }
    setLoading(true);
    return onSnapshot(query(collection(db, "reservations"), where("driverId", "==", uid)),
      (snapshot) => {
        setReservations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
        setLoading(false);
      },
      (error) => { console.error("History error:", error); setLoading(false); });

  }, [uid]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.brandAccent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>‹ {t.back}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t.myReservations ?? "Mes réservations"}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {reservations.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="clipboard-outline" size={48} color={theme.brandAccent} style={{ marginBottom: 12 }} />
            <Text style={styles.emptyTitle}>{t.noHistory}</Text>
            <Text style={styles.emptySub}>{t.noReservationsSub}</Text>
          </View>
        ) : (
          reservations.map((res) => (
            <View key={res.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardLotName}>{res.lotName || t.parking}</Text>
                <View style={[styles.statusBadge, { backgroundColor: (STATUS_COLORS[res.status] ?? "#888") + "22" }]}>
                  <Text style={[styles.statusText, { color: STATUS_COLORS[res.status] ?? "#888" }]}>
                    {statusLabels[res.status] ?? res.status}
                  </Text>
                </View>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.ticketCode}</Text>
                <Text style={styles.infoVal}>{res.ticketCode || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.duration}</Text>
                <Text style={styles.infoVal}>{res.duration || "—"}</Text>
              </View>           
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.amount}</Text>
                <Text style={[styles.infoVal, { color: theme.brandAccent }]}>{res.amount ?? "—"} DH</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.date}</Text>
                <Text style={styles.infoVal}>{res.estimatedArrival || res.time || "—"}</Text>
              </View>
            </View>
          ))
        )}
      </ScrollView>

      <Text style={styles.version}>© 2026 Parkiti · v1.0.0 | Maroc</Text>

    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingBottom: 32 },

  header:      { flexDirection: "row", alignItems: "center", gap: 14, padding: 20, paddingTop: 52, backgroundColor: T.bg },
  backBtn:     { borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  backBtnText: { color: T.brandAccent, fontWeight: "700" },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900" },

  emptyBox:  { alignItems: "center", marginTop: 80 },
  emptyIcon: { fontSize: 48, marginBottom: 12 },
  emptyTitle:{ color: T.text, fontSize: 18, fontWeight: "800", marginBottom: 6 },
  emptySub:  { color: T.textMuted, fontSize: 13, textAlign: "center" },

  card: {
    backgroundColor: T.surface, borderRadius: 18,
    padding: 18, marginBottom: 14, ...SHADOW,
    borderWidth: 1, borderColor: T.border,
  },
  cardTop:     { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  cardLotName: { color: T.text, fontWeight: "900", fontSize: 15 },
  statusBadge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  statusText:  { fontSize: 11, fontWeight: "800" },

  infoRow:   { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, borderTopWidth: 1, borderTopColor: T.borderMid },
  infoLabel: { color: T.textMuted, fontSize: 12 },
  infoVal:   { color: T.text, fontSize: 12, fontWeight: "700" },

  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingVertical: 16 },
});
