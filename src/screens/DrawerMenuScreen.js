// ─────────────────────────────────────────────
//  DRAWER MENU SCREEN -- PARKITI
// ─────────────────────────────────────────────

import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  Animated, Dimensions, StyleSheet, Text, TextInput, TouchableOpacity,
  TouchableWithoutFeedback, View, ScrollView, Modal, Easing, PanResponder,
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

// Brand lime accent — stays fixed regardless of light/dark mode
// (matches the LIME used across the rest of the app's brand elements)
const LIME = "#C0F01F";

// `roles` controls which role sees each item.
// "saved" is driver-only — guards manage their lot from the dashboard.
const MENU_ITEMS = [
  { id: "home",          labelKey: "home",              icon: "home-outline",               roles: ["driver", "guard"] },
  { id: "history",       labelKey: "historyRequests",    icon: "time-outline",               roles: ["driver", "guard"] },
  { id: "saved",         labelKey: "savedPlaces",        icon: "bookmark-outline",           roles: ["driver"]          },
  { id: "notifications", labelKey: "notificationsTitle", icon: "notifications-outline",      roles: ["driver", "guard"] },
  { id: "safety",        labelKey: "security",          icon: "shield-outline",             roles: ["driver", "guard"] },
  { id: "settings",      labelKey: "settings",          icon: "settings-outline",           roles: ["driver", "guard"] },
  { id: "help",          labelKey: "help",              icon: "information-circle-outline", roles: ["driver", "guard"] },
  { id: "support",       labelKey: "support",           icon: "chatbubble-outline",         roles: ["driver", "guard"] },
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
  userStars    = 5.0,
  ratingsCount = 0,
  avatar       = null,
}) {
  const t = useT();
  const theme = useTheme();
  const s = useMemo(() => styles(theme), [theme]);

  const translateX     = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const dragStart = useRef(0);

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
    onPanResponderGrant: () => {
      // capture current animated value
      translateX.stopAnimation((v) => { dragStart.current = v; });
    },
    onPanResponderMove: (_, g) => {
      const proposed = dragStart.current + g.dx;
      const clamped = Math.min(Math.max(proposed, 0), DRAWER_WIDTH);
      translateX.setValue(clamped);
      overlayOpacity.setValue(1 - clamped / DRAWER_WIDTH);
    },
    onPanResponderRelease: (_, g) => {
      const endPos = dragStart.current + g.dx;
      const shouldClose = g.vx > 0.5 || endPos > DRAWER_WIDTH * 0.45;
      if (shouldClose) {
        Animated.parallel([
          Animated.timing(translateX,     { toValue: DRAWER_WIDTH, duration: 220, easing: Easing.in(Easing.cubic),  useNativeDriver: true }),
          Animated.timing(overlayOpacity, { toValue: 0,            duration: 220, easing: Easing.in(Easing.cubic),  useNativeDriver: true }),
        ]).start(() => onClose && onClose());
      } else {
        Animated.parallel([
          Animated.timing(translateX,     { toValue: 0,            duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(overlayOpacity, { toValue: 1,            duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        ]).start();
      }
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
  if (!visible) return;                 // only load while the drawer is open
  const uid = auth.currentUser?.uid;
  if (!uid) return;

  let active = true;
  (async () => {
    try {
      const snap = await getDoc(doc(db, "publicProfiles", uid));
      if (!active || !snap.exists()) return;
      const data = snap.data();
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

  return () => { active = false; };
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
    // Use a smooth timing animation (ease-out) for a more pleasant drawer slide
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
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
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

      {/* Overlay */}
      <TouchableWithoutFeedback onPress={onClose}>
        <Animated.View style={[s.overlay, { opacity: overlayOpacity }]} />
      </TouchableWithoutFeedback>

      {/* Drawer panel */}
      <Animated.View
        style={[s.drawer, { transform: [{ translateX }] }]}
        {...panResponder.panHandlers}
      >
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
            <TouchableOpacity style={s.profileArrow} onPress={() => setAvatarModal(true)}>
              <Ionicons name="chevron-forward" size={22} color={theme.textMuted} />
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

          {/* dev-only section removed */}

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
            <Text style={s.rateTitle}>Votre profil</Text>
            <Text style={s.rateSub}>Modifiez votre nom et votre photo.</Text>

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

            <View style={{ height: 18 }} />

            {/* ── Avatar picker ── */}
            <View style={s.avatarGrid}>
              {AVATAR_IDS.map((id) => (
                <TouchableOpacity
                  key={id}
                  onPress={() => handlePickAvatar(id)}
                  disabled={savingAvatar}
                  style={[s.avatarOption, currentAvatar === id && s.avatarOptionActive]}
                >
                  <Image source={getAvatarSource(id)} style={s.avatarOptionImage} />
                </TouchableOpacity>
              ))}
            </View>
            <View style={s.customPhotoRow}>
              <TouchableOpacity style={s.customPhotoBtn} onPress={handleChooseFromGallery} disabled={savingAvatar}>
                <Ionicons name="images-outline" size={18} color={theme.text} />
                <Text style={s.customPhotoBtnText}>{t.gallery}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.customPhotoBtn} onPress={handleTakePhoto} disabled={savingAvatar}>
                <Ionicons name="camera-outline" size={18} color={theme.text} />
                <Text style={s.customPhotoBtnText}>{t.camera}</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={s.avatarCloseBtn} onPress={() => setAvatarModal(false)}>
              <Ionicons name="close" size={20} color={theme.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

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
  avatarGrid:        { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 14, marginBottom: 20 },
  avatarOption:      { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: "transparent", overflow: "hidden" },
  avatarOptionActive:{ borderColor: LIME },
  avatarOptionImage: { width: "100%", height: "100%" },
  customPhotoRow:    { flexDirection: "row", gap: 12, width: "100%", marginBottom: 16 },
  customPhotoBtn:    { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 12, borderWidth: 1, borderColor: theme.border },
  customPhotoBtnText:{ color: theme.text, fontWeight: "700", fontSize: 13 },
  avatarCloseBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: theme.border, justifyContent: "center", alignItems: "center" },
  profileInfo:       { flex: 1 },
  profileName:       { color: theme.text, fontSize: 18, fontWeight: "700", marginBottom: 4 },
  profileArrow:      { paddingLeft: 8 },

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

  devSection: { marginHorizontal: 16, marginTop: 8, gap: 8 },
  devLabel:   { color: theme.textMuted, fontSize: 10, fontWeight: "800", letterSpacing: 1.5, marginBottom: 4 },
  devBtn:     { padding: 12, borderRadius: 8, alignItems: "center" },
  devBtnText: { fontWeight: "800", color: "#111", fontSize: 13 },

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