// NotificationScreen.js — Real-time notifications from Firestore — dark/light aware

import React, { useEffect, useState, useMemo } from "react";
import {
  View, 
  Text, 
  StyleSheet, 
  ScrollView,
  TouchableOpacity, 
  ActivityIndicator,
} from "react-native";

import {
  collection, query, where, orderBy,
  onSnapshot, doc, updateDoc, writeBatch,
} from "firebase/firestore";
import { SHADOW, useTheme } from "../config/theme";
import { Ionicons } from "@expo/vector-icons";
import { auth, db } from "../config/firebase";
import { useLang, useT } from "../config/i18n";

// ─── ICON MAP ────────────────────────────────────────────────────────────────

const ICONS = {
  reservation : "pricetag-outline",
  arrival     : "car-outline",
  departure   : "flag-outline",
  payment     : "card-outline",
  alert       : "alert-circle-outline",
  system      : "megaphone-outline",
  guard       : "shield-checkmark-outline",
  default     : "notifications-outline",
};

const TYPE_COLORS = {
  reservation : "#C0F01F",
  arrival     : "#3b82f6",
  departure   : "#8b5cf6",
  payment     : "#10b981",
  alert       : "#f59e0b",
  system      : "#6b7280",
  guard       : "#f97316",
  default     : "#9ca3af",
};

// ─── HELPERS ─────────────────────────────────────────────────────────────────

