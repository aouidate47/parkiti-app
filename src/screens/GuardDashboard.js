// ─────────────────────────────────────────────
//  GUARD DASHBOARD — LIGHT/DARK THEME AWARE (useTheme),
//  SCANNER, LIVE DATA, AI ALERTS, NOTIFICATIONS,
//  STATS, SMART GRID, and +1/-1 ACTIONS, RECEIVED RESERVATIONS,
//  RESERVATION CANCELLATION
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Alert, ActivityIndicator, Switch, Modal, AppState, 
} from "react-native";
import { doc, onSnapshot, updateDoc, arrayUnion, setDoc, serverTimestamp } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { signOut } from "firebase/auth";
import {
  updateSpotCount, subscribeToPendingReservations,
  getParkingLot, updateParkingStatus,
  subscribeToUserNotifications, markNotificationRead,
  requestCashPaymentConfirmation,
} from "../services/firestore";
import { useTheme, SHADOW } from "../config/theme";
import { useT, useLang } from "../config/i18n";
import { Feather } from "@expo/vector-icons";

const ROW_SIZE = 20;
const DOT_SIZE = 22;
const DOT_GAP  = 6;

// Semantic status colors — intentionally NOT theme-dependent,
// they need to read the same in light and dark mode.
const SUCCESS = "#47D77A";
const DANGER  = "#FF5B65";
const INFO    = "#4F8BFF";
const WARNING = "#eab308";

function SmartParkingGrid({ totalSpots, free, reserved, t, T }) {
  const sg = useMemo(() => makeSgStyles(T), [T]);

  // occupied must exclude reserved spots
  const occupied = Math.max(totalSpots - free - reserved, 0);

  if (totalSpots < 50) {
    const dots = Array.from({ length: totalSpots }, (_, i) => i < occupied);
    return (
      <View style={sg.block}>
        <View style={sg.titleRow}>
          <Text style={sg.sectionTitle}>{t.spotsRealtime}</Text>
          <View style={sg.legendRow}>
            <View style={sg.legendItem}>
              <View style={[sg.legendDot, { backgroundColor: SUCCESS }]} />
              <Text style={sg.legendLabel}>{t.free}</Text>
            </View>
            <View style={sg.legendItem}>
              <View style={[sg.legendDot, { backgroundColor: DANGER }]} />
              <Text style={sg.legendLabel}>{t.occupied}</Text>
            </View>
          </View>
        </View>
        <View style={sg.dotGrid}>
          {dots.map((isOccupied, i) => (
            <View
              key={i}
              style={[sg.dot, { backgroundColor: isOccupied ? DANGER : SUCCESS }]}
            />
          ))}
        </View>
      </View>
    );
  }

  const rows = useMemo(() => {
    const result = [];
    let spotsLeft = totalSpots;
    let freeLeft  = free;
    let rowIndex  = 0;
    while (spotsLeft > 0) {
      const rowSize = Math.min(ROW_SIZE, spotsLeft);
      const rowFree = Math.min(freeLeft, rowSize);
      result.push({
        label:   String.fromCharCode(65 + rowIndex),
        rowSize,
        rowFree,
        freePct: rowFree / rowSize,
      });
      spotsLeft -= rowSize;
      freeLeft  -= rowFree;
      rowIndex++;
    }
    return result;
  }, [totalSpots, free]);

  return (
    <View style={sg.block}>
      <Text style={sg.sectionTitle}>{t.spotsRealtime}</Text>
      {rows.map((row) => (
        <View key={row.label} style={sg.row}>
          <Text style={sg.label}>{t.row} {row.label}</Text>
          <View style={sg.barBg}>
            <View
              style={[
                sg.barFill,
                {
                  width: `${Math.round(row.freePct * 100)}%`,
                  backgroundColor:
                    row.rowFree === 0   ? DANGER  :
                    row.freePct > 0.5   ? SUCCESS : WARNING,
                },
              ]}
            />
          </View>
          <Text
            style={[
              sg.count,
              {
                color:
                  row.rowFree === 0           ? DANGER  :
                  row.rowFree === row.rowSize  ? SUCCESS : T.textMuted,
              },
            ]}
          >
            {row.rowFree}/{row.rowSize}
          </Text>
        </View>
      ))}
      <View style={sg.legendRow}>
        <View style={sg.legendItem}>
          <View style={[sg.legendDot, { backgroundColor: SUCCESS }]} />
          <Text style={sg.legendLabel}>{t.available}</Text>
        </View>
        <View style={sg.legendItem}>
          <View style={[sg.legendDot, { backgroundColor: DANGER }]} />
          <Text style={sg.legendLabel}>{t.full}</Text>
        </View>
        <View style={sg.legendItem}>
          <View style={[sg.legendDot, { backgroundColor: WARNING }]} />
          <Text style={sg.legendLabel}>{t.partial}</Text>
        </View>
      </View>
    </View>
  );
}

