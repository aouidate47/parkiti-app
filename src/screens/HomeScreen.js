// HomeScreen.js — Home screen from DrawerMenuScreen, guides to MapScreen

import React, { useState, useEffect } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator,
} from "react-native";
import { collection, query, where, orderBy, getDocs } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { COLORS, SHADOW } from "../config/theme";
import { MaterialCommunityIcons } from "@expo/vector-icons";

export default function HomeScreen({ navigation }) {
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const uid = auth.currentUser?.uid;
      // Fetch recent reservations for this driver
      const resQ = query(
        collection(db, "reservations"),
        where("driverId", "==", uid),
        orderBy("createdAt", "desc")
      );
      const snap = await getDocs(resQ);
      setRecentActivity(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    } catch (e) {
      console.error("HomeScreen fetch error:", e);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.accent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>‹ Retour</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Accueil</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* CTA — Find a spot */}
        <TouchableOpacity
          style={styles.ctaCard}
          onPress={() => navigation.navigate("DriverMap")}
          activeOpacity={0.85}
        >
          <MaterialCommunityIcons name="parking" size={28} color="#0D1117" />
          <View style={{ flex: 1 }}>
            <Text style={styles.ctaTitle}>Trouver un parking</Text>
            <Text style={styles.ctaSubtitle}>Voir les spots disponibles près de vous</Text>
          </View>
          <Text style={styles.ctaArrow}>›</Text>
        </TouchableOpacity>

        {/* Quick stats row */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{recentActivity.length}</Text>
            <Text style={styles.statLabel}>Réservations</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>—</Text>
            <Text style={styles.statLabel}>Spot actif</Text>
          </View>
        </View>

        {/* Recent activity */}
        <Text style={styles.sectionTitle}>Activité récente</Text>

        {recentActivity.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Aucune réservation pour l'instant.</Text>
            <Text style={styles.emptyHint}>Appuyez sur "Trouver un parking" pour commencer.</Text>
          </View>
        ) : (
          recentActivity.slice(0, 5).map(item => (
            <View key={item.id} style={styles.activityCard}>
              <View style={styles.activityDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.activityTitle}>{item.parkingName ?? "Parking"}</Text>
                <Text style={styles.activityMeta}>
                  {item.status ?? "—"} · {item.createdAt?.toDate?.().toLocaleDateString("fr-MA") ?? ""}
                </Text>
              </View>
               <Text style={{ color: statusColor(item.status), fontSize: 11, fontWeight: "700", textTransform: "capitalize" }}>
                  {item.status ?? ""}
                </Text>
            </View>
          ))
        )}

      </ScrollView>
      
    </View>
  );
}

// Helper for dynamic status color
const statusColor = (status) => {
  switch (status) {
    case "active":    return "#C0F01F";
    case "completed": return "#6b7280";
    case "cancelled": return "#ef4444";
    default:          return "#9ca3af";
  }
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center:    { flex: 1, backgroundColor: COLORS.background, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingBottom: 40 },

  // Header
  header:      { flexDirection: "row", alignItems: "center", gap: 14, padding: 20, paddingTop: 52, backgroundColor: COLORS.background },
  backBtn:     { backgroundColor: "#1e253000", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  backBtnText: { color: "#C0F01F", fontWeight: "700" },
  headerTitle: { color: COLORS.text, fontSize: 20, fontWeight: "900" },

  // CTA card
  ctaCard: {
    flexDirection: "row", alignItems: "center", gap: 14,
    backgroundColor: "#C0F01F", borderRadius: 16,
    padding: 18, marginBottom: 20,
    ...SHADOW,
  },
  ctaIcon:     { fontSize: 28 },
  ctaTitle:    { color: "#0d1117", fontSize: 16, fontWeight: "800" },
  ctaSubtitle: { color: "#1e2530", fontSize: 12, marginTop: 2 },
  ctaArrow:    { color: "#0d1117", fontSize: 26, fontWeight: "300" },

  // Stats
  statsRow: { flexDirection: "row", gap: 12, marginBottom: 24 },
  statCard: {
    flex: 1, backgroundColor: "#1e2530", borderRadius: 14,
    padding: 16, alignItems: "center",
    ...SHADOW,
  },
  statNumber: { color: "#C0F01F", fontSize: 26, fontWeight: "900" },
  statLabel:  { color: COLORS.textSoft, fontSize: 11, marginTop: 4 },

  // Section
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: "800", marginBottom: 12 },

  // Empty state
  emptyBox:  { backgroundColor: "#1e2530", borderRadius: 14, padding: 24, alignItems: "center" },
  emptyText: { color: COLORS.text, fontSize: 14, fontWeight: "600", marginBottom: 6 },
  emptyHint: { color: "#6b7280", fontSize: 12, textAlign: "center" },

  // Activity list
  activityCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "#1e2530", borderRadius: 14,
    padding: 14, marginBottom: 10,
    ...SHADOW,
  },
  activityDot:   { width: 8, height: 8, borderRadius: 4, backgroundColor: "#C0F01F" },
  activityTitle: { color: COLORS.text, fontSize: 14, fontWeight: "700" },
  activityMeta:  { color: "#6b7280", fontSize: 11, marginTop: 2 },
  
});
