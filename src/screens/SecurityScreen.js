// SecurityScreen.js — Sécurité from DrawerMenuScreen / SettingsScreen — dark/light aware

import React, { useState, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, TextInput, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  EmailAuthProvider, reauthenticateWithCredential,
  updatePassword, sendEmailVerification,
} from "firebase/auth";
import { auth } from "../config/firebase";
import { SHADOW, useTheme } from "../config/theme";

export default function SecurityScreen({ navigation }) {
  const [currentPwd,  setCurrentPwd]  = useState("");
  const [newPwd,      setNewPwd]      = useState("");
  const [confirmPwd,  setConfirmPwd]  = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew,     setShowNew]     = useState(false);
  const [loading,     setLoading]     = useState(false);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const email = auth.currentUser?.email ?? "";

  const handleChangePassword = async () => {
    if (!currentPwd || !newPwd || !confirmPwd) {
      Alert.alert("Champs requis", "Remplissez tous les champs.");
      return;
    }
    if (newPwd.length < 6) {
      Alert.alert("Mot de passe trop court", "Minimum 6 caractères.");
      return;
    }
    if (newPwd !== confirmPwd) {
      Alert.alert("Erreur", "Les mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    try {
      const credential = EmailAuthProvider.credential(email, currentPwd);
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPwd);
      Alert.alert("Succès", "Votre mot de passe a été mis à jour.");
      setCurrentPwd(""); setNewPwd(""); setConfirmPwd("");
    } catch (e) {
      if (e.code === "auth/wrong-password") {
        Alert.alert("Erreur", "Mot de passe actuel incorrect.");
      } else {
        Alert.alert("Erreur", "Impossible de changer le mot de passe.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEmail = async () => {
    try {
      await sendEmailVerification(auth.currentUser);
      Alert.alert("Email envoyé", `Un lien de vérification a été envoyé à ${email}.`);
    } catch {
      Alert.alert("Erreur", "Impossible d'envoyer l'email.");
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
        <Text style={styles.headerTitle}>Sécurité</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Account info */}
        <View style={styles.accountCard}>
          <Text style={styles.accountLabel}>Compte connecté</Text>
          <Text style={styles.accountEmail}>{email}</Text>
          <Text style={styles.accountId}>ID : {auth.currentUser?.uid ?? "—"}</Text>
          {auth.currentUser?.emailVerified ? (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
              <Text style={styles.verifiedText}>Email vérifié</Text>
            </View>
          ) : (
            <TouchableOpacity style={styles.verifyBtn} onPress={handleVerifyEmail}>
              <Text style={styles.verifyBtnText}>Vérifier mon email</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Change password */}
        <Text style={styles.sectionLabel}>CHANGER LE MOT DE PASSE</Text>

        <View style={styles.card}>
          {/* Current */}
          <Text style={styles.fieldLabel}>Mot de passe actuel</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="••••••••"
              placeholderTextColor={theme.textSub}
              secureTextEntry={!showCurrent}
              value={currentPwd}
              onChangeText={setCurrentPwd}
            />
            <TouchableOpacity onPress={() => setShowCurrent(v => !v)} style={styles.eyeBtn}>
              <Ionicons name={showCurrent ? "eye-off-outline" : "eye-outline"} size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.fieldDivider} />

          {/* New */}
          <Text style={styles.fieldLabel}>Nouveau mot de passe</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder="Min. 6 caractères"
              placeholderTextColor={theme.textSub}
              secureTextEntry={!showNew}
              value={newPwd}
              onChangeText={setNewPwd}
            />
            <TouchableOpacity onPress={() => setShowNew(v => !v)} style={styles.eyeBtn}>
              <Ionicons name={showNew ? "eye-off-outline" : "eye-outline"} size={18} color={theme.textMuted} />
            </TouchableOpacity>
          </View>

          <View style={styles.fieldDivider} />

          {/* Confirm */}
          <Text style={styles.fieldLabel}>Confirmer le mot de passe</Text>
          <TextInput
            style={[styles.input, { marginHorizontal: 0 }]}
            placeholder="Répétez le nouveau mot de passe"
            placeholderTextColor={theme.textSub}
            secureTextEntry
            value={confirmPwd}
            onChangeText={setConfirmPwd}
          />
        </View>

        {/* Strength hint */}
        {newPwd.length > 0 && (
          <View style={styles.strengthRow}>
            {["6+", "Maj", "Chiffre", "Symbole"].map((hint, i) => {
              const checks = [newPwd.length >= 6, /[A-Z]/.test(newPwd), /\d/.test(newPwd), /[^a-zA-Z0-9]/.test(newPwd)];
              return (
                <View key={i} style={[styles.strengthChip, checks[i] && styles.strengthChipOk]}>
                  <Text style={[styles.strengthChipText, checks[i] && styles.strengthChipTextOk]}>{hint}</Text>
                </View>
              );
            })}
          </View>
        )}

        <TouchableOpacity
          style={[styles.saveBtn, loading && { opacity: 0.6 }]}
          onPress={handleChangePassword}
          disabled={loading}
          activeOpacity={0.85}
        >
          <Text style={styles.saveBtnText}>
            {loading ? "Mise à jour..." : "Mettre à jour le mot de passe"}
          </Text>
        </TouchableOpacity>

        {/* Security tips */}
        <View style={styles.tipsCard}>
          <View style={styles.tipsTitleRow}>
            <Ionicons name="shield-checkmark-outline" size={18} color={theme.brandAccent} />
            <Text style={styles.tipsTitle}>Conseils de sécurité</Text>
          </View>
          {[
            "Utilisez un mot de passe unique pour Parkit.",
            "Ne partagez jamais vos identifiants.",
            "Activez la vérification email.",
            "Déconnectez-vous sur les appareils partagés.",
          ].map((tip, i) => (
            <View key={i} style={styles.tipRow}>
              <Ionicons name="ellipse" size={5} color={theme.textMuted} style={styles.tipDot} />
              <Text style={styles.tipItem}>{tip}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.version}>© 2026 Parkiti · v1.0.0 | Maroc</Text>

      </ScrollView>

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

  // Account card
  accountCard: {
    backgroundColor: T.surface, borderRadius: 16,
    padding: 18, marginBottom: 24, alignItems: "flex-start", ...SHADOW,
  },
  accountLabel: { color: T.textMuted, fontSize: 11, fontWeight: "700", marginBottom: 4 },
  accountEmail: { color: T.text, fontSize: 15, fontWeight: "800", marginBottom: 10 },
  verifiedBadge:{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#16a34a22", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  verifiedText: { color: "#16a34a", fontSize: 12, fontWeight: "700" },
  verifyBtn:    { borderWidth: 1.5, borderColor: T.brandAccent, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 6 },
  verifyBtnText:{ color: T.brandAccent, fontSize: 12, fontWeight: "800" },

  sectionLabel: {
    color: T.textSub, fontSize: 11, fontWeight: "800",
    letterSpacing: 1.2, marginBottom: 10, marginLeft: 4,
  },

  card: {
    backgroundColor: T.surface, borderRadius: 16,
    padding: 16, marginBottom: 12, ...SHADOW,
  },
  fieldLabel:   { color: T.textMuted, fontSize: 11, fontWeight: "700", marginBottom: 6, letterSpacing: 0.4 },
  fieldDivider: { height: 1, backgroundColor: T.border, marginVertical: 14 },
  inputRow:     { flexDirection: "row", alignItems: "center" },
  input: {
    flex: 1, color: T.text, fontSize: 14,
    paddingVertical: 8, fontWeight: "600",
  },
  eyeBtn:  { padding: 6 },

  // Strength
  strengthRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  strengthChip: {
    borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4,
    backgroundColor: T.surface, borderWidth: 1, borderColor: T.borderMid,
  },
  strengthChipOk:      { borderColor: T.brandAccent, backgroundColor: T.badgeAI },
  strengthChipText:    { color: T.textSub, fontSize: 11, fontWeight: "700" },
  strengthChipTextOk:  { color: T.brandAccent },

  accountId: { color: T.textSub, fontSize: 11, fontWeight: "600", marginBottom: 10, letterSpacing: 0.5 },

  saveBtn: {
    backgroundColor: T.brandAccent, borderRadius: 14,
    paddingVertical: 16, alignItems: "center", marginBottom: 24,
  },
  saveBtnText: { color: "#0d1117", fontWeight: "900", fontSize: 15 },

  // Tips
  tipsCard: {
    backgroundColor: T.surface, borderRadius: 16, padding: 18,
    borderLeftWidth: 3, borderLeftColor: T.brandAccent,
  },
  tipsTitleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  tipsTitle: { color: T.text, fontWeight: "800", fontSize: 14 },
  tipRow:    { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 4 },
  tipDot:    { marginTop: 8 },
  tipItem:   { color: T.textMuted, fontSize: 12, lineHeight: 20, flex: 1 },

  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingTop: 16, paddingBottom: 8 },
});