// Older saved notifications may include emoji in their text. The icon badge
// represents the notification type, so keep the displayed wording emoji-free.
function notificationText(value) {
  return String(value ?? "")
    .replace(/(?:\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}[\uFE0E\uFE0F]?\p{Emoji_Modifier}?)*|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/gu, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

function timeAgo(timestamp, t) {
  if (!timestamp) return "";
  const now  = Date.now();
  const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
  const diff = Math.floor((now - date.getTime()) / 1000);

  if (diff < 60)   return t.justNow;
  if (diff < 3600) return t.minutesAgo(Math.floor(diff / 60));
  if (diff < 86400) return t.hoursAgo(Math.floor(diff / 3600));
  return t.daysAgo(Math.floor(diff / 86400));
}

// ─── NOTIFICATION ITEM ───────────────────────────────────────────────────────

function NotifItem({ notif, onRead, styles, t }) {
  const color = TYPE_COLORS[notif.type] ?? TYPE_COLORS.default;
  const icon  = ICONS[notif.type]      ?? ICONS.default;

  return (
    <TouchableOpacity
      style={[styles.notifCard, !notif.read && styles.notifCardUnread]}
      onPress={() => !notif.read && onRead(notif.id)}
      activeOpacity={0.8}
    >
      {/* Left accent bar */}
      {!notif.read && <View style={[styles.unreadBar, { backgroundColor: color }]} />}

      <View style={[styles.iconBox, { backgroundColor: color + "22" }]}>
        <Ionicons name={icon} size={22} color={color} />
      </View>

      <View style={styles.notifBody}>
        <View style={styles.notifTop}>
          <Text style={styles.notifTitle} numberOfLines={1}>{notificationText(notif.title)}</Text>
          <Text style={styles.notifTime}>{timeAgo(notif.createdAt, t)}</Text>
        </View>
        <Text style={styles.notifMessage} numberOfLines={2}>{notificationText(notif.message)}</Text>
      </View>

      {!notif.read && <View style={[styles.dot, { backgroundColor: color }]} />}
    </TouchableOpacity>
  );
}

// ─── SCREEN ──────────────────────────────────────────────────────────────────

export default function NotificationScreen({ navigation }) {
  const [notifs,  setNotifs]  = useState([]);
  const [loading, setLoading] = useState(true);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const lang = useLang("fr");
  const t = useT(lang);

  const uid = auth.currentUser?.uid;

  // ── Real-time listener
  useEffect(() => {
    if (!uid) return;

    const q = query(
      collection(db, "notifications"),
      where("uid", "==", uid),
      orderBy("createdAt", "desc")
    );

    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      setNotifs(data);
      setLoading(false);
    });

    return unsub;
  }, [uid]);

  // ── Mark single as read
  const markRead = async (id) => {
    try {
      await updateDoc(doc(db, "notifications", id), { read: true });
    } catch (e) {
      console.warn("markRead error:", e);
    }
  };

  // ── Mark all as read
  const markAllRead = async () => {
    const unread = notifs.filter((n) => !n.read);
    if (!unread.length) return;
    try {
      const batch = writeBatch(db);
      unread.forEach((n) => {
        batch.update(doc(db, "notifications", n.id), { read: true });
      });
      await batch.commit();
    } catch (e) {
      console.warn("markAllRead error:", e);
    }
  };

  const unreadCount = notifs.filter((n) => !n.read).length;

  // ── Group by date label
  const grouped = notifs.reduce((acc, n) => {
    if (!n.createdAt) return acc;
    const date = n.createdAt.toDate ? n.createdAt.toDate() : new Date(n.createdAt);
    const now  = new Date();
    const diff = Math.floor((now - date) / 86400000);
    const labelKey =
      diff === 0 ? "today" :
      diff === 1 ? "yesterday" :
      diff <= 7  ? "thisWeek" : "older";

    if (!acc[labelKey]) acc[labelKey] = [];
    acc[labelKey].push(n);
    return acc;
  }, {});

  const GROUP_ORDER = ["today", "yesterday", "thisWeek", "older"];

  return (
    <View style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={20} color={theme.brandAccent} />
          <Text style={styles.backBtnText}>{t.back}</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>{t.notificationsTitle}</Text>
          {unreadCount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadCount}</Text>
            </View>
          )}
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity onPress={markAllRead}>
            <Text style={styles.markAllText}>{t.markAllRead}</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.brandAccent} size="large" />
        </View>
      ) : notifs.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="notifications-outline" size={64} color={theme.brandAccent} style={{ marginBottom: 16 }} />
          <Text style={styles.emptyTitle}>{t.notificationsEmptyTitle}</Text>
          <Text style={styles.emptySub}>{t.notificationsEmptySub}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {GROUP_ORDER.map((label) => {
            const group = grouped[label];
            if (!group?.length) return null;
            return (
              <View key={label}>
                <Text style={styles.groupLabel}>{t[label]}</Text>
                {group.map((n) => (
                  <NotifItem key={n.id} notif={n} onRead={markRead} styles={styles} t={t} />
                ))}
              </View>
            );
          })}
        </ScrollView>
      )}

      <Text style={styles.version}>© 2026 Parkit · v1.0.0 | Maroc</Text>
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────────────────────

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  scroll:    { padding: 20, paddingBottom: 32 },

  // Header
  header: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between",
    padding: 20, paddingTop: 52,
    backgroundColor: T.bg,
  },
  backBtn:      { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  backBtnText:  { color: T.brandAccent, fontWeight: "700", fontSize: 15 },
  headerCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle:  { color: T.text, fontSize: 20, fontWeight: "900" },
  badge: {
    backgroundColor: T.brandAccent, borderRadius: 10,
    paddingHorizontal: 7, paddingVertical: 2,
  },
  badgeText:   { color: "#0d1117", fontSize: 11, fontWeight: "900" },
  markAllText: { color: T.brandAccent, fontSize: 12, fontWeight: "700" },

  // Group label
  groupLabel: {
    color: T.textMuted, fontSize: 11, fontWeight: "800",
    letterSpacing: 0.8, marginBottom: 10, marginTop: 8,
    textTransform: "uppercase",
  },

  // Notif card
  notifCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: T.surface, borderRadius: 16,
    padding: 14, marginBottom: 10,
    ...SHADOW,
  },
  notifCardUnread: {
    backgroundColor: T.surface,
    borderWidth: 1, borderColor: T.border,
  },
  unreadBar: {
    position: "absolute", left: 0, top: 10, bottom: 10,
    width: 3, borderRadius: 2,
  },
  iconBox: {
    width: 44, height: 44, borderRadius: 12,
    alignItems: "center", justifyContent: "center",
  },

  notifBody: { flex: 1 },
  notifTop:  { flexDirection: "row", justifyContent: "space-between", marginBottom: 3 },
  notifTitle:   { color: T.text, fontSize: 13, fontWeight: "700", flex: 1, marginRight: 8 },
  notifTime:    { color: T.textMuted, fontSize: 11 },
  notifMessage: { color: T.textMuted, fontSize: 12, lineHeight: 17 },

  dot: { width: 8, height: 8, borderRadius: 4, alignSelf: "flex-start", marginTop: 4 },

  // Empty / loading
  center:     { flex: 1, alignItems: "center", justifyContent: "center", padding: 40 },
  emptyTitle: { color: T.text, fontSize: 17, fontWeight: "800", marginBottom: 8 },
  emptySub:   { color: T.textMuted, fontSize: 13, textAlign: "center", lineHeight: 20 },

  // Version
  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingBottom: 16 },
});
