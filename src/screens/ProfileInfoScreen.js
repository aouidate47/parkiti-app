// ─────────────────────────────────────────────
//  PROFILE INFO SCREEN
//  Opened by tapping the other person's pfp in ChatScreen.
//  Shows their avatar, name, join date, star rating, and a
//  role-specific activity count (reservations made / received).
//  Lets the current user leave a star rating (+ optional comment)
//  for this reservation, once, after it's been paid/confirmed.
//
//  route.params: { uid, role, reservationId }
//    uid    — the OTHER person's uid (whose profile we're viewing)
//    role   — the OTHER person's role: "driver" or "guard"
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from "react";
import {
  View, Text, StyleSheet, ScrollView, Image,
  TouchableOpacity, ActivityIndicator, TextInput, Alert,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { doc, getDoc } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { getUserProfileStats, hasRated, submitRating } from "../services/firestore";
import { getAvatarSource } from "../config/avatars";
import { useTheme } from "../config/theme";

const LIME = "#C0F01F";

// Only after the reservation reaches one of these statuses did it actually
// happen — wallet payments go straight to "paid"; cash reservations land
// on "confirmed" once the guard validates the ticket. Rating before that
// doesn't make sense (nothing to rate yet).
const RATEABLE_STATUSES = ["paid", "confirmed"];

function StarPicker({ value, onChange, size = 32 }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <TouchableOpacity key={n} onPress={() => onChange(n)} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
          <Ionicons name={n <= value ? "star" : "star-outline"} size={size} color={n <= value ? "#F5A623" : "#888"} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

function StarDisplay({ rating, size = 16 }) {
  return (
    <View style={{ flexDirection: "row", gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= Math.round(rating) ? "star" : "star-outline"}
          size={size}
          color={n <= Math.round(rating) ? "#F5A623" : "#888"}
        />
      ))}
    </View>
  );
}

function formatJoinDate(createdAt) {
  if (!createdAt) return "—";
  try {
    const d = new Date(createdAt);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  } catch {
    return "—";
  }
}

export default function ProfileInfoScreen({ navigation, route }) {
  const { uid, role, reservationId } = route.params || {};
  const theme = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);

  const [profile,       setProfile]       = useState(null);
const [loading,       setLoading]       = useState(true);
const [reservation,   setReservation]   = useState(null);
const [alreadyRated,  setAlreadyRated]  = useState(false);
const [selectedStars, setSelectedStars] = useState(0);
const [comment,       setComment]       = useState("");
const [submitting,    setSubmitting]    = useState(false);
const [submitted,     setSubmitted]     = useState(false);
const [myName,        setMyName]        = useState("");

const myUid = auth.currentUser?.uid;

useEffect(() => {
  (async () => {
    if (!uid || !role) { setLoading(false); return; }
    try {
      const stats = await getUserProfileStats(uid, role);
      setProfile(stats);

      if (myUid) {
        const mySnap = await getDoc(doc(db, "publicProfiles", myUid));
        if (mySnap.exists()) setMyName(mySnap.data().name || "");
      }

      if (reservationId) {
        const resSnap = await getDoc(doc(db, "reservations", reservationId));
        if (resSnap.exists()) setReservation(resSnap.data());

        if (myUid) {
          const already = await hasRated(reservationId, myUid);
          setAlreadyRated(already);
        }
      }
    } catch (e) {
      console.error("ProfileInfoScreen load error:", e);
    } finally {
      setLoading(false);
    }
  })();
}, [uid, role, reservationId, myUid]);

