// ─────────────────────────────────────────────
//  GUARD SETUP SCREEN
//  • Terms & conditions modal (must accept)
//  • Pricing: single pricePerHour (drives flexible
//    duration on ReservationScreen) + optional
//    discounted day-cap price
//  • Location is picked on a separate full-screen
//    LocationPickerScreen (map + search + GPS),
//    reached via a button/summary card here
// ─────────────────────────────────────────────

import React, { useState, useRef } from "react";
import {
  View, Text, TextInput, TouchableOpacity, Image,
  StyleSheet, ActivityIndicator, ScrollView,
  KeyboardAvoidingView, Platform, Alert,
  Keyboard, Modal, Switch,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import LocationPickerScreen from "./LocationPickerScreen";
import { db, storage } from "../config/firebase";
import { ACCENT, useTheme, COLORS } from "../config/theme";
import { doc, updateDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import { setPublicProfileLot } from "../services/firestore";

// ── Morocco bounding box (kept for the outside-zone warning, nationwide scope) ──
const MOROCCO_BOUNDS = { minLat: 27.66, maxLat: 35.93, minLon: -13.20, maxLon: -0.99 };
const insideMorocco = (lat, lon) =>
  lat >= MOROCCO_BOUNDS.minLat && lat <= MOROCCO_BOUNDS.maxLat &&
  lon >= MOROCCO_BOUNDS.minLon && lon <= MOROCCO_BOUNDS.maxLon;

// ── Terms content (icon = Ionicons name) ────
const TERMS = [
  {
    icon: "briefcase-outline",
    title: "Responsabilité légale",
    body: "En tant que gardien enregistré sur cette plateforme, vous êtes légalement responsable de la gestion honnête et transparente de votre parking. Toute fraude, facturation abusive ou mauvaise gestion expose le gardien à des poursuites judiciaires conformément à la législation marocaine.",
  },
  {
    icon: "cash-outline",
    title: "Tarification équitable",
    body: "Les prix affichés sur l'application doivent correspondre exactement aux tarifs réellement appliqués aux conducteurs. Toute modification de prix sans mise à jour dans l'application constitue une fraude et entraînera la suspension immédiate du compte.",
  },
  {
    icon: "lock-closed-outline",
    title: "Protection des données",
    body: "Les informations des conducteurs (nom, véhicule, réservation) sont confidentielles. Il est strictement interdit de les partager, vendre ou utiliser à des fins autres que la gestion du parking.",
  },
  {
    icon: "car-sport-outline",
    title: "Sécurité des véhicules",
    body: "Le gardien s'engage à assurer la sécurité des véhicules présents dans son parking durant les heures d'ouverture. Tout dommage survenu par négligence du gardien engage sa responsabilité personnelle.",
  },
  {
    icon: "clipboard-outline",
    title: "Réservations et annulations",
    body: "Les réservations confirmées via l'application doivent être honorées. Le refus abusif d'une réservation confirmée sans justification valable est sanctionné par un avertissement, puis suspension du compte.",
  },
  {
    icon: "close-circle-outline",
    title: "Comportement interdit",
    body: "Il est interdit de : facturer des frais cachés, discriminer les conducteurs, fermer le parking sans mise à jour préalable dans l'application, ou utiliser la plateforme à des fins autres que la gestion de parking.",
  },
  {
    icon: "warning-outline",
    title: "Sanctions",
    body: "Tout manquement à ces règles peut entraîner : avertissement, suspension temporaire, suppression définitive du compte, et signalement aux autorités compétentes en cas de fraude avérée.",
  },
];

// ─────────────────────────────────────────────
//  TERMS MODAL
// ─────────────────────────────────────────────
function TermsModal({ visible, onAccept, onDecline, T }) {
  const s = modalStyles(T);
  const scrollRef = useRef(null);
  const [scrolledToBottom, setScrolledToBottom] = useState(false);

  const handleScroll = ({ nativeEvent }) => {
    const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 40) {
      setScrolledToBottom(true);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={s.overlay}>
        <View style={s.sheet}>
          <View style={s.sheetHandle} />
          <View style={s.sheetHeader}>
            <View style={s.sheetHeaderIconWrap}>
              <Ionicons name="document-text-outline" size={20} color={ACCENT} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.sheetTitle}>Conditions d'utilisation</Text>
              <Text style={s.sheetSub}>Lisez attentivement avant de continuer</Text>
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            style={s.scrollArea}
            onScroll={handleScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
          >
            <View style={s.introBox}>
              <Text style={s.introText}>
                Bienvenue sur Parkiti. En enregistrant votre parking, vous acceptez les conditions suivantes. Veuillez les lire entièrement avant de continuer.
              </Text>
            </View>

            {TERMS.map((t, i) => (
              <View key={i} style={s.termCard}>
                <View style={s.termHeader}>
                  <View style={s.termIconWrap}>
                    <Ionicons name={t.icon} size={16} color={ACCENT} />
                  </View>
                  <Text style={s.termTitle}>{t.title}</Text>
                </View>
                <Text style={s.termBody}>{t.body}</Text>
              </View>
            ))}

            <View style={s.finalNote}>
              <Text style={s.finalNoteText}>
                En appuyant sur "J'accepte", vous confirmez avoir lu et compris toutes les conditions ci-dessus, et vous engagez à les respecter.
              </Text>
            </View>
          </ScrollView>

          {!scrolledToBottom && (
            <View style={s.scrollHint} pointerEvents="none">
              <Ionicons name="chevron-down-outline" size={14} color={T.textMuted} />
              <Text style={s.scrollHintText}>Faites défiler pour lire</Text>
            </View>
          )}

          <View style={s.btnRow}>
            <TouchableOpacity style={s.declineBtn} onPress={onDecline} activeOpacity={0.8}>
              <Text style={s.declineBtnText}>Refuser</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.acceptBtn, !scrolledToBottom && s.acceptBtnDisabled]}
              onPress={scrolledToBottom ? onAccept : null}
              activeOpacity={scrolledToBottom ? 0.85 : 1}
            >
              <Ionicons name="checkmark-circle" size={17} color="#0D1117" style={{ marginRight: 6 }} />
              <Text style={s.acceptBtnText}>J'accepte</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─────────────────────────────────────────────
//  SECTION HEADER
// ─────────────────────────────────────────────
function SectionHeader({ icon, label, T, step }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 30, marginBottom: 6 }}>
      <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: `${ACCENT}18`, justifyContent: "center", alignItems: "center" }}>
        <Ionicons name={icon} size={15} color={ACCENT} />
      </View>
      <Text style={{ color: ACCENT, fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }}>{label.toUpperCase()}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: `${ACCENT}18` }} />
    </View>
  );
}

