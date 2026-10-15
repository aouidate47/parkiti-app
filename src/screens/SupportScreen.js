// SupportScreen.js — Support screen from DrawerMenuScreen — dark/light aware

import React, { useState, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, TextInput, Alert, Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SHADOW, useTheme } from "../config/theme";
import { auth } from "../config/firebase";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";

const TOPICS = [
  { id: "reservation", label: "Problème de réservation", icon: "pricetag-outline" },
  { id: "payment",     label: "Question paiement",        icon: "card-outline" },
  { id: "guard",       label: "Problème avec un gardien", icon: "shield-outline" },
  { id: "account",     label: "Mon compte",               icon: "person-outline" },
  { id: "bug",         label: "Bug / erreur technique",   icon: "bug-outline" },
  { id: "other",       label: "Autre",                    icon: "chatbubble-ellipses-outline" },
];

export default function SupportScreen({ navigation }) {
  const [selectedTopic, setSelectedTopic] = useState(null);
  const [message,       setMessage]       = useState("");
  const [sending,       setSending]       = useState(false);
  const [sent,          setSent]          = useState(false);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const handleSend = async () => {
    if (!selectedTopic || !message.trim()) {
      Alert.alert("Champs requis", "Choisissez un sujet et rédigez votre message.");
      return;
    }
    setSending(true);
    try {
      await addDoc(collection(db, "supportTickets"), {
        uid:       auth.currentUser?.uid ?? "anonymous",
        email:     auth.currentUser?.email ?? "",
        topic:     selectedTopic,
        message:   message.trim(),
        status:    "open",
        createdAt: serverTimestamp(),
      });
      setSent(true);
      setMessage("");
      setSelectedTopic(null);
    } catch (e) {
      Alert.alert("Erreur", "Impossible d'envoyer. Réessayez.");
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={20} color={theme.brandAccent} />
          <Text style={styles.backBtnText}>Retour</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Support</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Quick contact */}
        <View style={styles.quickRow}>
          <TouchableOpacity
            style={styles.quickBtn}
            onPress={() => Linking.openURL("https://wa.me/212645297934")}
          >
            <Ionicons name="logo-whatsapp" size={26} color={theme.brandAccent} style={styles.quickIcon} />
            <Text style={styles.quickLabel}>WhatsApp</Text>
            <Text style={styles.quickSub}>Réponse rapide</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.quickBtn}
            onPress={() => Linking.openURL("mailto:support@parkiti.app")}
          >
            <Ionicons name="mail-outline" size={26} color={theme.brandAccent} style={styles.quickIcon} />
            <Text style={styles.quickLabel}>Email</Text>
            <Text style={styles.quickSub}>Sous 24h</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.divider} />

        {/* Ticket form */}
        {sent ? (
          <View style={styles.sentBox}>
            <Ionicons name="checkmark-circle" size={48} color="#16a34a" style={styles.sentIcon} />
            <Text style={styles.sentTitle}>Message envoyé !</Text>
            <Text style={styles.sentSub}>Notre équipe vous répondra sous 24h.</Text>
            <TouchableOpacity style={styles.newTicketBtn} onPress={() => setSent(false)}>
              <Text style={styles.newTicketText}>Nouveau message</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Envoyer un message</Text>

            {/* Topic picker */}
            <Text style={styles.fieldLabel}>Sujet</Text>
            <View style={styles.topicsGrid}>
              {TOPICS.map((t) => (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.topicChip, selectedTopic === t.id && styles.topicChipActive]}
                  onPress={() => setSelectedTopic(t.id)}
                  activeOpacity={0.75}
                >
                  <Ionicons
                    name={t.icon}
                    size={15}
                    color={selectedTopic === t.id ? theme.brandAccent : theme.textMuted}
                  />
                  <Text style={[styles.topicChipLabel, selectedTopic === t.id && styles.topicChipLabelActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Message input */}
            <Text style={styles.fieldLabel}>Message</Text>
            <TextInput
              style={styles.textarea}
              placeholder="Décrivez votre problème en détail..."
              placeholderTextColor={theme.textSub}
              multiline
              numberOfLines={5}
              value={message}
              onChangeText={setMessage}
              textAlignVertical="top"
            />

            <TouchableOpacity
              style={[styles.sendBtn, (sending || !selectedTopic || !message.trim()) && { opacity: 0.45 }]}
              onPress={handleSend}
              disabled={sending || !selectedTopic || !message.trim()}
              activeOpacity={0.85}
            >
              <Text style={styles.sendBtnText}>
                {sending ? "Envoi en cours..." : "Envoyer le message"}
              </Text>
            </TouchableOpacity>
          </>
        )}

        {/* Response time note */}
        <View style={styles.noteBox}>
          <Ionicons name="time-outline" size={14} color={theme.textMuted} />
          <Text style={styles.noteText}>Horaires support : 8h – 20h · Lun–Sam</Text>
        </View>

      </ScrollView>
      <Text style={styles.version}>© 2026 Parkiti · v1.0.0 | Maroc</Text>

    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  scroll:    { padding: 20, paddingBottom: 48 },

  header:      { flexDirection: "row", alignItems: "center", gap: 4, padding: 20, paddingTop: 52, backgroundColor: T.bg },
  backBtn:     { flexDirection: "row", alignItems: "center", backgroundColor: "transparent", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6, marginRight: 6 },
  backBtnText: { color: T.brandAccent, fontWeight: "700" },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900" },

  // Quick contact
  quickRow: { flexDirection: "row", gap: 12, marginBottom: 20 },
  quickBtn: {
    flex: 1, backgroundColor: T.surface, borderRadius: 16,
    padding: 18, alignItems: "center", ...SHADOW,
  },
  quickIcon:  { marginBottom: 6 },
  quickLabel: { color: T.text, fontWeight: "800", fontSize: 14 },
  quickSub:   { color: T.textMuted, fontSize: 11, marginTop: 2 },

  divider: { height: 1, backgroundColor: T.surface, marginBottom: 24 },

  sectionTitle: { color: T.text, fontSize: 16, fontWeight: "800", marginBottom: 14 },
  fieldLabel:   { color: T.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 8, letterSpacing: 0.5 },

  // Topics grid
  topicsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 20 },
  topicChip: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: T.surface, borderRadius: 10,
    paddingVertical: 9, paddingHorizontal: 12,
    borderWidth: 1.5, borderColor: "transparent",
  },
  topicChipActive:      { borderColor: T.brandAccent, backgroundColor: T.badgeAI },
  topicChipLabel:       { color: T.textMuted, fontSize: 12, fontWeight: "600" },
  topicChipLabelActive: { color: T.brandAccent },

  // Textarea
  textarea: {
    backgroundColor: T.surface, borderRadius: 14,
    padding: 14, color: T.text, fontSize: 13,
    minHeight: 120, marginBottom: 20,
    borderWidth: 1, borderColor: T.borderMid,
    lineHeight: 20,
  },

  sendBtn: {
    backgroundColor: T.brandAccent, borderRadius: 14,
    paddingVertical: 16, alignItems: "center", marginBottom: 20,
  },
  sendBtnText: { color: "#0d1117", fontWeight: "900", fontSize: 15 },

  // Sent state
  sentBox: {
    backgroundColor: T.surface, borderRadius: 18,
    padding: 32, alignItems: "center", marginBottom: 20,
  },
  sentIcon:  { marginBottom: 12 },
  sentTitle: { color: T.text, fontSize: 18, fontWeight: "900", marginBottom: 6 },
  sentSub:   { color: T.textMuted, fontSize: 13, textAlign: "center" },
  newTicketBtn: {
    marginTop: 20, borderWidth: 1.5, borderColor: T.brandAccent,
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28,
  },
  newTicketText: { color: T.brandAccent, fontWeight: "800" },

  // Note
  noteBox: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    backgroundColor: T.surface, borderRadius: 12,
    padding: 14,
  },
  noteText: { color: T.textMuted, fontSize: 12 },

  // version
  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingBottom: 48 },
});