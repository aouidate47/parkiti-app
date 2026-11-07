// ─────────────────────────────────────────────
//  DRAWER MENU SCREEN -- PARKITI (FIXED)
// ─────────────────────────────────────────────

import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Animated, Dimensions, StyleSheet, Text, TextInput, TouchableOpacity,
  View, ScrollView, Modal, Easing, PanResponder,
  ActivityIndicator,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../config/firebase";
import { logoutUser, updateUserProfile } from "../services/auth";
import { uploadProfilePhoto } from "../services/firestore";
import * as ImagePicker from "expo-image-picker";
import { useTheme } from "../config/theme";
import { useT } from "../config/i18n";
import { Image } from "react-native";
import { getAvatarSource, AVATAR_IDS } from "../config/avatars";

const { width: SCREEN_WIDTH } = Dimensions.get("window");
const DRAWER_WIDTH = SCREEN_WIDTH * 0.82;

// Modal card width = screen - overlay padding (32*2) - card padding (24*2) - border (2)
// 4 avatars per row with 12px gaps
const AVATAR_GAP  = 12;
const AVATAR_SIZE = Math.min(64, Math.floor((SCREEN_WIDTH - 64 - 48 - 2 - AVATAR_GAP * 3) / 4));

// Brand lime accent — stays fixed regardless of light/dark mode
const LIME = "#C0F01F";

// `roles` controls which role sees each item.
// "saved" is driver-only — guards manage their lot from the dashboard.
const MENU_ITEMS = [
  { id: "history",       labelKey: "historyRequests",    icon: "time-outline",               roles: ["driver", "guard"] },
  { id: "saved",         labelKey: "savedPlaces",        icon: "bookmark-outline",           roles: ["driver"]          },
  { id: "wallet",        labelKey: "WalletCard",         icon: "wallet-outline",             roles: ["driver"]          },
  { id: "notifications", labelKey: "notificationsTitle", icon: "notifications-outline",      roles: ["driver", "guard"] },
  { id: "safety",        labelKey: "security",           icon: "shield-outline",             roles: ["driver", "guard"] },
  { id: "settings",      labelKey: "settings",           icon: "settings-outline",           roles: ["driver", "guard"] },
  { id: "help",          labelKey: "help",               icon: "information-circle-outline", roles: ["driver", "guard"] },
  { id: "support",       labelKey: "support",            icon: "chatbubble-outline",         roles: ["driver", "guard"] },
];

const StarRating = ({ rating, count, theme }) => (
  <View style={styles(theme).starsRow}>
    {[1, 2, 3, 4, 5].map((star) => (
      <Ionicons
        key={star}
        name={star <= Math.floor(rating) ? "star" : "star-outline"}
        size={14}
        color={star <= Math.floor(rating) ? "#F5A623" : theme.borderMid}
      />
    ))}
    <Text style={styles(theme).ratingText}> {rating.toFixed(1)} ({count})</Text>
  </View>
);

