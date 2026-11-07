// ─────────────────────────────────────────────
//  CHAT SCREEN
//  Used by both driver and guard
//  route.params: { reservationId, driverName, guardName, role }
//  LIGHT/DARK THEME AWARE (useTheme)
// ─────────────────────────────────────────────

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View, Text, StyleSheet, FlatList, TextInput, Image,
  TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator,
} from "react-native";
import {
  collection, addDoc, onSnapshot, query,
  orderBy, serverTimestamp, doc, getDoc,
} from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { useTheme, SHADOW } from "../config/theme";
import { getAvatarSource } from "../config/avatars";
import { Ionicons } from "@expo/vector-icons";

// Semantic colors — fixed across light/dark
const SUCCESS = "#47D77A";

export default function ChatScreen({ navigation, route }) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);

  const { reservationId, driverName, guardName, role } = route.params || {};
  const [messages, setMessages] = useState([]);
  const [text,     setText]     = useState("");
  const [loading,  setLoading]  = useState(true);
  const flatRef = useRef(null);
  const uid     = auth.currentUser?.uid;
  const myName  = role === "guard" ? guardName : driverName;
  const otherName = role === "guard" ? driverName : guardName;

  // The OTHER person in this chat — resolved from the reservation doc so
  // the header avatar can be tapped to open their profile (ProfileInfoScreen).
  const otherRole = role === "guard" ? "driver" : "guard";
  const [otherUid,    setOtherUid]    = useState(null);
  const [otherAvatar, setOtherAvatar] = useState(null);

  useEffect(() => {
    if (!reservationId) return;
    (async () => {
      try {
        const resSnap = await getDoc(doc(db, "reservations", reservationId));
        if (!resSnap.exists()) return;
        const res = resSnap.data();
        const oid = role === "guard" ? res.driverId : res.guardId;
        if (!oid) return;
        setOtherUid(oid);

        const profSnap = await getDoc(doc(db, "publicProfiles", oid));
        if (profSnap.exists()) setOtherAvatar(profSnap.data().avatar || null);
      } catch (e) {
        console.error("ChatScreen: could not load other user's profile", e);
      }
    })();
  }, [reservationId, role]);

  const openOtherProfile = () => {
    if (!otherUid) return;
    navigation.navigate("ProfileInfo", { uid: otherUid, role: otherRole, reservationId });
  };

  // detects and masks phone numbers, emails, and social handles/links
  const filterPrivateInfo = (input) => {
    let filtered = input;

    // Emails
    filtered = filtered.replace(
      /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
      "*********"
    );

    // Phone numbers
    filtered = filtered.replace(
      /(\+?\d[\d\s.-]{7,}\d)/g,
      "*********"
    );

    // Social media links / mentions
    filtered = filtered.replace(
      /(https?:\/\/\S+|www\.\S+|@[a-zA-Z0-9._]{3,})/gi,
      "*********"
    );

    filtered = filtered.replace(
      /\b(instagram|insta|facebook|fb|whatsapp|whats?app|tiktok|snapchat|snap|telegram|twitter)\b\s*[:\-]?\s*\S*/gi,
      "*********"
    );

    return filtered;
  };

  useEffect(() => {
    if (!reservationId) return;
    const q = query(
      collection(db, "chats", reservationId, "messages"),
      orderBy("createdAt", "asc")
    );
    const unsub = onSnapshot(q, (snap) => {
      setMessages(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      setLoading(false);
      setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
    });
    return () => unsub();
  }, [reservationId]);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed || !reservationId) return;

    const safeText = filterPrivateInfo(trimmed);

    setText("");
    await addDoc(collection(db, "chats", reservationId, "messages"), {
      text: safeText,
      senderId: uid,
      senderName: myName || "Utilisateur",
      role,
      createdAt: serverTimestamp(),
    });
  };

  const renderItem = ({ item }) => {
    const isMe = item.senderId === uid;
    return (
      <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
        {!isMe && <Text style={styles.senderName}>{item.senderName}</Text>}
        <Text style={[styles.bubbleText, isMe && styles.bubbleTextMe]}>{item.text}</Text>
        <Text style={[styles.bubbleTime, isMe && styles.bubbleTimeMe]}>
          {item.createdAt?.toDate?.()?.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) || ""}
        </Text>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>‹</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.headerInfoRow}
          onPress={openOtherProfile}
          activeOpacity={otherUid ? 0.7 : 1}
          disabled={!otherUid}
        >
          <View style={styles.headerAvatar}>
            {otherAvatar
              ? <Image source={getAvatarSource(otherAvatar)} style={styles.headerAvatarImage} />
              : <Text style={styles.headerAvatarText}>{(otherName || "?")[0]?.toUpperCase()}</Text>
            }
          </View>
          <View style={styles.headerInfo}>
            <Text style={styles.headerName}>{otherName || "Chat"}</Text>
            <Text style={styles.headerSub}>Réservation #{reservationId?.slice(-6).toUpperCase()}</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.onlineDot} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={T.brandAccent} />
        </View>
      ) : (
        <FlatList
          ref={flatRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.messagesList}
          ListEmptyComponent={
            <View style={styles.emptyChat}>
              <Ionicons name="chatbubbles-outline" size={48} color={T.brandAccent} style={{ marginBottom: 12 }} />
              <Text style={styles.emptyChatText}>Envoyez un message pour commencer</Text>
            </View>
          }
          onContentSizeChange={() => flatRef.current?.scrollToEnd({ animated: true })}
        />
      )}

      {/* Input */}
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Écrivez un message..."
          placeholderTextColor={T.textSub}
          value={text}
          onChangeText={setText}
          multiline
          onSubmitEditing={handleSend}
        />
        <TouchableOpacity
          style={[styles.sendBtn, !text.trim() && styles.sendBtnDisabled]}
          onPress={handleSend}
          disabled={!text.trim()}
        >
          <Text style={styles.sendBtnText}>➤</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, justifyContent: "center", alignItems: "center" },

  header:     {
    flexDirection: "row", alignItems: "center", paddingTop: 52, paddingBottom: 14, paddingHorizontal: 16,
    backgroundColor: T.isDark ? "rgba(9,11,17,0.95)" : "rgba(255,255,255,0.95)",
    borderBottomWidth: 1, borderBottomColor: T.border, gap: 12,
  },
  backBtn:    { paddingHorizontal: 8 },
  backBtnText:{ color: T.brandAccent, fontSize: 28, fontWeight: "900", lineHeight: 32 },

  headerInfoRow: { flexDirection: "row", alignItems: "center", flex: 1, gap: 10 },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: T.brandAccent, justifyContent: "center", alignItems: "center", overflow: "hidden" },
  headerAvatarImage: { width: 36, height: 36, borderRadius: 18 },
  headerAvatarText: { color: T.markerText, fontWeight: "900", fontSize: 14 },

  headerInfo: { flex: 1 },
  headerName: { color: T.text, fontSize: 15, fontWeight: "900" },
  headerSub:  { color: T.textMuted, fontSize: 11, marginTop: 2 },
  onlineDot:  { width: 10, height: 10, borderRadius: 5, backgroundColor: SUCCESS },

  messagesList: { padding: 16, paddingBottom: 8 },

  bubble:      { maxWidth: "78%", borderRadius: 18, padding: 12, marginBottom: 10 },
  bubbleMe:    { alignSelf: "flex-end", backgroundColor: T.brandAccent, borderBottomRightRadius: 4 },
  bubbleThem:  { alignSelf: "flex-start", backgroundColor: T.surface, borderBottomLeftRadius: 4, borderWidth: T.isDark ? 0 : 1, borderColor: T.border },
  senderName:  { color: T.brandAccent, fontSize: 11, fontWeight: "800", marginBottom: 4 },
  bubbleText:  { color: T.text, fontSize: 14, lineHeight: 20 },
  bubbleTextMe:{ color: T.markerText },
  bubbleTime:  { color: T.textMuted, fontSize: 10, marginTop: 4, alignSelf: "flex-end" },
  bubbleTimeMe:{ color: T.isDark ? "#0d1117aa" : "rgba(13,17,23,0.55)" },

  emptyChat:     { alignItems: "center", marginTop: 80 },
  emptyChatIcon: { fontSize: 48, marginBottom: 12 },
  emptyChatText: { color: T.textMuted, fontSize: 13 },

  inputRow: {
    flexDirection: "row", alignItems: "flex-end", padding: 12, paddingBottom: Platform.OS === "ios" ? 28 : 12,
    borderTopWidth: 1, borderTopColor: T.border,
    backgroundColor: T.isDark ? "rgba(9,11,17,0.95)" : "rgba(255,255,255,0.95)",
    gap: 10,
  },
  input: { flex: 1, backgroundColor: T.surface, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, color: T.text, fontSize: 14, maxHeight: 100, borderWidth: T.isDark ? 0 : 1, borderColor: T.border },
  sendBtn:         { width: 44, height: 44, borderRadius: 22, backgroundColor: T.brandAccent, justifyContent: "center", alignItems: "center" },
  sendBtnDisabled: { backgroundColor: T.isDark ? "#2a2a2a" : T.borderMid },
  sendBtnText:     { color: T.markerText, fontSize: 18, fontWeight: "900" },
});
