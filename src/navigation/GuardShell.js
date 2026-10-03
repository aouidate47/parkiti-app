// ─────────────────────────────────────────────
//  GUARD SHELL
//  Single persistent BottomNavBar.
//  Content area swaps between Home / Chat / Reservations
//  via local state — the nav bar NEVER unmounts or re-renders.
//
//  Scan  → opens QR modal (no tab highlight)
//  Menu  → opens drawer  (no tab highlight)
// ─────────────────────────────────────────────

import React, { useState, useRef, useCallback, useEffect } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View, Alert } from "react-native";
import { CameraView } from "expo-camera";
import { useTheme } from "../config/theme";
import { useT, useLang } from "../config/i18n";

import BottomNavBar          from "../components/BottomNavBar";
import DrawerMenuScreen      from "../screens/DrawerMenuScreen";
import GuardDashboardContent from "../screens/GuardDashboard";
import GuardChatsContent     from "../screens/GuardChatsScreen";
import RequestGuardHistory   from "../screens/RequestGuardHistoryScreen";
import { validateTicketCode } from "../services/firestore";

// Map tab id → screen key (only the three real screens)
const SCREEN_TABS = ["home", "chat", "reservations"];

export default function GuardShell({ navigation, route }) {
  const { profile, initialTab } = route.params || {};

  // ── Active screen ──────────────────────────────────────────
  // Default to the tab requested by caller, or "home"
  const getInitialScreen = () => {
    if (initialTab === "Reservations") return "reservations";
    if (initialTab === "Chat")         return "chat";
    return "home";
  };
  const [activeTab, setActiveTab] = useState(getInitialScreen);

  useEffect(() => {
    const requestedTab = route.params?.initialTab;
    if (!requestedTab) return;
    if (requestedTab === "Reservations") setActiveTab("reservations");
    if (requestedTab === "Chat") setActiveTab("chat");
    if (requestedTab === "Home") setActiveTab("home");
  }, [route.params?.initialTab]);

  // ── Scanner ────────────────────────────────────────────────
  const [scannerVisible, setScannerVisible] = useState(false);
  const [lastScanResult, setLastScanResult] = useState(null);
  const isScanning = useRef(false);

  const lang = useLang(profile?.lang || "fr");
  const t = useT(lang);

  const openScanner = useCallback(() => {
    isScanning.current = false;
    setScannerVisible(true);
  }, []);

  const handleScan = async ({ data }) => {
    if (isScanning.current) return;
    isScanning.current = true;
    setScannerVisible(false);
    try {
      const reservation = await validateTicketCode(data);
      if (!reservation) throw new Error("not found");
      const name = reservation.driverName || "le conducteur";
      setLastScanResult({ ok: true, name });
      Alert.alert(
        "Ticket valide",
        `Bienvenue ${name}`,
        [{
          text: "OK",
          onPress: () => { isScanning.current = false; setLastScanResult(null); },
        }],
        { cancelable: false },
      );
    } catch {
      setLastScanResult({ ok: false });
      Alert.alert(
        "Ticket invalide",
        "Ce code n'est pas reconnu.",
        [
          { text: "OK",        onPress: () => { isScanning.current = false; setLastScanResult(null); } },
          { text: "Réessayer", style: "cancel", onPress: () => { isScanning.current = false; setLastScanResult(null); setScannerVisible(true); } },
        ],
        { cancelable: false },
      );
    }
  };

  // ── Drawer ─────────────────────────────────────────────────
  const [drawerVisible, setDrawerVisible] = useState(false);

  const T = useTheme();

  // ── FIX: separate counters — one per screen, so GuardDashboardContent's
  // pending-reservations count and GuardChatsContent's unread-chats count
  // no longer fight over one shared setter. ────────────────────
  const [pendingReservationCount, setPendingReservationCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // ── Tab press handler ──────────────────────────────────────
  const handleTabPress = useCallback((tabId) => {
    if (tabId === "scan") { openScanner(); return; }
    if (tabId === "menu") { setDrawerVisible(true); return; }
    // One of the three real screens — just swap content
    setActiveTab(tabId);
  }, [openScanner]);

  // ── Content rendering ──────────────────────────────────────
  // All three screens are always mounted but only one is visible.
  // This keeps their state alive (scroll pos, data, etc.)
  // and avoids re-fetch on every tab switch.
  const screenStyle = (id) => ({
    flex: 1,
    display: activeTab === id ? "flex" : "none",
  });

  return (
    <View style={s.root}>

      {/* ── Screen content area ─────────────────────────────── */}
      <View style={s.content}>

        {/* Home / Dashboard */}
        <View style={screenStyle("home")}>
          <GuardDashboardContent
            profile={profile}
            parentNavigation={navigation}
            lastScanResult={lastScanResult}
            onReservationCountChange={setPendingReservationCount}
          />
        </View>

        {/* Chat */}
        <View style={screenStyle("chat")}>
          <GuardChatsContent
            profile={profile}
            parentNavigation={navigation}
            onVisibleChatCountChange={setUnreadChatCount}
          />
        </View>

        {/* Reservations */}
        <View style={screenStyle("reservations")}>
          <RequestGuardHistory
            profile={profile}
            parentNavigation={navigation}
          />
        </View>

      </View>

      {/* ── Locked nav bar — rendered once, never unmounts ──── */}
      <BottomNavBar
        activeTab={activeTab}
        reservationCount={pendingReservationCount}
        chatCount={unreadChatCount}
        onTabPress={handleTabPress}
      />

      {/* ── QR Scanner modal ────────────────────────────────── */}
      <Modal
        visible={scannerVisible}
        animationType="slide"
        onRequestClose={() => { isScanning.current = false; setScannerVisible(false); }}
      >
        <View style={{ flex: 1, backgroundColor: "#000" }}>
          <CameraView
            style={{ flex: 1 }}
            facing="back"
            onBarcodeScanned={isScanning.current ? undefined : handleScan}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          />
          <View style={s.scanOverlay}>
            <View style={[s.scanFrame, { borderColor: T.brandAccent }]} />
            <Text style={s.scanHint}>Alignez le QR code dans le cadre</Text>
          </View>
          <TouchableOpacity
            style={[s.closeScanBtn, { borderColor: T.brandAccent }]}
            onPress={() => { isScanning.current = false; setScannerVisible(false); }}
          >
            <Text style={[s.closeScanText, { color: T.brandAccent }]}>✕  Fermer</Text>
          </TouchableOpacity>
        </View>
      </Modal>

      {/* ── Drawer ──────────────────────────────────────────── */}
      <DrawerMenuScreen
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
        navigation={navigation}
        userName={profile?.name || "Gardien"}
        userRole="guard"
        onRoleSwitch={(newRole) => {
          if (newRole === "driver") navigation.replace("DriverMap");
        }}
      />

    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  // Content fills everything; nav bar floats absolutely above via BottomNavBar's own styles
  content: { flex: 1 },

  scanOverlay: {
    position: "absolute",
    top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: "center",
    alignItems: "center",
  },
  scanFrame: {
    width: 220,
    height: 220,
    borderWidth: 3,
    borderColor: "#C0F01F",
    borderRadius: 20,
  },
  scanHint: { color: "#fff", marginTop: 20, fontWeight: "700", fontSize: 14 },

  closeScanBtn: {
    position: "absolute",
    bottom: 50,
    alignSelf: "center",
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#C0F01F",
  },
  closeScanText: { color: "#C0F01F", fontWeight: "800", fontSize: 15 },
});