// ─────────────────────────────────────────────
//  REQUEST GUARD HISTORY SCREEN
//  Tab content — no own back button/header chrome,
//  GuardShell's BottomNavBar handles navigation
//  Dark/light aware
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { collection, query, where, getDocs, getDoc, doc, onSnapshot } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { subscribeToPendingReservations, confirmReservation, cancelReservation, completeReservation } from "../services/firestore";
import { SHADOW, useTheme } from "../config/theme";
import { useLang, useT } from "../config/i18n";

const STATUS_COLORS = {
  pending:                      "#eab308",
  awaiting_driver_confirmation: "#3b82f6",
  paid:                         "#16a34a",
  confirmed:                    "#16a34a",
  disputed:                     "#dc2626",
  cancelled:                    "#dc2626",
};

const getPaymentIcon = (method) => {
  if (method === "cartebancaire") return "card-outline";
  if (method === "especes")       return "cash-outline";
  if (method === "applepay")      return "logo-apple";
  return "wallet-outline";
};

export default function RequestGuardHistory({ profile, parentNavigation }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const lang = useLang("fr");
  const t = useT(lang);

  // `t` must be declared above — this initializer reads t.guard immediately.
  const [reservations,    setReservations]    = useState([]);
  const [pendingRes,      setPendingRes]      = useState([]);
  const [lotId,           setLotId]           = useState(profile?.lotId || null);
  const [guardName,       setGuardName]       = useState(profile?.name || t.guard);
  const [loading,         setLoading]         = useState(true);
  const [confirmingId,    setConfirmingId]    = useState(null);

  const statusLabels = {
  completed:                    'Terminé',
  pending:                      t.statusPending,
  awaiting_driver_confirmation: t.statusAwaitingConfirmation ?? "En attente du conducteur",
  paid:                         t.statusPaid ?? "Payé",
  confirmed:                    t.statusConfirmed,
  disputed:                     t.statusDisputed ?? "Litige",
  cancelled:                    t.statusCancelled,
};

  const uid = auth.currentUser?.uid;

  // 1. Fall back to fetching lotId/name if not passed in via profile
  useEffect(() => {
    if (lotId) { setLoading(false); return; }
    const fetchLotId = async () => {
      if (!uid) { setLoading(false); return; }
      try {
        const snap = await getDoc(doc(db, "users", uid));
        setLotId(snap.data()?.lotId || null);
        setGuardName(snap.data()?.name || t.guard);
      } catch (error) { console.error("Guard profile error:", error); }
      finally { setLoading(false); }
    };
    fetchLotId();
  }, [uid, lotId, t.guard]);

  // 2. Once lotId is known, fetch full history
  useEffect(() => {
    if (!lotId) { setLoading(false); return; }
    setLoading(true);
    return onSnapshot(query(collection(db, "reservations"), where("lotId", "==", lotId)),
      (snapshot) => {
        setReservations(snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)));
        setLoading(false);
      },
      (error) => { console.error("History error:", error); setLoading(false); });

  }, [lotId]);

  // 3. Live pending reservations (with confirm/chat actions)
  useEffect(() => {
    if (!lotId) return;
    const unsub = subscribeToPendingReservations(lotId, (res) => setPendingRes(res));
    return () => unsub();
  }, [lotId]);

  const handleConfirmReservation = async (resId, reservation) => {
    setConfirmingId(resId);
    try {
      await confirmReservation(resId, {
        driverId: reservation.driverId,
        lotName:  reservation.lotName,
        lotId:    reservation.lotId,
      });
      Alert.alert(t.confirmSuccess, t.ticketValidMsg(reservation.driverName));
    } catch (err) {
      console.error("confirmReservation error:", err.code, err.message);
      Alert.alert(t.error, t.confirmError);
    } finally {
      setConfirmingId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.brandAccent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>

      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.reservation}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* ── Pending reservations — live, actionable ── */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>{t.pending}</Text>
          {pendingRes.length > 0 && (
            <View style={styles.resBadge}>
              <Text style={styles.resBadgeText}>{pendingRes.length}</Text>
            </View>
          )}
        </View>

        {pendingRes.length === 0 ? (
          <View style={styles.emptyBoxSmall}>
            <Text style={styles.emptySub}>{t.noPendingReservations}</Text>
          </View>
        ) : (
          pendingRes.map((res) => (
            <View key={res.id} style={styles.pendingCard}>
              <View style={[styles.resColorBar, { backgroundColor: STATUS_COLORS[res.status] ?? "#eab308" }]} />
              <View style={styles.resContent}>
                <View style={styles.resTopRow}>
                  <Text style={styles.resName}>{res.driverName || t.driver}</Text>
                  <View style={[
                    styles.statusBadge,
                    { backgroundColor: (STATUS_COLORS[res.status] ?? "#eab308") + "22" },
                  ]}>
                    <Text style={[styles.statusText, { color: STATUS_COLORS[res.status] ?? "#eab308" }]}>
                      {statusLabels[res.status] ?? res.status}
                    </Text>
                  </View>
                </View>

                <View style={styles.resInfoRow}>
                  <Text style={styles.resInfoItem}><Ionicons name="time-outline" size={14} color={theme.textMuted} /> {res.estimatedArrival || "--"}</Text>
                  <Text style={styles.resInfoItem}><Ionicons name={getPaymentIcon(res.paymentMethod)} size={14} color={theme.textMuted} /> {res.paymentMethod || t.payment}</Text>
                  <Text style={[styles.resInfoItem, { color: theme.brandAccent, fontWeight: "800" }]}>
                    {res.amount} DH
                  </Text>
                </View>

                {res.ticketCode && <Text style={styles.resTicketCode}># {res.ticketCode}</Text>}

                <View style={styles.resActions}>
  {res.status === "paid" && (
    <TouchableOpacity
      style={styles.confirmBtn}
      onPress={() => handleConfirmReservation(res.id, res)}
      disabled={confirmingId === res.id}
    >
      {confirmingId === res.id
        ? <ActivityIndicator color="#0D1117" size="small" />
        : <Text style={styles.confirmText}>✓ {t.confirmReservation}</Text>
      }
    </TouchableOpacity>
  )}

  {res.status === "pending" && res.paymentMethod === "especes" && (
  <View style={[styles.confirmBtn, { backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: "#eab308" }]}>
    <Text style={[styles.confirmText, { color: "#eab308" }]}>
      <Ionicons name="cash-outline" size={16} color="#eab308" /> {t.awaitingCashScan ?? "Confirmer sur l'onglet Dashboard"}
    </Text>
  </View>
)}

  {res.status === "awaiting_driver_confirmation" && (
    <View style={[styles.confirmBtn, { backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.brandAccent }]}>
      <Text style={[styles.confirmText, { color: theme.brandAccent }]}>
        <Ionicons name="hourglass-outline" size={16} color={theme.brandAccent} /> {t.statusAwaitingConfirmation ?? "En attente du conducteur"}
      </Text>
    </View>
  )}

  {["pending", "paid"].includes(res.status) && (
    <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: "#dc2626" }]}
      disabled={confirmingId === res.id}
      onPress={() => Alert.alert(t.cancelReservationTitle, t.cancelReservationBody, [
        { text: t.back, style: "cancel" },
        { text: t.cancel, style: "destructive", onPress: async () => {
          setConfirmingId(res.id);
          try { await cancelReservation(res.id); }
          catch (error) { Alert.alert(t.error, error.message); }
          finally { setConfirmingId(null); }
        } },
      ])}>
      <Text style={[styles.confirmText, { color: "white" }]}>{t.cancel}</Text>
    </TouchableOpacity>
  )}

  <TouchableOpacity
    style={styles.chatBtn}
    onPress={() => parentNavigation?.navigate("Chat", {
      reservationId: res.id,
      driverName:    res.driverName || t.driver,
      guardName,
      role:          "guard",
    })}
  >
    <Ionicons name="chatbubble" size={18} color={theme.brandAccent} />
  </TouchableOpacity>
</View>
              </View>
            </View>
          ))
        )}

        {/* ── Full history — read-only ── */}
        <Text style={[styles.sectionTitle, { marginTop: 24 }]}>{t.historyRequests}</Text>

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
                  <Text style={[styles.statusText, { color: STATUS_COLORS[res.status] ?? "#888" }]}>{statusLabels[res.status] ?? res.status}</Text>
                </View>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.ticketCode}</Text>
                <Text style={styles.infoVal}>{res.ticketCode || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.driver}</Text>
                <Text style={styles.infoVal}>{res.driverName || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.estimatedArrival}</Text>
                <Text style={styles.infoVal}>{res.estimatedArrival || res.time || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.duration}</Text>
                <Text style={styles.infoVal}>{res.duration || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.payment}</Text>
                <Text style={styles.infoVal}>{res.paymentMethod || "—"}</Text>
              </View>
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>{t.amount}</Text>
                <Text style={[styles.infoVal, { color: theme.brandAccent }]}>{res.amount ?? "—"} DH</Text>
              </View>
              {res.status === 'confirmed' && (
                <TouchableOpacity style={styles.confirmBtn} onPress={() => Alert.alert('Terminer le séjour', 'Confirmer le départ du véhicule et libérer sa place ?', [
                  { text: 'Annuler', style: 'cancel' },
                  { text: 'Confirmer', onPress: async () => { try { await completeReservation(res.id); } catch (e) { Alert.alert(t.error, e.message); } } },
                ])}>
                  <Text style={styles.confirmText}>Terminer le séjour</Text>
                </TouchableOpacity>
              )}
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingBottom: 110 }, // clears shared BottomNavBar

  header:      { padding: 20, paddingTop: 52, backgroundColor: T.bg },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900" },

  sectionHeaderRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  sectionTitle:     { color: T.text, fontSize: 15, fontWeight: "800" },
  resBadge:         { backgroundColor: T.brandAccent, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  resBadgeText:     { color: "#0D1117", fontWeight: "900", fontSize: 12 },

  emptyBoxSmall: { backgroundColor: T.surface, borderRadius: 16, padding: 18, alignItems: "center", borderWidth: 1, borderColor: T.border, marginBottom: 8 },

  pendingCard: { flexDirection: "row", backgroundColor: T.surface, borderRadius: 20, marginBottom: 14, overflow: "hidden", borderWidth: 1, borderColor: T.border, ...SHADOW },
  resColorBar: { width: 5 },
  resContent:  { flex: 1, padding: 16 },
  resTopRow:   { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 },
  resName:     { color: T.text, fontWeight: "900", fontSize: 15 },
  resInfoRow:  { flexDirection: "row", gap: 14, marginBottom: 8, flexWrap: "wrap" },
  resInfoItem: { color: T.textMuted, fontSize: 12, fontWeight: "600" },
  resTicketCode: { color: T.textSub, fontSize: 11, fontFamily: "monospace", marginBottom: 12, letterSpacing: 1 },
  resActions:  { flexDirection: "row", gap: 10 },
  confirmBtn:  { flex: 1, backgroundColor: T.brandAccent, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  confirmText: { color: "#0D1117", fontWeight: "900", fontSize: 13 },
  chatBtn:     { width: 46, height: 46, borderRadius: 12, backgroundColor: T.surfaceAlt, borderWidth: 1, borderColor: T.brandAccent, justifyContent: "center", alignItems: "center" },

  emptyBox:  { alignItems: "center", marginTop: 20 },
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
});