export default function DrawerMenuScreen({
  visible,
  onClose,
  navigation,
  userName     = "Utilisateur",
  userRole     = "driver",
  userStars    = 0.0,
  ratingsCount = 0,
  avatar       = null,
  onNameChange = null,
}) {

  const t = useT();
  const theme = useTheme();
  const s = useMemo(() => styles(theme), [theme]);

  const translateX     = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const dragStart      = useRef(0);

  // Always points to the latest onClose, so the PanResponder (created once)
  // never calls a stale version.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Width of the visible strip of the main screen (left of the drawer)
  const STRIP_WIDTH = SCREEN_WIDTH - DRAWER_WIDTH;
  const touchStartedOnStrip = useRef(false);

  const animateClose = () => {
    Animated.parallel([
      Animated.timing(translateX,     { toValue: DRAWER_WIDTH, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      Animated.timing(overlayOpacity, { toValue: 0,            duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
    ]).start(() => { onCloseRef.current && onCloseRef.current(); });
  };

  // ONE responder handles both:
  //  - a tap on the visible strip  -> close
  //  - a swipe to the right        -> follow finger, close if far/fast enough
  const panResponder = useRef(PanResponder.create({
    // A touch that begins on the strip is ours (no Pressable needed)
    onStartShouldSetPanResponder: (e) => e.nativeEvent.pageX < STRIP_WIDTH,
    // A rightward horizontal move anywhere (e.g. on the drawer) is ours too
    onMoveShouldSetPanResponderCapture: (_, g) =>
      g.dx > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: (e) => {
      touchStartedOnStrip.current = e.nativeEvent.pageX < STRIP_WIDTH;
      translateX.stopAnimation((v) => { dragStart.current = v; });
    },
    onPanResponderMove: (_, g) => {
      const clamped = Math.min(Math.max(dragStart.current + g.dx, 0), DRAWER_WIDTH);
      translateX.setValue(clamped);
      overlayOpacity.setValue(1 - clamped / DRAWER_WIDTH);
    },
    onPanResponderRelease: (_, g) => {
      const moved = Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10;

      // Simple tap on the strip -> close
      if (touchStartedOnStrip.current && !moved) {
        animateClose();
        return;
      }

      // Otherwise it was a swipe
      const endPos = dragStart.current + g.dx;
      const shouldClose = g.vx > 0.5 || endPos > DRAWER_WIDTH * 0.45;
      if (shouldClose) {
        animateClose();
      } else {
        Animated.parallel([
          Animated.timing(translateX,     { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(overlayOpacity, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ]).start();
      }
    },
    // If something steals the gesture, snap back to open
    onPanResponderTerminate: () => {
      Animated.parallel([
        Animated.timing(translateX,     { toValue: 0, duration: 200, useNativeDriver: true }),
        Animated.timing(overlayOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    },
  })).current;

  const [activeItem,    setActiveItem]    = useState("home");
  const [rateModal,     setRateModal]     = useState(false);
  const [selectedStars, setSelectedStars] = useState(0);
  const [submitted,     setSubmitted]     = useState(false);
  const [avatarModal,   setAvatarModal]   = useState(false);
  const [currentAvatar, setCurrentAvatar] = useState(avatar);
  const [savingAvatar,  setSavingAvatar]  = useState(false);
  const [liveRating,    setLiveRating]    = useState({
    ratingSum: 0,
    ratingCount: 0,
  });

 useEffect(() => {
  if (!visible) return; // only load while the drawer is open
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  let active = true;
  (async () => {
    try {
      const snap = await getDoc(doc(db, "publicProfiles", uid));
      if (!active) return;
      const data = snap.exists() ? snap.data() : {};
      setLiveRating({
        ratingSum: data.ratingSum || 0,
        ratingCount: data.ratingCount || 0,
      });
    } catch (e) {
      // Logging out closes the drawer and signs the user out while this read is
      // still running. That permission error is expected, so ignore it.
      if (active && auth.currentUser) {
        console.error("load drawer rating error:", e);
      }
    }
  })();

  return () => {
    active = false;
  };
}, [visible]);

  const drawerRating = Number(userStars) > 0 || Number(ratingsCount) > 0
    ? { rating: Number(userStars) || 5.0, count: Number(ratingsCount) || 0 }
    : {
        rating: liveRating.ratingCount > 0 ? (liveRating.ratingSum / liveRating.ratingCount) : 5.0,
        count: liveRating.ratingCount || 0,
      };

  // ── Editable display name (shown in the drawer, saved to users +
  //    publicProfiles via updateUserProfile) ──
  const [displayName, setDisplayName] = useState(userName);
  const [editingName, setEditingName] = useState(userName);
  const [savingName,  setSavingName]  = useState(false);

  useEffect(() => {
    setCurrentAvatar(avatar);
  }, [avatar]);

  useEffect(() => {
    setDisplayName(userName);
    setEditingName(userName);
  }, [userName]);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(translateX,     { toValue: 0,            duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.timing(overlayOpacity, { toValue: 1,            duration: 300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateX,     { toValue: DRAWER_WIDTH, duration: 260, easing: Easing.in(Easing.cubic),  useNativeDriver: true }),
        Animated.timing(overlayOpacity, { toValue: 0,            duration: 220, easing: Easing.in(Easing.cubic),  useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  // Only show menu items allowed for the current role
  const visibleMenuItems = MENU_ITEMS.filter((item) => item.roles.includes(userRole));

  const handleMenuPress = (item) => {
    setActiveItem(item.id);
    onClose();
    if      (item.id === "home")          { navigation.navigate(userRole === "guard" ? "GuardDashboard" : "DriverMap"); }
    else if (item.id === "history")       {
      navigation.navigate(
        userRole === "guard" ? "GuardDashboard" : "RequestDriverHistory",
        userRole === "guard" ? { initialTab: "Reservations" } : undefined
      );
    }
    else if (item.id === "saved")         { navigation.navigate("SavedPlaces"); }
    else if (item.id === "wallet")        { navigation.navigate("WalletCard"); }
    else if (item.id === "notifications") { navigation.navigate("Notifications"); }
    else if (item.id === "safety")        { navigation.navigate("Security"); }
    else if (item.id === "settings")      { navigation.navigate("Settings"); }
    else if (item.id === "help")          { navigation.navigate(userRole === "guard" ? "HelpGuard" : "Help"); }
    else if (item.id === "support")       { navigation.navigate("Support"); }
  };

  const handleSubmitRating = () => {
    setSubmitted(true);
    setTimeout(() => {
      setRateModal(false);
      setSubmitted(false);
      setSelectedStars(0);
    }, 1500);
  };

  const initials = displayName
    .split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 2);

  const handleSaveName = async () => {
  const trimmed = editingName.trim();
  if (!trimmed || trimmed === displayName || savingName) return;
  setSavingName(true);
  try {
    await updateUserProfile(auth.currentUser.uid, { name: trimmed });
    setDisplayName(trimmed);
    onNameChange && onNameChange(trimmed);
  } catch (e) {
    console.error("updateName error:", e);
  } finally {
    setSavingName(false);
  }
};

  const handlePickAvatar = async (id) => {
    if (savingAvatar || id === currentAvatar) { setAvatarModal(false); return; }
    setSavingAvatar(true);
    try {
      await updateUserProfile(auth.currentUser.uid, { avatar: id });
      setCurrentAvatar(id);
    } catch (e) {
      console.error("updateAvatar error:", e);
    } finally {
      setSavingAvatar(false);
      setAvatarModal(false);
    }
  };

  const handleChooseFromGallery = async () => {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled) return;
  await uploadAndSaveCustomPhoto(result.assets[0].uri);
  };

  const handleTakePhoto = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return;
    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.7,
    });
    if (result.canceled) return;
    await uploadAndSaveCustomPhoto(result.assets[0].uri);
  };

  const uploadAndSaveCustomPhoto = async (uri) => {
    setSavingAvatar(true);
    try {
      const url = await uploadProfilePhoto(auth.currentUser.uid, uri);
      await updateUserProfile(auth.currentUser.uid, { avatar: url });
      setCurrentAvatar(url);
    } catch (e) {
      console.error("uploadAndSaveCustomPhoto error:", e);
    } finally {
      setSavingAvatar(false);
      setAvatarModal(false);
    }
  };

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      {/* One root View: swipe handlers live here so a right swipe works anywhere */}
      <View
        style={{ flex: 1 }}
        {...panResponder.panHandlers}
      >

      {/* Dim background (visual only, ignores touches) */}
      <Animated.View
        pointerEvents="none"
        style={[s.overlay, { opacity: overlayOpacity }]}
      />

      {/* Drawer panel */}
      <Animated.View style={[s.drawer, { transform: [{ translateX }] }]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>

          {/* Profile */}
          <View style={s.profileSection}>
            <View style={s.avatarWrap}>
              {currentAvatar
                ? <Image source={getAvatarSource(currentAvatar)} style={s.avatarImage} />
                : <Text style={s.avatarText}>{initials}</Text>
              }
            </View>
            <View style={s.profileInfo}>
              <Text style={s.profileName}>{displayName}</Text>
              <StarRating rating={drawerRating.rating} count={drawerRating.count} theme={theme} />
            </View>
            <TouchableOpacity
              style={s.profileEditBtn}
              onPress={() => setAvatarModal(true)}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Modifier le profil"
            >
              <Ionicons name="create-outline" size={22} color={LIME} />
            </TouchableOpacity>
          </View>

          {/* Role badge */}
          <View style={s.roleBadgeRow}>
            <Ionicons
              name={userRole === "guard" ? "shield" : "car"}
              size={14}
              color={LIME}
            />
            <Text style={s.roleBadgeText}>
              {userRole === "guard" ? t.guard : t.driver}
            </Text>
          </View>

          <View style={s.divider} />

          {/* Menu items — filtered by role */}
          <View style={s.menuList}>
            {visibleMenuItems.map((item) => (
              <TouchableOpacity
                key={item.id}
                style={[s.menuRow, activeItem === item.id && s.menuRowActive]}
                onPress={() => handleMenuPress(item)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name={item.icon}
                  size={20}
                  color={activeItem === item.id ? theme.text : theme.textMuted}
                  style={s.menuIconWrap}
                />
                <Text style={[s.menuLabel, activeItem === item.id && s.menuLabelActive]}>
                  {t[item.labelKey] || item.labelKey}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={s.divider} />

          {/* Logout */}
          <TouchableOpacity
            style={s.logoutRow}
            onPress={async () => {
              onClose();
              try {
                await logoutUser();
                navigation.reset({ index: 0, routes: [{ name: "Login" }] });
              } catch (_) {}
            }}
          >
            <Ionicons name="log-out-outline" size={20} color="#dc2626" />
            <Text style={s.logoutText}>{t.logout}</Text>
          </TouchableOpacity>

        </ScrollView>
      </Animated.View>

      {/* Rate Modal */}
      <Modal visible={rateModal} transparent animationType="fade" onRequestClose={() => setRateModal(false)}>
        <View style={s.rateOverlay}>
          <View style={s.rateModal}>
            {submitted ? (
              <View style={s.thankYouRow}>
                <Ionicons name="checkmark-circle" size={28} color={LIME} />
                <Text style={s.rateThankYou}>  {t.ratingThanks}</Text>
              </View>
            ) : (
              <>
                <Text style={s.rateTitle}>{t.rateService}</Text>
                <Text style={s.rateSub}>{t.rateSub}</Text>
                <View style={s.starsRowLarge}>
                  {[1, 2, 3, 4, 5].map((st) => (
                    <TouchableOpacity key={st} onPress={() => setSelectedStars(st)}>
                      <Ionicons
                        name={st <= selectedStars ? "star" : "star-outline"}
                        size={36}
                        color={st <= selectedStars ? "#F5A623" : theme.borderMid}
                      />
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={s.rateActions}>
                  <TouchableOpacity style={s.rateCancelBtn} onPress={() => setRateModal(false)}>
                    <Text style={s.rateCancelText}>{t.cancel}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.rateSubmitBtn, !selectedStars && { opacity: 0.4 }]}
                    onPress={handleSubmitRating}
                    disabled={!selectedStars}
                  >
                    <Text style={s.rateSubmitText}>{t.send}</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Avatar + name editor modal */}
      <Modal visible={avatarModal} transparent animationType="fade" onRequestClose={() => setAvatarModal(false)}>
        <View style={s.rateOverlay}>
          <View style={s.rateModal}>

            {/* ── Close (top-right corner of the card) ── */}
            <TouchableOpacity
              style={s.avatarCloseBtn}
              onPress={() => setAvatarModal(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={18} color={theme.textMuted} />
            </TouchableOpacity>

            <Text style={s.rateTitle}>Votre profil</Text>
            <Text style={s.rateSub}>Modifiez votre nom et votre photo.</Text>

            {/* ── Live preview ── */}
            <View style={s.previewWrap}>
              <View style={s.previewRing}>
                {currentAvatar
                  ? <Image source={getAvatarSource(currentAvatar)} style={s.previewImage} />
                  : <Text style={s.previewInitials}>{initials}</Text>}
                {savingAvatar && (
                  <View style={s.previewLoading}>
                    <ActivityIndicator color={LIME} />
                  </View>
                )}
              </View>
            </View>

            {/* ── Name editor ── */}
            <View style={s.nameEditRow}>
              <TextInput
                style={s.nameInput}
                value={editingName}
                onChangeText={setEditingName}
                placeholder="Votre nom"
                placeholderTextColor={theme.textMuted}
              />
              <TouchableOpacity
                style={[
                  s.nameSaveBtn,
                  (savingName || !editingName.trim() || editingName.trim() === displayName) && { opacity: 0.4 },
                ]}
                onPress={handleSaveName}
                disabled={savingName || !editingName.trim() || editingName.trim() === displayName}
              >
                {savingName
                  ? <ActivityIndicator color="#111" size="small" />
                  : <Ionicons name="checkmark" size={18} color="#111" />
                }
              </TouchableOpacity>
            </View>

            <View style={{ height: 22 }} />

            {/* ── Avatar picker ── */}
            <Text style={s.sectionLabel}>{t.chooseAvatar ?? "Choisir un avatar"}</Text>
            <View style={s.avatarGrid}>
              {AVATAR_IDS.map((id) => {
                const selected = currentAvatar === id;
                return (
                  <TouchableOpacity
                    key={id}
                    onPress={() => handlePickAvatar(id)}
                    disabled={savingAvatar}
                    activeOpacity={0.8}
                    style={[s.avatarOption, selected && s.avatarOptionActive, savingAvatar && { opacity: 0.5 }]}
                  >
                    <Image source={getAvatarSource(id)} style={s.avatarOptionImage} />
                    {selected && (
                      <View style={s.avatarCheck}>
                        <Ionicons name="checkmark" size={11} color="#111" />
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* ── Custom photo ── */}
            <Text style={s.sectionLabel}>{t.orUsePhoto ?? "Ou utiliser votre photo"}</Text>
            <View style={s.customPhotoRow}>
              <TouchableOpacity
                style={[s.customPhotoBtn, savingAvatar && { opacity: 0.5 }]}
                onPress={handleChooseFromGallery}
                disabled={savingAvatar}
                activeOpacity={0.8}
              >
                <View style={s.customPhotoIcon}>
                  <Ionicons name="images-outline" size={18} color={LIME} />
                </View>
                <Text style={s.customPhotoBtnText}>{t.gallery}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.customPhotoBtn, savingAvatar && { opacity: 0.5 }]}
                onPress={handleTakePhoto}
                disabled={savingAvatar}
                activeOpacity={0.8}
              >
                <View style={s.customPhotoIcon}>
                  <Ionicons name="camera-outline" size={18} color={LIME} />
                </View>
                <Text style={s.customPhotoBtnText}>{t.camera}</Text>
              </TouchableOpacity>
            </View>

          </View>
        </View>
      </Modal>

      </View>

    </Modal>
  );
}

// ─────────────────────────────────────────────
//  THEME-AWARE STYLES
//  Called as styles(theme) so colors follow light/dark mode
// ─────────────────────────────────────────────
const styles = (theme) => StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.overlay,
    zIndex: 10,
  },
  drawer: {
    position: "absolute",
    top: 0, right: 0, bottom: 0,
    width: DRAWER_WIDTH,
    backgroundColor: theme.surface,
    zIndex: 20,
    paddingTop: 56,
    shadowColor: "#000",
    shadowOffset: { width: -4, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 24,
  },

  profileSection: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 20, paddingVertical: 18,
  },
  avatarWrap: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: LIME,
    justifyContent: "center", alignItems: "center", marginRight: 12,
  },
  avatarText:        { color: "#111", fontWeight: "900", fontSize: 18 },
  avatarImage:       { width: 52, height: 52, borderRadius: 26 },

  // Preview
  previewWrap:    { alignItems: "center", marginBottom: 18 },
  previewRing:    { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: LIME, padding: 3, justifyContent: "center", alignItems: "center", backgroundColor: theme.bg },
  previewImage:   { width: "100%", height: "100%", borderRadius: 45 },
  previewInitials:{ color: theme.text, fontSize: 28, fontWeight: "900" },
  previewLoading: { ...StyleSheet.absoluteFillObject, borderRadius: 48, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", alignItems: "center" },

  // Section labels
  sectionLabel: { alignSelf: "flex-start", color: theme.textMuted, fontSize: 11, fontWeight: "800", letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 10 },

  // Avatar grid
  avatarGrid:         { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: AVATAR_GAP, marginBottom: 20, width: "100%" },
  avatarOption:       { width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, borderWidth: 2.5, borderColor: "transparent", padding: 2 },
  avatarOptionActive: { borderColor: LIME },
  avatarOptionImage:  { width: "100%", height: "100%", borderRadius: AVATAR_SIZE / 2 },
  avatarCheck:        { position: "absolute", bottom: -2, right: -2, width: 20, height: 20, borderRadius: 10, backgroundColor: LIME, borderWidth: 2, borderColor: theme.surface, justifyContent: "center", alignItems: "center" },

  // Custom photo
  customPhotoRow:     { flexDirection: "row", gap: 12, width: "100%" },
  customPhotoBtn:     { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.bg },
  customPhotoIcon:    { width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(192,240,31,0.12)", justifyContent: "center", alignItems: "center" },
  customPhotoBtnText: { color: theme.text, fontWeight: "700", fontSize: 13 },

  // Close
  avatarCloseBtn: { position: "absolute", top: 12, right: 12, width: 32, height: 32, borderRadius: 16, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border, justifyContent: "center", alignItems: "center", zIndex: 5 },

  profileInfo:       { flex: 1 },
  profileName:       { color: theme.text, fontSize: 18, fontWeight: "700", marginBottom: 4 },
  profileEditBtn:    { paddingLeft: 8, justifyContent: "center", alignItems: "center" },

  // Name editor (inside the avatar/profile modal)
  nameEditRow:    { flexDirection: "row", alignItems: "center", gap: 10, width: "100%" },
  nameInput:      { flex: 1, backgroundColor: theme.bg, borderRadius: 12, borderWidth: 1, borderColor: theme.border, color: theme.text, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14 },
  nameSaveBtn:    { width: 42, height: 42, borderRadius: 12, backgroundColor: LIME, alignItems: "center", justifyContent: "center" },

  starsRow:      { flexDirection: "row", alignItems: "center", gap: 2 },
  starsRowLarge: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  ratingText:    { color: "#F5A623", fontSize: 13, fontWeight: "600", marginLeft: 4 },

  roleBadgeRow: {
    flexDirection: "row", alignItems: "center", gap: 6,
    paddingHorizontal: 20, paddingBottom: 14,
  },
  roleBadgeText: { color: LIME, fontSize: 12, fontWeight: "700" },

  divider: { height: 1, backgroundColor: theme.border, marginVertical: 6 },

  menuList:        { paddingHorizontal: 8 },
  menuRow:         { flexDirection: "row", alignItems: "center", paddingVertical: 13, paddingHorizontal: 14, borderRadius: 10, marginBottom: 2 },
  menuRowActive:   { backgroundColor: theme.lotRowActive },
  menuIconWrap:    { width: 32, textAlign: "center" },
  menuLabel:       { color: theme.textMuted, fontSize: 15.5, fontWeight: "500", marginLeft: 12 },
  menuLabelActive: { color: theme.text, fontWeight: "700" },

  logoutRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 28, paddingVertical: 16, gap: 12,
  },
  logoutText: { color: "#dc2626", fontWeight: "700", fontSize: 15 },

  rateOverlay: {
    flex: 1, backgroundColor: theme.overlay,
    justifyContent: "center", padding: 32,
  },
  rateModal: {
    backgroundColor: theme.surface, borderRadius: 24,
    padding: 24, alignItems: "center",
    borderWidth: 1, borderColor: theme.border,
  },
  thankYouRow:   { flexDirection: "row", alignItems: "center", padding: 16 },
  rateThankYou:  { color: LIME, fontSize: 16, fontWeight: "800" },
  rateTitle:     { color: theme.text, fontSize: 18, fontWeight: "800", marginBottom: 6 },
  rateSub:       { color: theme.textMuted, fontSize: 13, marginBottom: 20 },
  rateActions:   { flexDirection: "row", gap: 12, marginTop: 24, width: "100%" },
  rateCancelBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, borderWidth: 1, borderColor: theme.border, alignItems: "center" },
  rateCancelText:{ color: theme.textMuted, fontWeight: "700" },
  rateSubmitBtn: { flex: 1, borderRadius: 12, paddingVertical: 12, backgroundColor: LIME, alignItems: "center" },
  rateSubmitText:{ color: "#111", fontWeight: "800" },
});