const makeSgStyles = (T) => StyleSheet.create({
  block:        { marginBottom: 24 },
  titleRow:     { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 14 },
  sectionTitle: { color: T.text, fontSize: 15, fontWeight: "800", marginBottom: 12 },
  dotGrid:      { flexDirection: "row", flexWrap: "wrap", gap: DOT_GAP },
  dot:          { width: DOT_SIZE, height: DOT_SIZE, borderRadius: 6 },
  row:          { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  label:        { color: T.textMuted, fontSize: 12, fontWeight: "700", width: 60 },
  barBg:        { flex: 1, height: 26, backgroundColor: T.surface, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: T.border },
  barFill:      { height: "100%", borderRadius: 8 },
  count:        { fontSize: 12, fontWeight: "700", width: 36, textAlign: "right" },
  legendRow:    { flexDirection: "row", gap: 16, marginTop: 8 },
  legendItem:   { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot:    { width: 10, height: 10, borderRadius: 3 },
  legendLabel:  { color: T.textMuted, fontSize: 12 },
});

function PinnedActions({ free, occupied, updating, onAction, t, T }) {
  const pa = useMemo(() => makePaStyles(T), [T]);

  return (
    <View style={pa.wrapper}>
      <TouchableOpacity
        style={[pa.btn, pa.btnLeft, (updating || free <= 0) && pa.btnDisabled]}
        onPress={() => onAction("arrival")}
        disabled={updating || free <= 0}
        activeOpacity={0.8}
      >
        {updating ? (
          <ActivityIndicator color={DANGER} size="small" />
        ) : (
          <>
            <Text style={[pa.number, { color: DANGER }]}>-1</Text>
            <Text style={pa.label}>{t.arrival}</Text>
            {free <= 0 && <Text style={pa.hint}>{t.parkingFull}</Text>}
          </>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={[pa.btn, pa.btnRight, (updating || occupied <= 0) && pa.btnDisabled]}
        onPress={() => onAction("departure")}
        disabled={updating || occupied <= 0}
        activeOpacity={0.8}
      >
        {updating ? (
          <ActivityIndicator color={SUCCESS} size="small" />
        ) : (
          <>
            <Text style={[pa.number, { color: SUCCESS }]}>+1</Text>
            <Text style={pa.label}>{t.departure}</Text>
            {occupied <= 0 && <Text style={pa.hint}>{t.noCars}</Text>}
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

const makePaStyles = (T) => StyleSheet.create({
  wrapper:     { position: "absolute", bottom: 102, left: 16, right: 16, flexDirection: "row", gap: 12 },
  btn:         { flex: 1, borderRadius: 18, paddingVertical: 18, alignItems: "center", backgroundColor: T.surface, ...SHADOW },
  btnLeft:     { borderWidth: 1, borderColor: DANGER  },
  btnRight:    { borderWidth: 1, borderColor: SUCCESS },
  btnDisabled: { opacity: 0.4 },
  number:      { fontSize: 28, fontWeight: "900" },
  label:       { color: T.text, marginTop: 4, fontWeight: "700", fontSize: 13 },
  hint:        { color: T.textMuted, fontSize: 10, marginTop: 2 },
});

export default function GuardDashboardContent({ profile, parentNavigation, lastScanResult, onReservationCountChange }) {
  // ALL hooks must be declared before any early return
  const uid = auth.currentUser?.uid;
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);

  const lang = useLang(profile?.lang || "fr");
  const [lot,           setLot]           = useState(null);
  const [reservations,  setReservations]  = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [updating,      setUpdating]      = useState(false);
  const [isOnline,      setIsOnline]      = useState(true);
  const [togglingStatus,setTogglingStatus]= useState(false);
  const [aiAlert,       setAiAlert]       = useState(null);
  const [alertDismissed,setAlertDismissed]= useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifModalVisible, setNotifModalVisible] = useState(false);

  const t = useT(lang);

  // reserved is now part of the derived counts
  const totalSpots = lot?.capacity  ?? 20;
  const reserved   = lot?.reserved  ?? 0;
  const free       = lot?.available ?? 0;
  const occupied   = Math.max(totalSpots - free - reserved, 0);

  const lotId = profile?.lotId;
  const pendingCash = reservations.filter(
    (r) => r.paymentMethod === "especes" && r.status === "pending"
  );

  const handleConfirmCashReceived = async (reservationId) => {
    try {
      await requestCashPaymentConfirmation(reservationId);
    } catch (e) {
      Alert.alert(t.error, "Impossible de confirmer le paiement.");
    }
  };

  // ── Presence heartbeat — lets the dashboard know the guard app is open ──
  useEffect(() => {
  if (!uid || !lotId) return;   // ← guard: skip entirely until lotId is real
  let interval;

  const writeHeartbeat = async () => {
    try {
      await setDoc(
        doc(db, "guardPresence", uid),
        { lastSeen: serverTimestamp(), lotId },
        { merge: true }
      );
    } catch (e) {
      console.error("guardPresence heartbeat failed:", e);
    }
  };

  const startHeartbeat = () => {
    writeHeartbeat();
    interval = setInterval(writeHeartbeat, 60000);
  };

  const stopHeartbeat = () => {
    if (interval) clearInterval(interval);
  };

  const sub = AppState.addEventListener("change", (nextState) => {
    if (nextState === "active") startHeartbeat();
    else stopHeartbeat();
  });

  startHeartbeat();

  return () => {
    stopHeartbeat();
    sub.remove();
  };
}, [uid, lotId]);

  useEffect(() => {
    if (!lot) return;
    const ratio = free / Math.max(totalSpots, 1);
    const newAlert =
      free === 0   ? t.alertFull :
      ratio < 0.2  ? t.alertFewSpots(free) :
      null;

    if (newAlert !== aiAlert) {
      setAiAlert(newAlert);
      setAlertDismissed(false);
    }
  }, [free, totalSpots, lot, lang]);

  // ── Notifications ──────────────────────────
  useEffect(() => {
    if (!uid) return;
    const unsub = subscribeToUserNotifications(
      uid,
      (notifs) => setNotifications(notifs),
      (error) => console.error("subscribeToUserNotifications error:", error?.code, error?.message)
    );
    return () => unsub();
  }, [uid]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpenNotifications = async () => {
    setNotifModalVisible(true);
    const unread = notifications.filter((n) => !n.read);
    for (const n of unread) {
      try { await markNotificationRead(n.id); } catch (e) { console.error("markNotificationRead error:", e); }
    }
  };

  const refreshLot = useCallback(async () => {
    if (!lotId) return;
    const data = await getParkingLot(lotId);
    setLot(data);
    setIsOnline(data?.isOnline !== false);
  }, [lotId]);

  useEffect(() => {
    if (!lotId) return;
    refreshLot().finally(() => setLoading(false));
  }, [refreshLot]);

  useEffect(() => {
    if (!lotId) return;
    const unsub = subscribeToPendingReservations(lotId, (res) => setReservations(res));
    return () => unsub();
  }, [lotId]);

  // ── FIX: only count reservations that actually need guard action.
  // subscribeToPendingReservations now also returns "paid" and
  // "awaiting_driver_confirmation" reservations (needed so they don't
  // disappear from the lists mid-flow), but those are waiting on the
  // DRIVER, not the guard — they shouldn't inflate the guard's badge.
  useEffect(() => {
    const actionable = reservations.filter((r) => r.status === "pending").length;
    onReservationCountChange?.(actionable);
  }, [reservations, onReservationCountChange]);

  const handleAction = async (actionType) => {
    if (actionType === "arrival"   && free     <= 0) return;
    if (actionType === "departure" && occupied <= 0) return;
    setUpdating(true);
    try {
      await updateSpotCount(lotId, actionType === "arrival" ? -1 : +1);
      await refreshLot();
    } catch {
      Alert.alert(t.error, t.errorUpdate);
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleStatus = () => {
    const newStatus = !isOnline;
    Alert.alert(
      newStatus ? t.openParking : t.closeParking,
      newStatus ? t.confirmOpen : t.confirmClose,
      [
        { text: t.cancel, style: "cancel" },
        {
          text: t.confirm,
          style: newStatus ? "default" : "destructive",
          onPress: async () => {
            setTogglingStatus(true);
            try {
              await updateParkingStatus(lotId, newStatus);
              setIsOnline(newStatus);
              setLot((prev) => ({ ...prev, isOnline: newStatus }));
            } catch {
              Alert.alert(t.error, t.errorStatus);
            } finally {
              setTogglingStatus(false);
            }
          },
        },
      ]
    );
  };

  // ── Rest / disabled check — signs the guard out as soon as the owner pauses the account ──
useEffect(() => {
  if (!uid) return;
  let handled = false;
  const unsub = onSnapshot(
    doc(db, "users", uid),
    async (snap) => {
      const data = snap.data();
      const until = data?.suspendedUntil?.toMillis?.() ?? 0;
      const onRest = until > Date.now();
      if (handled || !(onRest || data?.disabled)) return;
      handled = true;
      const msg = onRest
        ? `Votre compte est en pause jusqu'au ${new Date(until).toLocaleString()}.`
        : "Votre compte est désactivé.";
      try { await signOut(auth); } catch (e) { console.error("signOut failed:", e); }
      Alert.alert("Compte en repos", msg);
    },
    (error) => console.error("user doc listener error:", error?.code, error?.message)
  );
  return () => unsub();
}, [uid]);

  // early returns come AFTER all hooks
  if (!lotId) {
    return (
      <View style={styles.center}>
        <Text style={{ color: DANGER }}>Parking introuvable. Reconfigurez votre profil.</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={T.brandAccent} />
      </View>
    );
  }

  const showAlert = aiAlert && !alertDismissed;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        <View style={styles.topOverlay}>
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>{t.dashboard}</Text>
            <Text style={styles.pageSubtitle}>{lot?.name || "Parking Central"}</Text>
          </View>

          <TouchableOpacity
            style={styles.bellBtn}
            onPress={handleOpenNotifications}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <Feather name="bell" size={20} color={T.text} />
            {unreadCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          {lastScanResult && (
            <View style={[styles.scanBadge, { backgroundColor: lastScanResult.ok ? SUCCESS : DANGER }]}>
              <Text style={styles.scanBadgeText}>{lastScanResult.ok ? "✓" : "✗"}</Text>
            </View>
          )}
        </View>

        <View style={styles.statsRow}>
          <View style={[styles.statTile, { borderColor: SUCCESS }]}>
            <Text style={[styles.statValue, { color: SUCCESS }]}>{free}</Text>
            <Text style={styles.statLabel}>{t.free}</Text>
          </View>
          <View style={[styles.statTile, { borderColor: DANGER }]}>
            <Text style={[styles.statValue, { color: DANGER }]}>{occupied}</Text>
            <Text style={styles.statLabel}>{t.occupied}</Text>
          </View>
          {/* Show reserved count as its own tile so guard knows the split */}
          <View style={[styles.statTile, { borderColor: T.brandAccent }]}>
            <Text style={[styles.statValue, { color: T.brandAccent }]}>{reserved}</Text>
            <Text style={styles.statLabel}>{t.reserved ?? "Réservés"}</Text>
          </View>
          <View style={[styles.statTile, { borderColor: INFO }]}>
            <Text style={[styles.statValue, { color: INFO }]}>{totalSpots}</Text>
            <Text style={styles.statLabel}>{t.total}</Text>
          </View>
        </View>

        <View style={[styles.statusCard, isOnline ? styles.statusCardOnline : styles.statusCardOffline]}>
          <View style={styles.statusLeft}>
            <Text style={styles.statusIcon}>{isOnline ? "🟢" : "🔴"}</Text>
            <View>
              <Text style={styles.statusTitle}>{isOnline ? t.startShift : t.endShift}</Text>
              <Text style={styles.statusSub}>{isOnline ? t.visibleDrivers : t.hiddenDrivers}</Text>
            </View>
          </View>
          {togglingStatus
            ? <ActivityIndicator color={T.brandAccent} />
            : <Switch value={isOnline} onValueChange={handleToggleStatus} trackColor={{ false: DANGER, true: SUCCESS }} thumbColor="#fff" />
          }
        </View>

        {showAlert && (
          <View style={styles.aiAlertCard}>
            <Text style={styles.aiAlertText}>{aiAlert}</Text>
            <TouchableOpacity
              style={styles.aiAlertDismiss}
              onPress={() => setAlertDismissed(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.aiAlertDismissText}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* pass reserved so SmartParkingGrid uses the correct occupied count */}
        <SmartParkingGrid totalSpots={totalSpots} free={free} reserved={reserved} t={t} T={T} />
   
        {pendingCash.length > 0 && (
          <View style={{ marginBottom: 20 }}>
            <Text style={styles.pageTitle}>Paiements en espèces à confirmer</Text>
            {pendingCash.map((r) => (
              <View key={r.id} style={[styles.statTile, { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 }]}>
                <View>
                  <Text style={{ color: T.text, fontWeight: "800" }}>{r.driverName}{r.spotNumber ? ` · S-${r.spotNumber}` : ""}</Text>
                  <Text style={{ color: T.textMuted, fontSize: 12 }}>{r.amount} DH</Text>
                </View>
                <TouchableOpacity
                  style={{ backgroundColor: SUCCESS, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 }}
                  onPress={() => handleConfirmCashReceived(r.id)}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>Paiement reçu</Text>
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}


      </ScrollView>

      {/* occupied passed here now correctly excludes reserved */}
      <PinnedActions free={free} occupied={occupied} updating={updating} onAction={handleAction} t={t} T={T} />

      <Modal
        visible={notifModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setNotifModalVisible(false)}
      >
        <View style={styles.notifOverlay}>
          <View style={styles.notifModal}>
            <View style={styles.notifHeader}>
              <Text style={styles.notifHeaderTitle}>Notifications</Text>
              <TouchableOpacity onPress={() => setNotifModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.notifClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.notifList} showsVerticalScrollIndicator={false}>
              {notifications.length === 0 && (
                <Text style={styles.notifEmpty}>Aucune notification pour le moment.</Text>
              )}
              {notifications.map((n) => (
                <View key={n.id} style={[styles.notifRow, !n.read && styles.notifRowUnread]}>
                  <Text style={styles.notifTitle}>{n.title}</Text>
                  <Text style={styles.notifMessage}>{n.message}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingTop: 50, paddingBottom: 210 },

  topOverlay:   {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.isDark ? "rgba(9, 11, 17, 0.5)" : "rgba(255,255,255,0.7)",
    borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 20,
    borderWidth: T.isDark ? 0 : 1, borderColor: T.border,
  },
  pageTitle:    { color: T.text, fontSize: 16, fontWeight: "900" },
  pageSubtitle: { color: T.textMuted, fontSize: 12, marginTop: 2 },

  scanBadge:     { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  scanBadgeText: { color: "#fff", fontSize: 18, fontWeight: "900" },

  bellBtn:        { width: 40, height: 40, borderRadius: 20, backgroundColor: T.surface, justifyContent: "center", alignItems: "center", marginLeft: 10, borderWidth: 1, borderColor: T.border },
  bellBadge:      { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: DANGER, justifyContent: "center", alignItems: "center", paddingHorizontal: 4 },
  bellBadgeText:  { color: "#fff", fontSize: 10, fontWeight: "900" },

  statsRow:  { flexDirection: "row", gap: 12, marginBottom: 16 },
  statTile:  { flex: 1, backgroundColor: T.surface, borderRadius: 16, padding: 16, alignItems: "center", borderWidth: 1 },
  statValue: { fontSize: 26, fontWeight: "900", marginBottom: 4 },
  statLabel: { color: T.textMuted, fontSize: 11, fontWeight: "700" },

  statusCard:        { borderRadius: 18, padding: 16, marginBottom: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statusCardOnline:  { backgroundColor: T.isDark ? "rgba(22,163,74,0.12)"  : "rgba(22,163,74,0.08)",  borderWidth: 1, borderColor: SUCCESS },
  statusCardOffline: { backgroundColor: T.isDark ? "rgba(220,38,38,0.12)" : "rgba(220,38,38,0.08)", borderWidth: 1, borderColor: DANGER },
  statusLeft:        { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  statusIcon:        { fontSize: 22 },
  statusTitle:       { color: T.text, fontWeight: "800", fontSize: 14 },
  statusSub:         { color: T.textMuted, fontSize: 11, marginTop: 2 },

  aiAlertCard:        { backgroundColor: T.isDark ? "rgba(234,179,8,0.12)" : "rgba(234,179,8,0.10)", borderWidth: 1, borderColor: WARNING, borderRadius: 14, padding: 14, marginBottom: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  aiAlertText:        { color: WARNING, fontWeight: "700", fontSize: 13, flex: 1 },
  aiAlertDismiss:     { paddingLeft: 12 },
  aiAlertDismissText: { color: WARNING, fontSize: 16, fontWeight: "900" },

  notifOverlay:      { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  notifModal:        { backgroundColor: T.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "70%", paddingBottom: 24 },
  notifHeader:       { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1, borderBottomColor: T.border },
  notifHeaderTitle:  { color: T.text, fontSize: 16, fontWeight: "900" },
  notifClose:        { color: T.textMuted, fontSize: 18, fontWeight: "700" },
  notifList:         { paddingHorizontal: 20, paddingTop: 10 },
  notifEmpty:        { color: T.textMuted, fontSize: 13, textAlign: "center", paddingVertical: 30 },
  notifRow:          { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: T.border },
  notifRowUnread:    { backgroundColor: T.isDark ? "rgba(59,130,246,0.06)" : "rgba(59,130,246,0.08)" },
  notifTitle:        { color: T.text, fontSize: 13, fontWeight: "800", marginBottom: 3 },
  notifMessage:      { color: T.textMuted, fontSize: 12 },
});