// ─────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────
export default function GuardSetupScreen({ navigation, route }) {
  const { uid, name, phone } = route.params || {};
  const T = useTheme();
  const s = makeStyles(T);

  // ── Terms ──
  const [termsVisible,   setTermsVisible]   = useState(true);
  const [termsAccepted,  setTermsAccepted]  = useState(false);

  // ── Form ──
  const [lotName,    setLotName]    = useState("");
  const [capacity,   setCapacity]   = useState("");
  const [lotZone,    setLotZone]    = useState("");
  const [openTime,   setOpenTime]   = useState("08:00");
  const [closeTime,  setCloseTime]  = useState("22:00");
  const [loading,    setLoading]    = useState(false);
  const [idPhotos, setIdPhotos] = useState({ recto: null, verso: null });

  // ── Pricing (single hourly rate drives everything) ──
  const [pricePerHour, setPricePerHour] = useState("");
  const [useDayRate,   setUseDayRate]   = useState(false);
  const [dayPrice,     setDayPrice]     = useState("");

  // ── Location (picked on the LocationPickerScreen modal) ──
  const [markerCoords,  setMarkerCoords]  = useState(null);
  const [pickedAddress, setPickedAddress] = useState("");
  const [pickerVisible, setPickerVisible] = useState(false);

  const handleOpenPicker = () => {
    Keyboard.dismiss();
    setPickerVisible(true);
  };

  const pickIdPhoto = async (side, source) => {
    try {
      const permission = source === "camera"
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Autorisation requise", "Autorisez l'accès à la caméra ou à la galerie pour ajouter la pièce d'identité.");
        return;
      }

      const picker = source === "camera"
        ? ImagePicker.launchCameraAsync
        : ImagePicker.launchImageLibraryAsync;
      const result = await picker({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
        Alert.alert("Image trop volumineuse", "Choisissez une image de moins de 10 Mo.");
        return;
      }
      setIdPhotos((current) => ({
        ...current,
        [side]: { uri: asset.uri, mimeType: asset.mimeType || "image/jpeg" },
      }));
    } catch {
      Alert.alert("Erreur", "Impossible d'ouvrir la caméra ou la galerie.");
    }
  };

  const chooseIdPhoto = (side) => {
    const sideLabel = side === "recto" ? "Recto de la CIN" : "Verso de la CIN";
    Alert.alert(sideLabel, "Prenez une photo ou choisissez une image existante.", [
      { text: "Prendre une photo", onPress: () => pickIdPhoto(side, "camera") },
      { text: "Choisir dans la galerie", onPress: () => pickIdPhoto(side, "gallery") },
      { text: "Annuler", style: "cancel" },
    ]);
  };

  const uploadIdPhoto = async (side, photo) => {
    const response = await fetch(photo.uri);
    const blob = await response.blob();
    try {
      await uploadBytes(ref(storage, `guardIds/${uid}/${side}`), blob, {
        contentType: photo.mimeType,
        cacheControl: "private, no-cache",
      });
    } finally {
      blob.close?.();
    }
  };

  // Live preview of a few durations, computed from pricePerHour
  const previewPrice = (hours) => {
    const p = parseFloat(pricePerHour);
    if (isNaN(p) || p <= 0) return "—";
    return `${Math.round(p * hours * 10) / 10} DH`;
  };

  // Is the guard's day price actually a discount vs. the hourly rate × 24?
  const dayRateIsFairDiscount = () => {
    const p = parseFloat(pricePerHour);
    const pd = parseFloat(dayPrice);
    if (isNaN(p) || isNaN(pd)) return true; // don't warn until both are filled
    return pd < p * 24;
  };

  const buildPricing = () => {
    const p = parseFloat(pricePerHour);
    if (isNaN(p) || p <= 0) return null;

    let dp = null;
    if (useDayRate) {
      const pd = parseFloat(dayPrice);
      if (isNaN(pd) || pd <= 0) return null;
      dp = pd;
    }
    return { pricePerHour: p, dayPrice: dp };
  };

  const handleSave = async () => {
    if (!termsAccepted) { Alert.alert("Conditions requises", "Vous devez accepter les conditions d'utilisation."); return; }
    if (!idPhotos.recto || !idPhotos.verso) { Alert.alert("Pièce d'identité requise", "Ajoutez le recto et le verso de votre CIN pour continuer."); return; }
    if (!lotName.trim() || !capacity.trim()) { Alert.alert("Champs requis", "Veuillez entrer le nom et la capacité du parking."); return; }
    const cap = parseInt(capacity, 10);
    if (isNaN(cap) || cap < 1 || cap > 500) { Alert.alert("Capacité invalide", "Entrez un nombre entre 1 et 500."); return; }
    if (!/^\d{2}:\d{2}$/.test(openTime) || !/^\d{2}:\d{2}$/.test(closeTime)) { Alert.alert("Horaire invalide", "Format attendu : HH:MM (ex: 08:00)"); return; }
    if (!markerCoords) { Alert.alert("Position manquante", "Appuyez sur la carte pour indiquer l'emplacement de votre parking."); return; }

    if (!insideMorocco(markerCoords.latitude, markerCoords.longitude)) {
      Alert.alert("Emplacement invalide", "L'emplacement sélectionné semble se trouver en dehors du Maroc. Veuillez vérifier la position sur la carte.");
      return;
    }

    const pricing = buildPricing();
    if (!pricing) { Alert.alert("Tarif invalide", "Veuillez renseigner le prix par heure (et le tarif journée si activé)."); return; }

    if (useDayRate && !dayRateIsFairDiscount()) {
      Alert.alert(
        "Tarif journée à vérifier",
        "Votre tarif journée n'est pas inférieur à 24 × votre prix horaire. Voulez-vous continuer quand même ?",
        [
          { text: "Modifier", style: "cancel" },
          { text: "Continuer", onPress: () => saveToFirestore(pricing, cap) },
        ]
      );
      return;
    }

    saveToFirestore(pricing, cap);
  };

  const saveToFirestore = async (pricing, cap) => {
  setLoading(true);
  try {
    const lotId = `lot-${uid}`;

    await Promise.all([
      uploadIdPhoto("recto", idPhotos.recto),
      uploadIdPhoto("verso", idPhotos.verso),
    ]);

    // 1. Create the parking lot FIRST — this is what the users/{uid}
    //    update rule checks via get(parkingLots/$(lotId)).data.ownerId
    await setDoc(doc(db, "parkingLots", lotId), {
      name: lotName.trim(), occupied: 0, reserved: 0,
      capacity: cap, available: cap,
      zone: lotZone.trim() || "A",
      openTime: openTime.trim(), closeTime: closeTime.trim(),
      isOnline: true, ownerId: uid, ownerName: name || "",
      latitude: markerCoords.latitude, longitude: markerCoords.longitude,
      pricing, createdAt: new Date().toISOString(),
    });

    // 2. Mark the guard as pending review so the owner/admin console can
    //    validate the CIN recto/verso before granting access.
    await updateDoc(doc(db, "users", uid), {
      lotId,
      guardReviewStatus: "pending",
      guardAccessAllowed: false,
      guardReviewRequestedAt: serverTimestamp(),
      guardRectoPath: `guardIds/${uid}/recto`,
      guardVersoPath: `guardIds/${uid}/verso`,
    });

    // 3. Denormalized public profile — independent of the above, order-safe
    try {
      await setPublicProfileLot(uid, lotId);
    } catch (e) {
      console.error("setPublicProfileLot error:", e);
      // Non-fatal — lot setup still succeeds; ProfileInfoScreen's
      // "reservations reçues" count just won't resolve until this is set.
    }

    navigation.replace("GuardDashboard", {
      profile: { role: "guard", name, phone, lotId, uid }, uid,
    });
  } catch (_) {
    Alert.alert("Erreur", "Impossible de sauvegarder. Réessayez.");
  } finally {
    setLoading(false);
  }
};

  // ── Guard: terms not accepted yet ──
  if (!termsAccepted) {
    return (
      <TermsModal
        visible={termsVisible}
        T={T}
        onAccept={() => { setTermsAccepted(true); setTermsVisible(false); }}
        onDecline={() => navigation.goBack()}
      />
    );
  }

  return (
    <>
    <KeyboardAvoidingView style={[s.flex, { backgroundColor: T.bg }]} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView
        contentContainerStyle={s.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >

        {/* ── Header ── */}
        <View style={s.header}>
          <View style={s.headerIconWrap}>
            <Ionicons name="shield-checkmark" size={30} color={ACCENT} />
          </View>
          <Text style={[s.headerTitle, { color: T.text }]}>Configurer mon parking</Text>
          <Text style={[s.headerSub, { color: T.textMuted }]}>
            Bonjour {name || "Gardien"} — remplissez ces informations une seule fois.
          </Text>
        </View>

        {/* ══ CARD ══════════════════════════════════ */}
        <View style={[s.card, { backgroundColor: T.surface, borderColor: T.border }]}>

          {/* ── Infos ── */}
          <SectionHeader icon="storefront-outline" label="Informations" T={T} />

          <Text style={[s.label, { color: T.textMuted }]}>Nom du parking *</Text>
          <TextInput
            style={[s.input, { backgroundColor: T.bg, borderColor: T.border, color: T.text }]}
            placeholder="ex: Parking Guéliz Zone A"
            placeholderTextColor={T.textMuted}
            value={lotName} onChangeText={setLotName}
          />

          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: T.textMuted }]}>Capacité *</Text>
              <TextInput
                style={[s.input, { backgroundColor: T.bg, borderColor: T.border, color: T.text }]}
                placeholder="ex: 40"
                placeholderTextColor={T.textMuted}
                value={capacity} onChangeText={setCapacity} keyboardType="numeric"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: T.textMuted }]}>Zone / Quartier</Text>
              <TextInput
                style={[s.input, { backgroundColor: T.bg, borderColor: T.border, color: T.text }]}
                placeholder="ex: Guéliz"
                placeholderTextColor={T.textMuted}
                value={lotZone} onChangeText={setLotZone}
              />
            </View>
          </View>

          {/* ── Guard identity documents ── */}
          <SectionHeader icon="card-outline" label="Vérification d'identité" T={T} />
          <Text style={[s.idPhotoHint, { color: T.textMuted }]}>
            Ajoutez des photos nettes du recto et du verso de votre CIN. Elles restent privées et accessibles uniquement à vous et à l'équipe de vérification.
          </Text>
          <View style={s.idPhotoGrid}>
            {["recto", "verso"].map((side) => {
              const photo = idPhotos[side];
              const isRecto = side === "recto";
              return (
                <TouchableOpacity
                  key={side}
                  style={[s.idPhotoCard, { backgroundColor: T.bg, borderColor: photo ? `${ACCENT}90` : T.border }]}
                  onPress={() => chooseIdPhoto(side)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${photo ? "Remplacer" : "Ajouter"} le ${side} de la CIN`}
                >
                  {photo ? (
                    <Image source={{ uri: photo.uri }} style={s.idPhotoPreview} resizeMode="cover" />
                  ) : (
                    <View style={[s.idPhotoPlaceholder, { borderColor: T.border, backgroundColor: T.surface }]}>
                      <Ionicons name={isRecto ? "person-outline" : "document-text-outline"} size={24} color={ACCENT} />
                      <Ionicons name="add-circle" size={18} color={ACCENT} style={s.idPhotoAddIcon} />
                    </View>
                  )}
                  <View style={s.idPhotoCardFooter}>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.idPhotoTitle, { color: T.text }]}>{isRecto ? "Recto" : "Verso"}</Text>
                      <Text style={[s.idPhotoSub, { color: T.textMuted }]}>{photo ? "Appuyez pour remplacer" : "Ajouter une photo"}</Text>
                    </View>
                    <Ionicons name={photo ? "checkmark-circle" : "camera-outline"} size={19} color={photo ? "#47D77A" : ACCENT} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={[s.idPrivacyNote, { backgroundColor: `${ACCENT}10`, borderColor: `${ACCENT}25` }]}>
            <Ionicons name="lock-closed-outline" size={15} color={ACCENT} />
            <Text style={[s.idPrivacyText, { color: T.textMuted }]}>Documents privés — maximum 10 Mo par photo</Text>
          </View>

          {/* ── Horaires ── */}
          <SectionHeader icon="time-outline" label="Horaires" T={T} />
          <View style={s.row}>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: T.textMuted }]}>Ouverture</Text>
              <TextInput
                style={[s.input, { backgroundColor: T.bg, borderColor: T.border, color: T.text }]}
                placeholder="08:00" placeholderTextColor={T.textMuted}
                value={openTime} onChangeText={setOpenTime}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, { color: T.textMuted }]}>Fermeture</Text>
              <TextInput
                style={[s.input, { backgroundColor: T.bg, borderColor: T.border, color: T.text }]}
                placeholder="22:00" placeholderTextColor={T.textMuted}
                value={closeTime} onChangeText={setCloseTime}
              />
            </View>
          </View>

          {/* ── Tarification ── */}
          <SectionHeader icon="cash-outline" label="Tarification" T={T} />

          <Text style={[s.pricingHint, { color: T.textMuted }]}>
            Un seul prix par heure. Les conducteurs choisissent une durée libre (ex: 4h, 5h49) et le montant est calculé automatiquement — pas de majoration cachée pour les longues durées.
          </Text>

          <Text style={[s.label, { color: T.textMuted }]}>Prix par heure (DH) *</Text>
          <View style={[s.priceInputWrap, { backgroundColor: T.bg, borderColor: T.border }]}>
            <TextInput
              style={[s.priceInput, { color: T.text }]}
              placeholder="ex: 5"
              placeholderTextColor={T.textMuted}
              value={pricePerHour} onChangeText={setPricePerHour} keyboardType="decimal-pad"
            />
            <Text style={[s.priceUnit, { color: ACCENT }]}>DH/h</Text>
          </View>

          {/* Live preview */}
          {!!pricePerHour && !isNaN(parseFloat(pricePerHour)) && (
            <View style={s.previewRow}>
              {[1, 2, 3, 5].map((h) => (
                <View key={h} style={[s.previewChip, { backgroundColor: T.bg, borderColor: T.border }]}>
                  <Text style={[s.previewChipHours, { color: T.textMuted }]}>{h}h</Text>
                  <Text style={[s.previewChipPrice, { color: T.text }]}>{previewPrice(h)}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Optional day rate */}
          <View style={[s.dayRateToggleRow, { borderColor: T.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[s.dayRateTitle, { color: T.text }]}>Tarif journée réduit</Text>
              <Text style={[s.dayRateSub, { color: T.textMuted }]}>Optionnel — un prix forfaitaire avantageux pour la journée entière.</Text>
            </View>
            <Switch
              value={useDayRate}
              onValueChange={setUseDayRate}
              trackColor={{ false: T.border, true: `${ACCENT}80` }}
              thumbColor={useDayRate ? ACCENT : T.textMuted}
            />
          </View>

          {useDayRate && (
            <View>
              <Text style={[s.label, { color: T.textMuted }]}>Prix journée (DH) *</Text>
              <View style={[s.priceInputWrap, { backgroundColor: T.bg, borderColor: T.border }]}>
                <TextInput
                  style={[s.priceInput, { color: T.text }]}
                  placeholder="ex: 60"
                  placeholderTextColor={T.textMuted}
                  value={dayPrice} onChangeText={setDayPrice} keyboardType="decimal-pad"
                />
                <Text style={[s.priceUnit, { color: ACCENT }]}>DH/jour</Text>
              </View>
              {!dayRateIsFairDiscount() && (
                <View style={[s.warnBox, { backgroundColor: "#FFA00018", borderColor: "#FFA00040" }]}>
                  <Ionicons name="alert-circle-outline" size={14} color="#FFA000" />
                  <Text style={s.warnText}>
                    Ce tarif journée n'est pas moins cher que {parseFloat(pricePerHour || 0) * 24} DH (24h au tarif horaire). Vérifiez qu'il s'agit bien d'une réduction.
                  </Text>
                </View>
              )}
            </View>
          )}

          {/* ── Emplacement ── */}
          <SectionHeader icon="location-outline" label="Emplacement" T={T} />

          {!markerCoords ? (
            <TouchableOpacity style={[s.pickerBtn, { backgroundColor: T.bg, borderColor: T.border }]} onPress={handleOpenPicker} activeOpacity={0.8}>
              <View style={[s.pickerBtnIconWrap, { backgroundColor: `${ACCENT}18` }]}>
                <Ionicons name="map-outline" size={19} color={ACCENT} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.pickerBtnTitle, { color: T.text }]}>Choisir l'emplacement</Text>
                <Text style={[s.pickerBtnSub, { color: T.textMuted }]}>Ouvrir la carte pour placer votre parking</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={T.textMuted} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={[s.locationCard, { backgroundColor: T.bg, borderColor: T.border }]} onPress={handleOpenPicker} activeOpacity={0.8}>
              <View style={[s.pickerBtnIconWrap, { backgroundColor: `${ACCENT}18` }]}>
                <Ionicons name="location" size={19} color={ACCENT} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.pickerBtnTitle, { color: T.text }]} numberOfLines={2}>
                  {pickedAddress || "Emplacement sélectionné"}
                </Text>
                <Text style={[s.pickerBtnSub, { color: T.textMuted }]}>
                  {markerCoords.latitude.toFixed(5)}, {markerCoords.longitude.toFixed(5)}
                </Text>
              </View>
              <View style={s.editPill}>
                <Ionicons name="pencil-outline" size={12} color={ACCENT} style={{ marginRight: 4 }} />
                <Text style={s.editPillText}>Modifier</Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Info note */}
          <View style={[s.infoBox, { backgroundColor: `${ACCENT}10`, borderColor: `${ACCENT}30` }]}>
            <View style={s.infoBoxHeader}>
              <Ionicons name="information-circle-outline" size={15} color={ACCENT} />
              <Text style={s.infoBoxTitle}>À savoir</Text>
            </View>
            <Text style={[s.infoText, { color: T.textMuted }]}>
              Ces informations peuvent être modifiées à tout moment depuis le menu de votre tableau de bord.
            </Text>
          </View>

          {/* Submit */}
          <TouchableOpacity
            style={[s.btn, loading && { opacity: 0.6 }]}
            onPress={handleSave} disabled={loading} activeOpacity={0.85}
          >
            {loading
              ? <ActivityIndicator color={T.bg} />
              : (
                <>
                  <Text style={[s.btnText, { color: T.bg }]}>Commencer mon shift</Text>
                  <Ionicons name="arrow-forward" size={17} color={T.bg} style={{ marginLeft: 8 }} />
                </>
              )
            }
          </TouchableOpacity>
        </View>

      </ScrollView>
    </KeyboardAvoidingView>

    <LocationPickerScreen
      visible={pickerVisible}
      initialCoords={markerCoords}
      initialAddress={pickedAddress}
      onClose={() => setPickerVisible(false)}
      onConfirm={(coords, address) => {
        setMarkerCoords(coords);
        setPickedAddress(address);
      }}
    />
    </>
  );
}

// ─────────────────────────────────────────────
//  STYLES
// ─────────────────────────────────────────────
const makeStyles = (T) => StyleSheet.create({
  flex:      { flex: 1 },
  container: { flexGrow: 1, padding: 20, paddingTop: 56, paddingBottom: 48 },

  header:         { alignItems: "center", marginBottom: 28 },
  headerIconWrap: { width: 68, height: 68, borderRadius: 22, backgroundColor: `${ACCENT}18`, justifyContent: "center", alignItems: "center", marginBottom: 14, borderWidth: 1, borderColor: `${ACCENT}30` },
  headerTitle:    { fontSize: 22, fontWeight: "900", textAlign: "center", letterSpacing: -0.3 },
  headerSub:      { fontSize: 13, marginTop: 6, textAlign: "center", lineHeight: 20, paddingHorizontal: 12 },

  card: { borderRadius: 24, padding: 20, borderWidth: 1, shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.12, shadowRadius: 16, elevation: 8 },

  label: { fontSize: 12, fontWeight: "700", marginBottom: 6, marginTop: 14 },
  input: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 14, borderWidth: 1 },
  row:   { flexDirection: "row", gap: 12 },
  idPhotoHint: { fontSize: 12, lineHeight: 18, marginTop: 8, marginBottom: 12 },
  idPhotoGrid: { flexDirection: "row", gap: 12 },
  idPhotoCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: 16, padding: 10 },
  idPhotoPlaceholder: { height: 92, borderWidth: 1, borderStyle: "dashed", borderRadius: 11, alignItems: "center", justifyContent: "center", position: "relative" },
  idPhotoAddIcon: { position: "absolute", right: 8, bottom: 8 },
  idPhotoPreview: { width: "100%", height: 92, borderRadius: 11, backgroundColor: T.surface },
  idPhotoCardFooter: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 9 },
  idPhotoTitle: { fontSize: 13, fontWeight: "800" },
  idPhotoSub: { fontSize: 10, marginTop: 2 },
  idPrivacyNote: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderRadius: 11, padding: 10, marginTop: 10 },
  idPrivacyText: { flex: 1, fontSize: 11, lineHeight: 16 },

  // Pricing
  pricingHint:    { fontSize: 12, lineHeight: 18, marginTop: 8, marginBottom: 4 },
  priceInputWrap: { flexDirection: "row", alignItems: "center", borderRadius: 12, borderWidth: 1, paddingRight: 14 },
  priceInput:     { flex: 1, paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, fontWeight: "700" },
  priceUnit:      { fontSize: 13, fontWeight: "800" },

  previewRow:      { flexDirection: "row", gap: 8, marginTop: 12 },
  previewChip:     { flex: 1, borderRadius: 10, borderWidth: 1, paddingVertical: 8, alignItems: "center" },
  previewChipHours:{ fontSize: 10, fontWeight: "700", marginBottom: 2 },
  previewChipPrice:{ fontSize: 13, fontWeight: "900" },

  dayRateToggleRow:{ flexDirection: "row", alignItems: "center", borderTopWidth: 0.5, paddingTop: 16, marginTop: 18, gap: 12 },
  dayRateTitle:    { fontSize: 13.5, fontWeight: "800" },
  dayRateSub:      { fontSize: 11.5, marginTop: 3, lineHeight: 16 },

  warnBox:  { flexDirection: "row", alignItems: "flex-start", gap: 8, borderRadius: 10, borderWidth: 1, padding: 10, marginTop: 8 },
  warnText: { flex: 1, fontSize: 11.5, lineHeight: 16, color: "#B8860B" },

  // Location picker entry point
  pickerBtn:     { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, borderStyle: "dashed", padding: 14, gap: 12, marginTop: 4 },
  locationCard:  { flexDirection: "row", alignItems: "center", borderRadius: 16, borderWidth: 1, padding: 14, gap: 12, marginTop: 4 },
  pickerBtnIconWrap: { width: 40, height: 40, borderRadius: 12, justifyContent: "center", alignItems: "center" },
  pickerBtnTitle:{ fontSize: 14, fontWeight: "800" },
  pickerBtnSub:  { fontSize: 11.5, marginTop: 3 },
  editPill:      { flexDirection: "row", alignItems: "center", backgroundColor: `${ACCENT}18`, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  editPillText:  { color: ACCENT, fontSize: 11, fontWeight: "800" },

  infoBox:  { borderRadius: 12, padding: 14, marginTop: 20, borderWidth: 1 },
  infoBoxHeader: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  infoBoxTitle: { fontSize: 13, color: ACCENT, fontWeight: "700" },
  infoText: { fontSize: 12, lineHeight: 18 },

  btn:     { flexDirection: "row", backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 16, alignItems: "center", justifyContent: "center", marginTop: 24 },
  btnText: { fontWeight: "900", fontSize: 15 },
});

// ─────────────────────────────────────────────
//  MODAL STYLES
// ─────────────────────────────────────────────
const modalStyles = (T) => StyleSheet.create({
  overlay:     { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  sheet:       { backgroundColor: T.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: "90%", overflow: "hidden" },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: T.border, alignSelf: "center", marginTop: 10 },
  sheetHeader: { flexDirection: "row", alignItems: "center", gap: 12, padding: 24, paddingBottom: 12, borderBottomWidth: 0.5, borderBottomColor: T.border },
  sheetHeaderIconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: `${ACCENT}18`, justifyContent: "center", alignItems: "center" },
  sheetTitle:  { color: T.text, fontSize: 18, fontWeight: "900" },
  sheetSub:    { color: T.textMuted, fontSize: 12, marginTop: 3 },
  scrollArea:  { padding: 20, maxHeight: 480 },
  introBox:    { backgroundColor: `${ACCENT}12`, borderRadius: 12, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: `${ACCENT}30` },
  introText:   { color: T.text, fontSize: 13, lineHeight: 20 },
  termCard:    { backgroundColor: T.bg, borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: T.border },
  termHeader:  { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 6 },
  termIconWrap:{ width: 26, height: 26, borderRadius: 8, backgroundColor: `${ACCENT}18`, justifyContent: "center", alignItems: "center" },
  termTitle:   { color: T.text, fontSize: 13, fontWeight: "900", flex: 1 },
  termBody:    { color: T.textMuted, fontSize: 12, lineHeight: 19 },
  finalNote:   { backgroundColor: T.surface, borderRadius: 12, padding: 14, marginTop: 4, marginBottom: 16, borderWidth: 1, borderColor: T.border },
  finalNoteText:{ color: T.textMuted, fontSize: 12, lineHeight: 18, fontStyle: "italic" },
  scrollHint:  { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 6 },
  scrollHintText:{ color: T.textMuted, fontSize: 12 },
  btnRow:      { flexDirection: "row", gap: 12, padding: 20, paddingTop: 12, borderTopWidth: 0.5, borderTopColor: T.border },
  declineBtn:  { flex: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center", borderWidth: 1, borderColor: T.border },
  declineBtnText:{ color: T.textMuted, fontWeight: "700", fontSize: 14 },
  acceptBtn:   { flex: 2, flexDirection: "row", backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  acceptBtnDisabled:{ opacity: 0.35 },
  acceptBtnText:{ color: "#0D1117", fontWeight: "900", fontSize: 14 },
});