const handleSubmitRating = async () => {
  if (!selectedStars) {
    Alert.alert("Note requise", "Choisissez au moins une étoile.");
    return;
  }
  setSubmitting(true);
  try {
    await submitRating({
      reservationId,
      raterId: myUid,
      raterRole: role === "guard" ? "driver" : "guard", // I'm the opposite of the profile I'm viewing
      raterName: myName,
      ratedUserId: uid,
      stars: selectedStars,
      comment,
    });
    setSubmitted(true);
    setAlreadyRated(true);
  } catch (e) {
    console.error("submitRating error:", e);
    Alert.alert("Erreur", "Impossible d'envoyer votre note. Réessayez.");
  } finally {
    setSubmitting(false);
  }
};

  if (loading) {
    return (
      <View style={s.center}>
        <ActivityIndicator size="large" color={theme.brandAccent} />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={s.center}>
        <Text style={{ color: theme.textMuted }}>Profil introuvable.</Text>
      </View>
    );
  }

  const avg = profile.ratingCount > 0 ? profile.ratingSum / profile.ratingCount : 0;
  const canRate = !!reservation
    && RATEABLE_STATUSES.includes(reservation.status)
    && !alreadyRated
    && !!myUid
    && myUid !== uid;

  const activityLabel = role === "guard"
    ? `${profile.activityCount} réservation${profile.activityCount === 1 ? "" : "s"} reçues`
    : `${profile.activityCount} réservation${profile.activityCount === 1 ? "" : "s"} effectuées`;

  return (
    <ScrollView style={s.container} contentContainerStyle={s.scroll}>
      <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
        <Ionicons name="chevron-back" size={22} color={theme.text} />
      </TouchableOpacity>

      <View style={s.header}>
        <View style={s.avatarWrap}>
          {profile.avatar
            ? <Image source={getAvatarSource(profile.avatar)} style={s.avatarImage} />
            : <Text style={s.avatarInitials}>{(profile.name || "?")[0]?.toUpperCase()}</Text>
          }
        </View>
        <Text style={s.name}>{profile.name || "Utilisateur"}</Text>
        <View style={s.roleBadge}>
          <Ionicons name={role === "guard" ? "shield" : "car"} size={13} color={LIME} />
          <Text style={s.roleBadgeText}>{role === "guard" ? "Gardien" : "Conducteur"}</Text>
        </View>
      </View>

      <View style={s.statsCard}>
        <View style={s.statsRow}>
          <StarDisplay rating={avg} />
          <Text style={s.ratingText}>
            {profile.ratingCount > 0 ? `${avg.toFixed(1)} (${profile.ratingCount})` : "Pas encore noté"}
          </Text>
        </View>
        <View style={s.statsDivider} />
        <View style={s.statsRow}>
          <Ionicons name="calendar-outline" size={16} color={theme.textMuted} />
          <Text style={s.statsLabel}>Membre depuis {formatJoinDate(profile.createdAt)}</Text>
        </View>
        <View style={s.statsRow}>
          <Ionicons name={role === "guard" ? "car-outline" : "checkmark-done-outline"} size={16} color={theme.textMuted} />
          <Text style={s.statsLabel}>{activityLabel}</Text>
        </View>
      </View>

      {reservationId && (
        <View style={s.rateCard}>
          {alreadyRated ? (
            <View style={s.rateDoneRow}>
              <Ionicons name="checkmark-circle" size={20} color={LIME} />
              <Text style={s.rateDoneText}>
                {submitted ? "Merci pour votre note !" : "Vous avez déjà noté pour cette réservation."}
              </Text>
            </View>
          ) : canRate ? (
            <>
              <Text style={s.rateTitle}>Comment s'est passée votre expérience ?</Text>
              <View style={{ alignItems: "center", marginVertical: 14 }}>
                <StarPicker value={selectedStars} onChange={setSelectedStars} />
              </View>
              <TextInput
                style={s.commentInput}
                placeholder="Un commentaire ? (optionnel)"
                placeholderTextColor={theme.textMuted}
                value={comment}
                onChangeText={setComment}
                multiline
              />
              <TouchableOpacity
                style={[s.submitBtn, submitting && { opacity: 0.6 }]}
                onPress={handleSubmitRating}
                disabled={submitting}
              >
                {submitting
                  ? <ActivityIndicator color="#0D1117" />
                  : <Text style={s.submitBtnText}>Envoyer la note</Text>
                }
              </TouchableOpacity>
            </>
          ) : (
            <Text style={s.rateUnavailable}>
              La note sera disponible une fois la réservation confirmée.
            </Text>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },
  scroll:    { padding: 20, paddingTop: 52, paddingBottom: 48 },

  backBtn: { marginBottom: 12, width: 34, height: 34, borderRadius: 17, backgroundColor: T.surfaceAlt, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: T.border },

  header: { alignItems: "center", marginBottom: 20 },
  avatarWrap: { width: 88, height: 88, borderRadius: 44, backgroundColor: LIME, alignItems: "center", justifyContent: "center", marginBottom: 12, overflow: "hidden" },
  avatarImage: { width: 88, height: 88, borderRadius: 44 },
  avatarInitials: { color: "#111", fontWeight: "900", fontSize: 30 },
  name: { color: T.text, fontSize: 20, fontWeight: "900", marginBottom: 6 },
  roleBadge: { flexDirection: "row", alignItems: "center", gap: 6 },
  roleBadgeText: { color: LIME, fontSize: 12, fontWeight: "700" },

  statsCard: { backgroundColor: T.surface, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: T.border, marginBottom: 16, gap: 10 },
  statsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statsDivider: { height: 1, backgroundColor: T.border, marginVertical: 2 },
  ratingText: { color: T.textMuted, fontSize: 13, fontWeight: "700" },
  statsLabel: { color: T.textMuted, fontSize: 13 },

  rateCard: { backgroundColor: T.surface, borderRadius: 18, padding: 18, borderWidth: 1, borderColor: T.border },
  rateTitle: { color: T.text, fontSize: 15, fontWeight: "800", textAlign: "center" },
  commentInput: { backgroundColor: T.surfaceAlt, borderRadius: 12, borderWidth: 1, borderColor: T.border, color: T.text, padding: 12, minHeight: 70, textAlignVertical: "top", marginBottom: 14 },
  submitBtn: { backgroundColor: LIME, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  submitBtnText: { color: "#0D1117", fontWeight: "900", fontSize: 14 },
  rateDoneRow: { flexDirection: "row", alignItems: "center", gap: 8, justifyContent: "center" },
  rateDoneText: { color: T.text, fontWeight: "700", fontSize: 13 },
  rateUnavailable: { color: T.textMuted, fontSize: 13, textAlign: "center" },
});