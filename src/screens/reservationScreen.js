import WalletCard from '../components/WalletCard';
import { useWalletDisplay } from '../services/walletDisplay';
// ─────────────────────────────────────────────
//  RESERVATION SCREEN — PARKITI  (Fixed Layout, No Scroll)
//  Marrakech Smart Parking — now theme-aware (auto light/dark)
//  Pricing: per-hour rate with daily cap + flat reservation fee
// ─────────────────────────────────────────────

import React, { useState, useRef, useCallback, useEffect, useMemo } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Image, ActivityIndicator, Alert, TextInput, Animated, Modal,
  Platform, Keyboard, KeyboardAvoidingView, TouchableWithoutFeedback,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import QRCode from "react-native-qrcode-svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { doc, getDoc, updateDoc, addDoc, collection, serverTimestamp, onSnapshot, arrayUnion } from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { API_BASE_URL } from "../config/api";
import { useTheme } from "../config/theme";
import { useT } from "../config/i18n";
import { createReservation, confirmCashPayment, disputeCashPayment } from "../services/firestore";
// DEMO-ONLY
import { isDemoMode } from "../demo/isDemoMode";
import { subscribeDemoWallet } from "../demo/demoWallet";
import { subscribeDemoReservation } from "../demo/demoReservations";
// END DEMO-ONLY
import { Ionicons, MaterialCommunityIcons, MaterialIcons } from "@expo/vector-icons";
import Svg, { Rect, Circle } from "react-native-svg";
import { WebView } from "react-native-webview";

// ─── Brand constants (stay fixed regardless of light/dark mode) ──
const LIME        = "#C5F135";
const LIME_DARK   = "#9DC41A";
const VISA_BLUE   = "#1A1F9C";
const PARKING_CLOSED_IMG = require("../../reservationpngs/blackparking.webp");

const { width: SW, height: SH } = Dimensions.get("window");

// How long the "confirming payment" screen waits for the server before giving up
const CONFIRM_TIMEOUT_MS = 90000;

// ─── Pricing config (per lot, with fallback defaults) ─────────
// basePricePerHour: DH charged per hour, billed in 30-min blocks
// dayCapPrice: max total charge regardless of duration (protects long stays)
// reservationFeePercent: markup for holding the spot, added on top
//
// Field names match what GuardSetupScreen / DriverMapScreen save:
//   pricing.pricePerHour (or lot.pricePerHour) and pricing.dayPrice (or lot.dayPrice).
// The old names (basePricePerHour / dayCapPrice) are still accepted as fallbacks.
const getLotPricing = (lot) => {
  const p = lot?.pricing || {};
  return {
    basePricePerHour: p.pricePerHour ?? lot?.pricePerHour ?? p.basePricePerHour ?? p['1h'] ?? lot?.normalPrice ?? 5,
    dayCapPrice: p.dayPrice ?? lot?.dayPrice ?? p.dayCapPrice ?? 25,
    reservationFeePercent: p.reservationFeePercent ?? 0.20, // 20% markup
  };
};

// Calculates parking cost from a duration in minutes, billed per 30-min
// block at basePricePerHour, capped at dayCapPrice, plus a reservation fee.
function calculateParkingCost(durationMinutes, pricing) {
  const { basePricePerHour, dayCapPrice, reservationFeePercent } = pricing;
  const blocks30min = Math.max(1, Math.ceil(durationMinutes / 30));
  const rawCost = blocks30min * (basePricePerHour / 2);
  const hitDailyCap = rawCost >= dayCapPrice;
  const parkingCost = Math.min(rawCost, dayCapPrice);
  const reservationFee = parseFloat((parkingCost * reservationFeePercent).toFixed(2));
  const total = parseFloat((parkingCost + reservationFee).toFixed(2));
  return { parkingCost, reservationFee, total, hitDailyCap };
}

