// ─────────────────────────────────────────────
//  SAVED PLACES SCREEN
//  Driver-only: shows parking lots saved via long-press on the map.
//  Tapping "Y aller" navigates back to DriverMap with focusLotId
//  so that screen auto-selects the lot and centers on it.
//  Dark/light aware
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, ActivityIndicator, Alert,
} from "react-native";
import {
  collection, query, where, getDocs, deleteDoc, doc,
} from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { SHADOW, useTheme } from "../config/theme";
import { Ionicons } from "@expo/vector-icons";
import { useLang, useT } from "../config/i18n";

const getAvailabilityColor = (available, capacity) => {
  const total = Math.max(capacity || 1, 1);
  if (available === 0 || available === 1) return "#dc2626";
  const ratio = available / total;
  if (ratio > 0.6) return "#16a34a";
  if (ratio >= 0.3) return "#eab308";
  return "#dc2626";
};

export default function SavedPlacesScreen({ navigation }) {
  const [places,  setPlaces]  = useState([]);
  const [loading, setLoading] = useState(true);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const lang = useLang("fr");
  const t = useT(lang);

  const uid = auth.currentUser?.uid;

  useEffect(() => { fetchSaved(); }, []);

  const fetchSaved = async () => {
    setLoading(true);
    try {
      const q = query(
        collection(db, "savedPlaces"),
        where("uid", "==", uid)
      );
      const snap = await getDocs(q);
      setPlaces(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    } catch {
      setPlaces([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = (placeId, name) => {
    Alert.alert(
      t.delete,
      t.removeSavedPlaceConfirm(name),
      [
        { text: t.cancel, style: "cancel" },
        {
          text: t.delete, style: "destructive",
          onPress: async () => {
            await deleteDoc(doc(db, "savedPlaces", placeId));
            setPlaces((prev) => prev.filter((p) => p.id !== placeId));
          },
        },
      ]
    );
  };

  // Navigate back to DriverMap, passing focusLotId so it auto-selects + centers the lot
  const handleGoToMap = (place) => {
    navigation.navigate("DriverMap", {
      focusLotId: place.lotId,
      focusLat:   place.lat,
      focusLng:   place.lng,
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={theme.brandAccent} />
      </View>
    );
  }

  return (
    <View style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>‹ {t.back}</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t.savedPlaces}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {places.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="car-outline" size={48} color={theme.brandAccent} style={{ marginBottom: 12 }} />
            <Text style={styles.emptyTitle}>{t.noSavedPlacesTitle}</Text>
            <Text style={styles.emptySub}>
              {t.noSavedPlacesSub}
            </Text>
            <TouchableOpacity
              style={styles.mapBtn}
              onPress={() => navigation.navigate("DriverMap")}
            >
              <Text style={styles.mapBtnText}>{t.openMap}</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <Text style={styles.countLabel}>
              {t.savedPlacesCount(places.length)}
            </Text>

            {places.map((place) => {
              const available  = place.available ?? null;
              const capacity   = place.capacity  ?? null;
              const isClosed   = place.isOnline === false;
              const availColor = isClosed
                ? "#6b7280"
                : getAvailabilityColor(available, capacity);

              return (
                <TouchableOpacity
                  key={place.id}
                  style={styles.placeCard}
                  activeOpacity={0.85}
                  onPress={() => handleGoToMap(place)}
                >
                  {/* Icon */}
                  <View style={[
                    styles.placeIconWrap,
                    { backgroundColor: isClosed ? theme.surfaceAlt : theme.badgeAI },
                  ]}>
                    <Ionicons name="car-outline" size={20} color={isClosed ? theme.textMuted : theme.brandAccent} />
                  </View>

                  {/* Info */}
                  <View style={styles.placeInfo}>
                    <Text style={styles.placeName} numberOfLines={1}>
                      {place.name ?? t.parking}
                    </Text>

                    {isClosed ? (
                      <Text style={styles.placeClosed}>{t.closed}</Text>
                    ) : (
                      <View style={styles.placeMetaRow}>
                        <View style={[styles.availDot, { backgroundColor: availColor }]} />
                        <Text style={[styles.placeMetaText, { color: availColor }]}>
                          {available != null ? `${available} libres` : "—"}
                        </Text>
                        {capacity != null && (
                          <Text style={styles.placeMetaTotal}> · {capacity} tot.</Text>
                        )}
                        {(place.pricing?.["1h"] || place.tarif) ? (
                          <Text style={styles.placeMetaPrice}>
                            {" "}· {place.pricing?.["1h"] ?? place.tarif} DH/h
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </View>

                  {/* Actions */}
                  <View style={styles.placeActions}>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => handleGoToMap(place)}
                    >
                      <Text style={styles.actionBtnText}>{t.goThere}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => handleDelete(place.id, place.name)}
                    >
                      <Ionicons name="close" size={16} color={theme.textSub} />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              );
            })}
          </>
        )}

        {places.length > 0 && (
          <View style={styles.tipBox}>
            <Text style={styles.tipText}>
              {t.savedPlacesTip}
            </Text>
          </View>
        )}

      </ScrollView>

      <Text style={styles.version}>© 2026 Parkiti · v1.0.0 | Maroc</Text>

    </View>
  );
}

// ─────────────────────────────────────────────
//  STYLES
// ─────────────────────────────────────────────
const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingBottom: 48 },

  header:      { flexDirection: "row", alignItems: "center", gap: 14, padding: 20, paddingTop: 52, backgroundColor: T.bg },
  backBtn:     { backgroundColor: "transparent", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 },
  backBtnText: { color: T.brandAccent, fontWeight: "700" },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900" },

  countLabel: { color: T.textMuted, fontSize: 12, fontWeight: "700", marginBottom: 14 },

  placeCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: T.surface, borderRadius: 16,
    padding: 14, marginBottom: 12, ...SHADOW,
  },
  placeIconWrap: { width: 44, height: 44, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  placeIcon:     { fontSize: 20 },
  placeInfo:     { flex: 1 },
  placeName:     { color: T.text, fontSize: 14, fontWeight: "800" },
  placeClosed:   { color: "#dc2626", fontSize: 12, fontWeight: "700", marginTop: 3 },

  placeMetaRow:   { flexDirection: "row", alignItems: "center", marginTop: 4, flexWrap: "wrap" },
  availDot:       { width: 6, height: 6, borderRadius: 3, marginRight: 5 },
  placeMetaText:  { fontSize: 12, fontWeight: "700" },
  placeMetaTotal: { color: "#4F8BFF", fontSize: 12, fontWeight: "700" },
  placeMetaPrice: { color: T.brandAccent, fontSize: 12, fontWeight: "800" },

  placeActions:  { flexDirection: "column", gap: 6, alignItems: "flex-end" },
  actionBtn:     { backgroundColor: T.brandAccent, borderRadius: 10, paddingVertical: 6, paddingHorizontal: 12 },
  actionBtnText: { color: "#0d1117", fontSize: 12, fontWeight: "900" },
  deleteBtn:     { padding: 6 },
  deleteBtnText: { color: T.textSub, fontSize: 14, fontWeight: "700" },

  emptyBox:   { alignItems: "center", marginTop: 60, backgroundColor: T.surface, borderRadius: 20, padding: 36 },
  emptyIcon:  { fontSize: 48, marginBottom: 12 },
  emptyTitle: { color: T.text, fontSize: 18, fontWeight: "900", marginBottom: 8 },
  emptySub:   { color: T.textMuted, fontSize: 13, textAlign: "center", lineHeight: 20, marginBottom: 20 },
  mapBtn:     { backgroundColor: T.brandAccent, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 28 },
  mapBtnText: { color: "#0d1117", fontWeight: "900", fontSize: 14 },

  tipBox:  { backgroundColor: T.surface, borderRadius: 12, padding: 14, marginTop: 4 },
  tipText: { color: T.textMuted, fontSize: 12, textAlign: "center" },

  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingBottom: 12 },
});