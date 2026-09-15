// SettingsScreen.js — Paramètres from DrawerMenuScreen — dark/light aware

import React, { useState, useEffect, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Switch, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { SHADOW, useTheme } from "../config/theme";
import { useT } from "../config/i18n";

export default function SettingsScreen({ navigation }) {
  const [notifPush,   setNotifPush]   = useState(true);
  const [notifEmail,  setNotifEmail]  = useState(false);
  const [lang,        setLang]        = useState("fr");  // "fr" | "ar" | "darija" | "en"
  const [saving,      setSaving]      = useState(false);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const t = useT();

  const uid = auth.currentUser?.uid;

  useEffect(() => {
    if (!uid) return;
    getDoc(doc(db, "users", uid)).then((snap) => {
      if (!snap.exists()) return;
      const d = snap.data();
      if (d.notifPush  !== undefined) setNotifPush(d.notifPush);
      if (d.notifEmail !== undefined) setNotifEmail(d.notifEmail);
      if (d.lang)                     setLang(d.lang);
    });
  }, [uid]);

  const save = async () => {
    if (!uid) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, "users", uid), { notifPush, notifEmail, lang });
      Alert.alert(t.saved, t.preferencesUpdated);
    } catch {
      Alert.alert(t.error, t.errorSavePreferences);
    } finally {
      setSaving(false);
    }
  };

  const LANGS = [
    { id: "fr",     label: "Français" },
    { id: "ar",     label: "العربية"  },
    { id: "darija", label: "Darija"   },
    { id: "en",     label: "English"  },
  ];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={20} color={theme.brandAccent} />
          <Text style={styles.backBtnText}>{t.back}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t.settings}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Notifications */}
        <Text style={styles.sectionLabel}>{t.notificationsTitle}</Text>
        <View style={styles.card}>
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>{t.pushNotifications}</Text>
              <Text style={styles.settingSub}>{t.pushNotificationsSub}</Text>
            </View>
            <Switch
              value={notifPush}
              onValueChange={setNotifPush}
              trackColor={{ false: theme.borderMid, true: theme.brandAccent }}
              thumbColor={notifPush ? "#0d1117" : theme.textMuted}
            />
          </View>
          <View style={styles.rowDivider} />
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>{t.emailNotifications}</Text>
              <Text style={styles.settingSub}>{t.emailNotificationsSub}</Text>
            </View>
            <Switch
              value={notifEmail}
              onValueChange={setNotifEmail}
              trackColor={{ false: theme.borderMid, true: theme.brandAccent }}
              thumbColor={notifEmail ? "#0d1117" : theme.textMuted}
            />
          </View>
        </View>

        {/* Language */}
        <Text style={styles.sectionLabel}>{t.language}</Text>
        <View style={styles.card}>
          {LANGS.map((l, i) => (
            <React.Fragment key={l.id}>
              <TouchableOpacity
                style={styles.settingRow}
                onPress={() => setLang(l.id)}
                activeOpacity={0.75}
              >
                <Text style={styles.settingTitle}>{l.label}</Text>
                <View style={[styles.radio, lang === l.id && styles.radioActive]}>
                  {lang === l.id && <View style={styles.radioDot} />}
                </View>
              </TouchableOpacity>
              {i < LANGS.length - 1 && <View style={styles.rowDivider} />}
            </React.Fragment>
          ))}
        </View>

        {/* Theme */}
        <Text style={styles.sectionLabel}>{t.theme}</Text>
        <View style={styles.card}>
          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>{t.themeMode}</Text>
              <Text style={styles.settingSub}>{t.themeModeDescription}</Text>
            </View>
            <Text style={[styles.settingSub, { textAlign: "right" }]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {theme.isDark ? t.dark : t.light}
            </Text>
          </View>
        </View>

        {/* Account */}
        <Text style={styles.sectionLabel}>{t.account}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() => navigation.navigate("Security")}
            activeOpacity={0.75}
          >
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>{t.security}</Text>
              <Text style={styles.settingSub}>{t.securitySub}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textSub} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.settingRow}
            onPress={() =>
              Alert.alert(
                t.deleteAccount,
                t.deleteAccountConfirm,
                [{ text: t.ok }]
              )
            }
            activeOpacity={0.75}
          >
            <Text style={[styles.settingTitle, { color: "#ef4444" }]}>{t.deleteAccount}</Text>
            <Ionicons name="chevron-forward" size={18} color={theme.textSub} />
          </TouchableOpacity>
        </View>

        {/* Save */}
        <TouchableOpacity
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          onPress={save}
          disabled={saving}
          activeOpacity={0.85}
        >
          <Text style={styles.saveBtnText}>
            {saving ? t.savingPreferences : t.savePreferences}
          </Text>
        </TouchableOpacity>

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

  sectionLabel: {
    color: T.textSub, fontSize: 11, fontWeight: "800",
    letterSpacing: 1.2, marginBottom: 8, marginTop: 20, marginLeft: 4,
  },

  card: {
    backgroundColor: T.surface, borderRadius: 16,
    overflow: "hidden", marginBottom: 4, ...SHADOW,
  },
  settingRow: {
    flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", padding: 16,
  },
  settingInfo:  { flex: 1, marginRight: 12 },
  settingTitle: { color: T.text, fontSize: 14, fontWeight: "700" },
  settingSub:   { color: T.textMuted, fontSize: 11, marginTop: 2 },
  rowDivider:   { height: 1, backgroundColor: T.border, marginHorizontal: 16 },

  // Radio
  radio: {
    width: 20, height: 20, borderRadius: 10,
    borderWidth: 2, borderColor: T.textSub,
    justifyContent: "center", alignItems: "center",
  },
  radioActive: { borderColor: T.brandAccent },
  radioDot:    { width: 10, height: 10, borderRadius: 5, backgroundColor: T.brandAccent },

  saveBtn: {
    backgroundColor: T.brandAccent, borderRadius: 14,
    paddingVertical: 16, alignItems: "center", marginTop: 28, marginBottom: 16,
  },
  saveBtnText: { color: "#0d1117", fontWeight: "900", fontSize: 15 },

  version: { color: T.textMuted, fontSize: 11, textAlign: "center" },
});