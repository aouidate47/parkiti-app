// ─────────────────────────────────────────────
//  GUARD CHATS — TAB CONTENT
//  BottomNavBar now lives in GuardShell
//  LIGHT/DARK THEME AWARE (useTheme)
// ─────────────────────────────────────────────

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View, Text, StyleSheet, FlatList,
  TouchableOpacity, ActivityIndicator, Alert,
} from "react-native";
import { Swipeable } from "react-native-gesture-handler";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, query, where, onSnapshot, getDoc, doc } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { useTheme, SHADOW } from "../config/theme";
import { useLang, useT } from "../config/i18n";

// Semantic colors — stay fixed across light/dark
const SUCCESS = "#47D77A";
const PENDING = "#eab308";
const DELETE_RED = "#dc2626";

export default function GuardChatsContent({ profile, parentNavigation, onVisibleChatCountChange }) {
  const T = useTheme();
  const lang = useLang("fr");
  const t = useT(lang);
  const styles = useMemo(() => makeStyles(T), [T]);

  const [reservations, setReservations] = useState([]);
  const [hiddenIds,    setHiddenIds]    = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [guardName,    setGuardName]    = useState(profile?.name || t.guard);
  const [lotId,        setLotId]        = useState(profile?.lotId || null);
  const [selectMode,   setSelectMode]   = useState(false);
  const [selectedIds,  setSelectedIds]  = useState([]);

  const uid       = auth.currentUser?.uid;
  const hiddenKey = `hiddenChats_${uid}`;
  const swipeRefs = useRef({});

  // 1. One-time: load hidden-chats cache + resolve lotId/guardName
  //    (these are per-user profile facts, not something that needs to be live).
  useEffect(() => {
    const loadProfileInfo = async () => {
      if (!uid) { setLoading(false); return; }
      try {
        const stored = await AsyncStorage.getItem(hiddenKey);
        if (stored) setHiddenIds(JSON.parse(stored));
      } catch (_) {}

      if (lotId) return; // already have it from props

      try {
        const userSnap = await getDoc(doc(db, "users", uid));
        const userData = userSnap.data() || {};
        setGuardName(userData.name || t.guard);
        setLotId(userData.lotId || null);
      } catch (e) {
        console.error("GuardChatsContent profile fetch error:", e);
      }
    };
    loadProfileInfo();
  }, [uid]);

  // 2. Live: subscribe to reservations for this lot once lotId is known.
  //    New reservations now appear immediately, no tab-switch needed.
  useEffect(() => {
    if (!lotId) { setLoading(false); return; }

    const q = query(
      collection(db, "reservations"),
      where("lotId", "==", lotId),
      where("status", "in", ["pending", "confirmed", "paid"]),
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setReservations(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (error) => {
        console.error("GuardChatsContent reservations subscription error:", error?.code, error?.message);
        setLoading(false);
      }
    );

    return () => unsub();
  }, [lotId]);

  const visibleReservations = reservations.filter((r) => !hiddenIds.includes(r.id));

  // Reports the count of currently-visible conversation threads —
  // NOT unread messages (no per-message read state is tracked here).
  useEffect(() => {
    onVisibleChatCountChange?.(visibleReservations.length);
  }, [visibleReservations.length, onVisibleChatCountChange]);

  const persistHidden = async (updated) => {
    setHiddenIds(updated);
    try { await AsyncStorage.setItem(hiddenKey, JSON.stringify(updated)); } catch (_) {}
  };

  const handleDelete = (item) => {
    swipeRefs.current[item.id]?.close();
    Alert.alert(
      t.deleteConversation,
      t.deleteConversationConfirm(item.driverName || t.driver),
      [
        { text: t.cancel, style: "cancel" },
        { text: t.delete, style: "destructive", onPress: () => persistHidden([...hiddenIds, item.id]) },
      ]
    );
  };

  const toggleSelectMode = () => {
    if (selectMode) setSelectedIds([]);
    setSelectMode(!selectMode);
  };

  const toggleSelected = (id) =>
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

  const toggleSelectAll = () => {
    if (selectedIds.length === visibleReservations.length) setSelectedIds([]);
    else setSelectedIds(visibleReservations.map((r) => r.id));
  };

  const handleBulkDelete = () => {
    if (selectedIds.length === 0) return;
    Alert.alert(
      t.deleteConversation,
      t.deleteConversationsConfirm(selectedIds.length),
      [
        { text: t.cancel, style: "cancel" },
        {
          text: t.delete, style: "destructive",
          onPress: () => {
            persistHidden([...hiddenIds, ...selectedIds]);
            setSelectedIds([]);
            setSelectMode(false);
          },
        },
      ]
    );
  };

  const renderRightActions = (item) => (
    <TouchableOpacity style={styles.deleteAction} onPress={() => handleDelete(item)} activeOpacity={0.8}>
      <Ionicons name="trash" size={22} color="#fff" />
      <Text style={styles.deleteActionText}>{t.delete}</Text>
    </TouchableOpacity>
  );

  const renderItem = ({ item }) => {
    const isSelected = selectedIds.includes(item.id);

    const cardContent = (
      <TouchableOpacity
        style={[styles.card, isSelected && styles.cardSelected]}
        onPress={() => {
          if (selectMode) {
            toggleSelected(item.id);
          } else {
            parentNavigation?.navigate("Chat", {
              reservationId: item.id,
              driverName: item.driverName || t.driver,
              guardName: guardName || t.guard,
              role: "guard",
            });
          }
        }}
        onLongPress={() => {
          if (!selectMode) { setSelectMode(true); setSelectedIds([item.id]); }
        }}
        activeOpacity={0.8}
      >
        {selectMode && (
          <View style={[styles.checkbox, isSelected && styles.checkboxChecked]}>
            {isSelected && <Ionicons name="checkmark" size={14} color={T.isDark ? "#0E1320" : "#0D1117"} />}
          </View>
        )}
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(item.driverName || "C")[0].toUpperCase()}</Text>
        </View>
        <View style={styles.cardInfo}>
          <Text style={styles.cardName}>{item.driverName || t.driver}</Text>
          <Text style={styles.cardSub}>#{item.id.slice(-6).toUpperCase()} · {item.lotName}</Text>
          <Text style={styles.cardTime}>{item.estimatedArrival || item.time || ""}</Text>
        </View>
        {!selectMode && (
          <View style={[styles.statusDot, {
            backgroundColor: item.status === "confirmed" ? SUCCESS : PENDING
          }]} />
        )}
      </TouchableOpacity>
    );

    if (selectMode) return cardContent;

    return (
      <Swipeable
        ref={(ref) => { swipeRefs.current[item.id] = ref; }}
        renderRightActions={() => renderRightActions(item)}
        overshootRight={false}
        friction={2}
      >
        {cardContent}
      </Swipeable>
    );
  };

  return (
    <View style={styles.container}>

      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t.messages}</Text>
        {visibleReservations.length > 0 && (
          <TouchableOpacity style={styles.selectModeBtn} onPress={toggleSelectMode}>
            <Text style={styles.selectModeBtnText}>{selectMode ? t.cancelSelect : t.select}</Text>
          </TouchableOpacity>
        )}
      </View>

      {selectMode && (
        <View style={styles.selectBar}>
          <TouchableOpacity onPress={toggleSelectAll} style={styles.selectAllBtn}>
            <Text style={styles.selectAllText}>
              {selectedIds.length === visibleReservations.length ? t.deselectAll : t.selectAll}
            </Text>
          </TouchableOpacity>
          <Text style={styles.selectCount}>{t.selectedCount(selectedIds.length)}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={T.brandAccent} />
        </View>
      ) : visibleReservations.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="chatbubbles-outline" size={48} color={T.brandAccent} style={{ marginBottom: 12 }} />
          <Text style={styles.emptyTitle}>{t.noChatsTitle}</Text>
          <Text style={styles.emptySub}>{t.noChatsSub}</Text>
        </View>
      ) : (
        <FlatList
          data={visibleReservations}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
        />
      )}

      {selectMode && selectedIds.length > 0 && (
        <TouchableOpacity style={styles.bulkDeleteBar} onPress={handleBulkDelete} activeOpacity={0.85}>
          <Ionicons name="trash" size={18} color="#fff" />
          <Text style={styles.bulkDeleteText}>{t.deleteSelected(selectedIds.length)}</Text>
        </TouchableOpacity>
      )}

    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, justifyContent: "center", alignItems: "center" },

  header:      { flexDirection: "row", alignItems: "center", gap: 14, padding: 20, paddingTop: 52, backgroundColor: T.bg },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900", flex: 1 },

  selectModeBtn:     { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12 },
  selectModeBtnText: { color: T.brandAccent, fontWeight: "700", fontSize: 13 },

  selectBar:     { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20, paddingBottom: 10 },
  selectAllBtn:  { paddingVertical: 4 },
  selectAllText: { color: T.brandAccent, fontWeight: "700", fontSize: 13 },
  selectCount:   { color: T.textMuted, fontSize: 13 },

  list: { padding: 16, paddingBottom: 110 },

  card:         { flexDirection: "row", alignItems: "center", backgroundColor: T.surface, borderRadius: 18, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: T.border, gap: 14, ...SHADOW },
  cardSelected: { borderColor: T.brandAccent, backgroundColor: T.isDark ? "#C0F01F12" : "rgba(122,244,57,0.10)" },

  checkbox:        { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: T.borderMid, justifyContent: "center", alignItems: "center" },
  checkboxChecked: { backgroundColor: T.brandAccent, borderColor: T.brandAccent },

  avatar:     { width: 48, height: 48, borderRadius: 24, backgroundColor: T.isDark ? "#C0F01F22" : "rgba(122,244,57,0.15)", borderWidth: 1, borderColor: T.brandAccent, justifyContent: "center", alignItems: "center" },
  avatarText: { color: T.brandAccent, fontSize: 20, fontWeight: "900" },
  cardInfo:   { flex: 1 },
  cardName:   { color: T.text, fontSize: 15, fontWeight: "900" },
  cardSub:    { color: T.textMuted, fontSize: 12, marginTop: 2 },
  cardTime:   { color: T.textMuted, fontSize: 11, marginTop: 2 },
  statusDot:  { width: 10, height: 10, borderRadius: 5 },

  emptyIcon:  { fontSize: 48, marginBottom: 12 },
  emptyTitle: { color: T.text, fontSize: 18, fontWeight: "800", marginBottom: 6 },
  emptySub:   { color: T.textMuted, fontSize: 13, textAlign: "center", paddingHorizontal: 40 },

  deleteAction:     { backgroundColor: DELETE_RED, justifyContent: "center", alignItems: "center", width: 90, borderRadius: 18, marginBottom: 12, gap: 4 },
  deleteActionText: { color: "#fff", fontWeight: "800", fontSize: 12 },

  bulkDeleteBar:  { position: "absolute", bottom: 100, left: 20, right: 20, backgroundColor: DELETE_RED, borderRadius: 16, flexDirection: "row", justifyContent: "center", alignItems: "center", paddingVertical: 14, gap: 8, ...SHADOW },
  bulkDeleteText: { color: "#fff", fontWeight: "800", fontSize: 14 },
});