// Formats a minutes value as a short label, e.g. 90 -> "1h30", 1440 -> "Journée"
function formatDuration(minutes, t) {
  if (minutes >= 1440) return t.fullDay;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h${m}`;
}

const DURATION_STEP = 15;      // minutes per stepper tap
const DURATION_MIN  = 30;      // minutes
const DURATION_MAX  = 1440;    // 24h, treated as "full day"

// ─── Top-view SVG Car (used only on TAKEN / occupied spots) ──
function CarSVG({ size = 34, color = "#666" }) {
  return (
    <Svg width={size * 0.6} height={size} viewBox="0 0 30 52">
      <Rect x="3" y="8" width="24" height="36" rx="5" fill="none" stroke={color} strokeWidth={1.6} />
      <Rect x="6" y="12" width="18" height="10" rx="2" fill="none" stroke={color} strokeWidth={1.2} />
      <Rect x="6" y="30" width="18" height="8" rx="2" fill="none" stroke={color} strokeWidth={1.2} />
      <Rect x="0"  y="10" width="4" height="8" rx="2" fill={color} />
      <Rect x="26" y="10" width="4" height="8" rx="2" fill={color} />
      <Rect x="0"  y="34" width="4" height="8" rx="2" fill={color} />
      <Rect x="26" y="34" width="4" height="8" rx="2" fill={color} />
    </Svg>
  );
}

// ─── Parking Grid (matches mockup: bordered label boxes when free,
//     bare car silhouette when taken, dashed lane + rotated text in the middle) ──
function ParkingGrid() {
  const theme = useTheme();
  const gridStyles = useMemo(() => makeGridStyles(theme), [theme]);

  return (
    <View style={gridStyles.wrapper}>
      <Image source={PARKING_CLOSED_IMG} style={gridStyles.centerImage} resizeMode="contain" />
    </View>
  );
}

// ─── Payment Toggle ───────────────────────────
function PaymentToggle({ selected, onSelect }) {
  const theme = useTheme();
  const t = useT();
  const toggleStyles = useMemo(() => makeToggleStyles(theme), [theme]);

  const options = [
    { id: "especes", label: t.cashMethod,   sub: t.payAtGuard      },
    { id: "wallet",  label: t.walletBrand,  sub: t.instantPayment  },
  ];
  return (
    <View style={toggleStyles.row}>
      {options.map((o) => {
        const active = selected === o.id;
        return (
          <TouchableOpacity
            key={o.id}
            style={[toggleStyles.pill, active && toggleStyles.pillActive]}
            onPress={() => onSelect(o.id)}
            activeOpacity={0.8}
          >
            <View style={toggleStyles.pillLeft}>
              <Text style={[toggleStyles.pillLabel, active && { color: theme.text }]}>{o.label}</Text>
              <Text style={toggleStyles.pillSub}>{o.sub}</Text>
            </View>
            <View style={[toggleStyles.radio, active && toggleStyles.radioActive]}>
              {active && <View style={toggleStyles.radioDot} />}
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

// ─── Duration Stepper (replaces the old fixed 1h/2h/3h/day chips) ──
// Lets the driver pick any duration in 15-min steps from 30min to 24h.
// Once it reaches DURATION_MAX it's treated as a full-day reservation.
function DurationStepper({ minutes, onChange, hitDailyCap }) {
  const theme = useTheme();
  const t = useT();
  const stepStyles = useMemo(() => makeStepperStyles(theme), [theme]);

  const dec = () => onChange(Math.max(DURATION_MIN, minutes - DURATION_STEP));
  const inc = () => onChange(Math.min(DURATION_MAX, minutes + DURATION_STEP));

  return (
    <View style={stepStyles.row}>
      <TouchableOpacity
        onPress={dec}
        disabled={minutes <= DURATION_MIN}
        style={[stepStyles.btn, minutes <= DURATION_MIN && stepStyles.btnDisabled]}
        activeOpacity={0.75}
      >
        <Ionicons name="remove" size={16} color={minutes <= DURATION_MIN ? theme.textSub : theme.text} />
      </TouchableOpacity>

      <View style={stepStyles.valueWrap}>
        <Text style={stepStyles.valueText}>{formatDuration(minutes, t)}</Text>
        {hitDailyCap && <Text style={stepStyles.capTag}>{t.dailyCapApplied}</Text>}
      </View>

      <TouchableOpacity
        onPress={inc}
        disabled={minutes >= DURATION_MAX}
        style={[stepStyles.btn, minutes >= DURATION_MAX && stepStyles.btnDisabled]}
        activeOpacity={0.75}
      >
        <Ionicons name="add" size={16} color={minutes >= DURATION_MAX ? theme.textSub : theme.text} />
      </TouchableOpacity>
    </View>
  );
}

// ─── Top-Up Sheet ─────────────────────────────
// ─────────────────────────────────────────────
//  MAIN SCREEN
// ─────────────────────────────────────────────
export default function ReservationScreen({ navigation, route }) {
  const theme = useTheme();
  const t = useT();
  const s = useMemo(() => makeMainStyles(theme), [theme]);

  const { lot, driverId, driverName, routeDurationMinutes } = route.params || {};
  const PRICING = getLotPricing(lot);

  const ALL_SPOTS  = [15, 16, 17, 18, 19, 20];
  const TAKEN      = [16, 19];

  const [durationMinutes, setDurationMinutes] = useState(60); // default 1h
  const [paymentMethod,   setPaymentMethod]   = useState("wallet");
  // Numbered spaces in the illustration are examples, not assigned inventory.
  const [selectedSpot,    setSelectedSpot]    = useState(null);
  const [loading,         setLoading]         = useState(false);
  const [ticket,          setTicket]          = useState(null);
  const [reservationId,   setReservationId]   = useState(null);
  const [walletBalance,   setWalletBalance]   = useState(0);
  const [loadingWallet,   setLoadingWallet]   = useState(true);
  const [awaitingConfirm, setAwaitingConfirm] = useState(false);


  const uid  = auth.currentUser?.uid || driverId || "anonymous";
  const { display } = useWalletDisplay(uid);

  useEffect(() => {
    // DEMO-ONLY
    if (isDemoMode()) {
      return subscribeDemoWallet(uid, (balance) => {
        setWalletBalance(balance);
        setLoadingWallet(false);
      });
    }
    // END DEMO-ONLY
    return onSnapshot(doc(db, 'users', uid), snap => {
      setWalletBalance(Number(snap.data()?.walletBalance || 0));
      setLoadingWallet(false);
    }, () => setLoadingWallet(false));
  }, [uid]);

  useEffect(() => {
    if (!ticket || ticket.paymentMethod !== "especes" || !reservationId) return;
    // DEMO-ONLY
    if (isDemoMode() && reservationId.startsWith("demo-res-")) {
      return subscribeDemoReservation(reservationId, (data) => {
        setAwaitingConfirm(data.status === "awaiting_driver_confirmation");
      });
    }
    // END DEMO-ONLY
    const unsub = onSnapshot(doc(db, "reservations", reservationId), (snap) => {
      if (!snap.exists()) return;
      setAwaitingConfirm(snap.data().status === "awaiting_driver_confirmation");
    });
    return () => unsub();
  }, [ticket, reservationId]);

  const handleDriverConfirm = async () => {
    try {
      await confirmCashPayment(reservationId);
    } catch (e) { Alert.alert(t.error, t.cannotConfirm); }
  };

  const handleDriverDispute = async () => {
    try {
      await disputeCashPayment(reservationId);
      Alert.alert(t.disputeLogged, t.disputeLoggedMsg);
    } catch (e) { Alert.alert(t.error, t.cannotDispute); }
  };

  const costBreakdown = useMemo(
  () => calculateParkingCost(durationMinutes, PRICING),
  [durationMinutes, PRICING.basePricePerHour, PRICING.dayCapPrice, PRICING.reservationFeePercent]
  );
  const total = costBreakdown.total;

  const bookingRequest = useRef(null);
  const handleConfirm = async () => {
    if (loading) return;
    if (!lot)          { Alert.alert(t.error, t.noLotSelected); return; }
    const amount = total;
    if (paymentMethod === "wallet" && walletBalance < amount) {
      Alert.alert(t.insufficientBalance,
        t.missingAmountAlert((amount - walletBalance).toFixed(2)),
        [{ text: t.rechargeBtn, onPress: () => navigation.navigate("WalletCard") }, { text: t.cancel, style: "cancel" }]
      );
      return;
    }
    setLoading(true);
    try {
      const bookingKey = JSON.stringify([uid, lot.id, durationMinutes, paymentMethod, amount]);
      if (bookingRequest.current?.key !== bookingKey) {
        bookingRequest.current = { key: bookingKey, id: doc(collection(db, 'reservations')).id };
      }
      // Retain the request ID after ambiguous network failures; retries cannot double-charge.
      const booking = await createReservation({
        lotId: lot.id, durationMinutes, paymentMethod,
        expectedAmount: amount, routeDurationMinutes: routeDurationMinutes ?? null,
        requestId: bookingRequest.current.id,
      });
      const resId = booking.reservationId;
      const tk = {
        ...booking, spotNumber: null,
        durationLabel: formatDuration(booking.durationMinutes, t),
        createdAt: new Date().toISOString(),
      };
      setReservationId(resId);
      setTicket(tk);
      await AsyncStorage.setItem("lastTicket", JSON.stringify(tk)).catch(console.warn);
      if (paymentMethod === "wallet") {
        // DEMO-ONLY
        if (isDemoMode()) return;
        // END DEMO-ONLY
        try {
          const updatedWallet = await getDoc(doc(db, "users", uid));
          setWalletBalance(Number(updatedWallet.data()?.walletBalance || 0));
        } catch (error) { console.warn("Wallet refresh failed after successful booking", error); }
      }
    } catch (err) {
      Alert.alert(t.error, err.message || t.reservationImpossible);
      console.error(err);
    } finally { setLoading(false); }
  };

  // ─── Ticket view (kept as a fixed white paper-style receipt in both modes) ──
  if (ticket) {
    return (
      <SafeAreaView style={s.container}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 30, paddingBottom: 50 }}>
          <View style={{ alignItems: "center", marginBottom: 28 }}>
            <View style={s.successCircle}>
              <Ionicons name="checkmark" size={36} color={LIME} />
            </View>
            <Text style={s.successTitle}>{t.reservationConfirmedTitle}</Text>
            <Text style={s.successSub}>{ticket.lotName}</Text>
          </View>

          <View style={s.ticketCard}>
            <Text style={s.ticketLotName}>{ticket.lotName}</Text>
            <Text style={s.ticketSub}>{t.ticketBrandLine}</Text>
            {ticket.paymentMethod !== "especes" ? (
              <View style={{ alignItems: "center", marginVertical: 20 }}>
                <QRCode value={ticket.ticketCode} size={180} color="#101010" backgroundColor="white" />
                <Text style={{ color: "#101010", fontWeight: "800", letterSpacing: 2, marginTop: 10, fontSize: 12 }}>{ticket.ticketCode}</Text>
                <Text style={{ color: "#999", fontSize: 11, marginTop: 4 }}>{t.showQrToGuard}</Text>
              </View>


                          ) : (
              <View style={{ alignItems: "center", padding: 20 }}>
                <MaterialCommunityIcons name="cash" size={48} color="#2E7D32" />
                <Text style={{ color: "#101010", fontSize: 32, fontWeight: "900" }}>{ticket.amount} DH</Text>
                <Text style={{ color: "#888", fontSize: 12, marginTop: 4 }}>{t.payAtGuardArrival}</Text>

                {awaitingConfirm && (
                  <View style={{ marginTop: 18, width: "100%" }}>
                    <Text style={{ color: "#101010", fontSize: 13, fontWeight: "700", textAlign: "center", marginBottom: 10 }}>
                      {t.guardMarkedPaid}
                    </Text>
                    <TouchableOpacity
                      style={{ backgroundColor: "#2E7D32", borderRadius: 14, paddingVertical: 12, alignItems: "center", marginBottom: 8 }}
                      onPress={handleDriverConfirm}
                    >
                      <Text style={{ color: "#fff", fontWeight: "800" }}>{t.confirm}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ borderColor: "#FF4D6A", borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: "center" }}
                      onPress={handleDriverDispute}
                    >
                      <Text style={{ color: "#FF4D6A", fontWeight: "800" }}>{t.reportProblem}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>

            )}
            {[[t.driver, ticket.driverName],
              [t.duration, ticket.durationLabel], [t.amount, `${ticket.amount} DH`], [t.date, ticket.time]
            ].map(([k, v]) => (
              <View key={k} style={s.ticketRow}>
                <Text style={s.ticketKey}>{k}</Text>
                <Text style={[s.ticketVal, k === t.amount && { color: "#1B5E20" }]}>{v}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity style={s.confirmBtn} onPress={() => navigation.navigate("DriverMap", { reservationMade: true, reservationId, lot, showRoute: true })}>
            <Text style={s.confirmBtnText}>{t.backToMap}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ─── Main form — FIXED on iOS, safety-net scrollable on Android ─────────────
  const enough = walletBalance >= total;
  const freeCount = ALL_SPOTS.filter(n => !TAKEN.includes(n)).length;

  return (
    <SafeAreaView style={s.container}>
      <ScrollView
        contentContainerStyle={s.fixedRoot}
        scrollEnabled={Platform.OS === "android"}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >

        {/* ── Back button (fixed, tiny) ── */}
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <View style={s.backCircle}>
            <Ionicons name="chevron-back" size={20} color={theme.textMuted} />
          </View>
        </TouchableOpacity>

        {/* ── 1. Wallet card ── */}
        <View style={s.sectionWallet}>
          {loadingWallet ? (
            <ActivityIndicator color={LIME} style={{ marginVertical: 14 }} />
          ) : (
            <WalletCard balance={walletBalance} display={display} onPress={() => navigation.navigate("WalletCard")} />
          )}
        </View>

        {/* ── 2. Payment method ── */}
        <View style={s.sectionPayment}>
          <PaymentToggle selected={paymentMethod} onSelect={setPaymentMethod} />
        </View>

        {/* ── 3. Parking spots (flexible — absorbs leftover space) ── */}
        <View style={s.sectionParking}>
          <ParkingGrid
            spots={ALL_SPOTS}
            takenSpots={TAKEN}
            selectedSpot={selectedSpot}
            onSelect={setSelectedSpot}
            totalFree={freeCount}
          />
        </View>

        {/* ── 4. Récapitulatif + Confirm button ── */}
        <View style={s.sectionRecap}>
          <Text style={s.recapTitle}>{t.recap}</Text>
          <View style={s.recapCard}>
            <View style={s.recapRow}>
              <Text style={s.recapKey}>{t.parking}</Text>
              <Text style={s.recapVal} numberOfLines={1}>{lot?.name || "—"}</Text>
            </View>

            <View style={s.recapRow}>
              <Text style={s.recapKey}>{t.duration}</Text>
              <DurationStepper
                minutes={durationMinutes}
                onChange={setDurationMinutes}
                hitDailyCap={costBreakdown.hitDailyCap}
              />
            </View>
            <View style={s.recapRow}>
              <Text style={s.recapKey}>{t.payment}</Text>
              <Text style={s.recapVal}>{paymentMethod === "wallet" ? t.walletBrand : t.cashMethod}</Text>
            </View>
            <View style={s.recapRow}>
              <Text style={s.recapKey}>{t.parkingCostLabel}</Text>
              <Text style={s.recapVal}>
                {costBreakdown.parkingCost} DH{costBreakdown.hitDailyCap ? ` ${t.dayCapSuffix}` : ""}
              </Text>
            </View>
            <View style={s.recapRow}>
              <Text style={s.recapKey}>{t.reservationFeeLabel}</Text>
              <Text style={s.recapVal}>{costBreakdown.reservationFee} DH</Text>
            </View>
            <View style={s.recapDivider} />
            <View style={s.recapRow}>
              <Text style={s.recapTotalKey}>{t.totalLabel}</Text>
              <Text style={s.recapTotalVal}>{total} DH</Text>
            </View>
          </View>

          {paymentMethod === "wallet" && !enough && !loadingWallet && (
            <TouchableOpacity style={s.warnBanner} onPress={() => navigation.navigate("WalletCard")}>
              <Ionicons name="warning" size={14} color="#FF4D6A" />
              <Text style={s.warnText}>{t.insufficientBalance} · {t.missingAmount((total - walletBalance).toFixed(2))}</Text>
              <Text style={s.warnLink}>{t.rechargeCta}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[s.confirmBtn, (loading || (paymentMethod === "wallet" && !enough)) && { opacity: 0.4 }]}
            onPress={handleConfirm}
            disabled={loading || (paymentMethod === "wallet" && !enough)}
            activeOpacity={0.88}
          >
            {loading ? <ActivityIndicator color="#000" /> : (
              <Text style={s.confirmBtnText}>{t.confirmReservationBtn}</Text>
            )}
          </TouchableOpacity>
        </View>

      </ScrollView>

    </SafeAreaView>
  );
}

// ═══════════════════════════════════════════════
//  THEME-AWARE STYLE FACTORIES
//  (each returns a StyleSheet built from the current theme)
// ═══════════════════════════════════════════════

const makeGridStyles = (theme) => StyleSheet.create({
  wrapper: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  centerImage: { width: "100%", height: "100%" },

  col: { flexDirection: "column", justifyContent: "space-evenly", height: "100%" },
  colRight: { alignItems: "center" },

  cellFree: {
    minWidth: 64,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.borderMid,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  cellSelected: { borderColor: LIME, borderWidth: 1.5 },
  cellTaken: {
    minWidth: 64,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  takenImage: { width: 34, height: 52 },

  road: {
    width: 70,
    height: "92%",
    alignItems: "center",
    justifyContent: "center",
  },
  roadImage: { width: 64, height: "100%" },
});

const makeStepperStyles = (theme) => StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  btn: {
    width: 26, height: 26, borderRadius: 13,
    backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border,
    alignItems: "center", justifyContent: "center",
  },
  btnDisabled: { opacity: 0.4 },
  valueWrap: { alignItems: "center", minWidth: 62 },
  valueText: { color: theme.text, fontSize: 12, fontWeight: "800" },
  capTag: { color: LIME_DARK, fontSize: 8, fontWeight: "700", marginTop: 1 },
});

const makeToggleStyles = (theme) => StyleSheet.create({
  row:  { flexDirection: "row", gap: 10 },
  pill: {
    flex: 1,
    backgroundColor: theme.surfaceAlt,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: theme.border,
  },
  pillActive:  { borderColor: LIME + "60", backgroundColor: theme.lotRowActive },
  pillLeft:    { flex: 1 },
  pillLabel:   { color: theme.textMuted, fontSize: 13, fontWeight: "800", marginBottom: 1 },
  pillSub:     { color: theme.textSub, fontSize: 9 },
  radio: {
    width: 18, height: 18, borderRadius: 9,
    borderWidth: 2, borderColor: theme.borderMid,
    alignItems: "center", justifyContent: "center",
  },
  radioActive: { borderColor: LIME },
  radioDot:    { width: 9, height: 9, borderRadius: 4.5, backgroundColor: LIME },
});

const makeMainStyles = (theme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.bg },

  // Root for the ScrollView's contentContainerStyle — flexGrow (not flex) so it
  // stretches to fill the screen when content is short but still allows scrolling
  // if content is taller (Android safety net; scrollEnabled is false on iOS).
  fixedRoot: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },

  backBtn:    { marginBottom: 8 },
  backCircle: {
    width: 34, height: 34, borderRadius: 17,
    backgroundColor: theme.surfaceAlt,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: theme.border,
  },

  sectionWallet:  { marginBottom: 10 },
  sectionPayment: { marginBottom: 10 },

  // Parking grid: flexible, absorbs whatever vertical space is left
  sectionParking: {
    flex: 1,
    minHeight: 125,
    marginBottom: 10,
  },

  sectionRecap: {},

  recapTitle: { color: theme.text, fontSize: 15, fontWeight: "900", marginBottom: 8 },
  recapCard: {
    backgroundColor: theme.surfaceAlt,
    borderRadius: 16, padding: 14,
    borderWidth: 1, borderColor: theme.border,
    marginBottom: 10,
  },
  recapRow:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 5 },
  recapKey:      { color: theme.textMuted, fontSize: 12 },
  recapVal:      { color: theme.text, fontSize: 12, fontWeight: "600", maxWidth: "55%", textAlign: "right" },
  recapDivider:  { height: 1, backgroundColor: theme.border, marginVertical: 5 },
  recapTotalKey: { color: theme.text, fontSize: 15, fontWeight: "900" },
  recapTotalVal: { color: LIME, fontSize: 19, fontWeight: "900" },

  warnBanner: {
    flexDirection: "row", alignItems: "center", gap: 7,
    backgroundColor: "#FF4D6A18", borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: "#FF4D6A40", marginBottom: 10,
  },
  warnText: { color: "#FF4D6A", fontSize: 11, fontWeight: "600", flex: 1 },
  warnLink: { color: "#FF4D6A", fontSize: 11, fontWeight: "800" },

  confirmBtn: {
    backgroundColor: LIME, borderRadius: 28, paddingVertical: 15,
    alignItems: "center", justifyContent: "center",
    shadowColor: LIME, shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4, shadowRadius: 14, elevation: 10,
  },
  confirmBtnText: { color: "#000", fontWeight: "900", fontSize: 16, letterSpacing: 0.3 },

  // Ticket — kept as a fixed white paper-receipt look in both modes
  successCircle: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: LIME + "20", borderWidth: 2, borderColor: LIME,
    alignItems: "center", justifyContent: "center", marginBottom: 14,
  },
  successTitle: { color: theme.text, fontSize: 22, fontWeight: "900" },
  successSub:   { color: theme.textMuted, fontSize: 13, marginTop: 4 },
  ticketCard: {
    backgroundColor: "#fff", borderRadius: 24,
    padding: 24, alignItems: "center", marginBottom: 20,
  },
  ticketLotName: { color: "#101010", fontSize: 18, fontWeight: "900" },
  ticketSub:     { color: "#888", fontSize: 11, marginTop: 3, marginBottom: 4 },
  ticketRow: {
    flexDirection: "row", justifyContent: "space-between",
    width: "100%", paddingVertical: 8,
    borderTopWidth: 1, borderTopColor: "#f0f0f0",
  },
  ticketKey: { color: "#888", fontSize: 13 },
  ticketVal: { color: "#101010", fontSize: 13, fontWeight: "700" },
});
