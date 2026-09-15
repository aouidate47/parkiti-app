// ─────────────────────────────────────────────
//  LOCATION PICKER — modal component
//  Full-screen map used to pick a parking lot's
//  exact position. Rendered INSIDE GuardSetupScreen
//  as a RN <Modal>, so it never depends on the
//  navigation stack — just local state + props:
//    visible, initialCoords, initialAddress,
//    onConfirm(coords, address), onClose()
// ─────────────────────────────────────────────

import React, { useState, useRef, useEffect } from "react";
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Keyboard,
  Platform, StatusBar, Modal, Image,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import MapView, { Marker } from "react-native-maps";
import * as Location from "expo-location";
import { ACCENT, useTheme } from "../config/theme";
const PIN_GREEN = require("../assets/pincolors/greencolor.png");

// ── Morocco bounding box ────────────────────
// Nationwide scope, same box as GuardSetupScreen's MOROCCO_BOUNDS —
// keep these two in sync if either one ever changes.
const MB = { minLat: 27.66, maxLat: 35.93, minLon: -13.20, maxLon: -0.99 };
const insideMorocco = (lat, lon) =>
  lat >= MB.minLat && lat <= MB.maxLat && lon >= MB.minLon && lon <= MB.maxLon;

// FIX (Nominatim policy): real contact required, same as GuardSetupScreen/DriverMapScreen.
const NOMINATIM_USER_AGENT = "Parkiti/1.0 (contact: contact@parkiti.app)";

const DEFAULT_REGION = {
  latitude: 31.6295, longitude: -7.9811,
  latitudeDelta: 0.025, longitudeDelta: 0.025,
};

export default function LocationPickerScreen({ visible, initialCoords, initialAddress, onConfirm, onClose }) {
  const T = useTheme();
  const s = makeStyles(T);
  const mapRef = useRef(null);

  const [markerCoords, setMarkerCoords] = useState(initialCoords || null);
  const [address,      setAddress]      = useState(initialAddress || "");
  const [mapRegion,    setMapRegion]    = useState(
    initialCoords
      ? { ...initialCoords, latitudeDelta: 0.006, longitudeDelta: 0.006 }
      : DEFAULT_REGION
  );
  const [locating, setLocating] = useState(false);
  const [reverseLoading, setReverseLoading] = useState(false);

  // ── Search ──
  const [query,           setQuery]           = useState("");
  const [suggestions,     setSuggestions]     = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [searchLoading,   setSearchLoading]   = useState(false);
  const debounceRef = useRef(null);
  const reverseDebounceRef = useRef(null);

  // ── Re-sync local state every time the modal opens ──
  useEffect(() => {
    if (!visible) return;
    setMarkerCoords(initialCoords || null);
    setAddress(initialAddress || "");
    setQuery("");
    setSuggestions([]);
    setShowSuggestions(false);
    const region = initialCoords
      ? { ...initialCoords, latitudeDelta: 0.006, longitudeDelta: 0.006 }
      : DEFAULT_REGION;
    setMapRegion(region);
    setTimeout(() => mapRef.current?.animateToRegion(region, 0), 50);
  }, [visible]);

  // ── Auto-center on GPS when opening with nothing picked yet ──
  useEffect(() => {
    if (!visible || initialCoords) return;
    (async () => {
      setLocating(true);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") return;
        const loc = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
          new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 6000)),
        ]);
        const region = { latitude: loc.coords.latitude, longitude: loc.coords.longitude, latitudeDelta: 0.012, longitudeDelta: 0.012 };
        setMapRegion(region);
        mapRef.current?.animateToRegion(region, 600);
      } catch (_) {}
      finally { setLocating(false); }
    })();
  }, [visible]);

  // ── Nominatim autocomplete ──
  // FIX (nationwide scope): was hardcoded to ", Marrakech" + a Marrakech-only
  // viewbox/filter, so searching an address in Tanger/Fès/Casablanca etc.
  // returned few or no results even though the map itself allowed placing a
  // pin there via GPS or a manual tap. Now scoped to the whole country.
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const q = query.trim();
    if (q.length < 2) { setSuggestions([]); setShowSuggestions(false); return; }
    setSearchLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const encoded = encodeURIComponent(`${q}, Maroc`);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=8&countrycodes=ma`,
          { headers: { "Accept-Language": "fr", "User-Agent": NOMINATIM_USER_AGENT } }
        );
        const data = await res.json();
        const filtered = data
          .filter((r) => {
            const lat = parseFloat(r.lat); const lon = parseFloat(r.lon);
            return insideMorocco(lat, lon);
          })
          .map((r) => ({
            label:    r.display_name.split(",")[0],
            sublabel: r.display_name.split(",").slice(1, 3).join(",").trim(),
            lat:      parseFloat(r.lat),
            lon:      parseFloat(r.lon),
          }));
        setSuggestions(filtered);
        setShowSuggestions(filtered.length > 0);
      } catch (_) { setSuggestions([]); }
      finally { setSearchLoading(false); }
    }, 350);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  // ── Reverse geocode whenever the marker settles (GPS / drag / tap) ──
  const reverseGeocode = (lat, lon) => {
    if (reverseDebounceRef.current) clearTimeout(reverseDebounceRef.current);
    setReverseLoading(true);
    reverseDebounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`,
          { headers: { "Accept-Language": "fr", "User-Agent": NOMINATIM_USER_AGENT } }
        );
        const data = await res.json();
        if (data?.display_name) {
          setAddress(data.display_name.split(",").slice(0, 3).join(", "));
        }
      } catch (_) {}
      finally { setReverseLoading(false); }
    }, 500);
  };

  const placeMarker = (coords, skipReverse) => {
    setMarkerCoords(coords);
    setShowSuggestions(false);
    if (!skipReverse) reverseGeocode(coords.latitude, coords.longitude);
  };

  const handleSuggestionPress = (item) => {
    Keyboard.dismiss();
    setQuery(item.label);
    setSuggestions([]);
    const coords = { latitude: item.lat, longitude: item.lon };
    setAddress([item.label, item.sublabel].filter(Boolean).join(", "));
    placeMarker(coords, true);
    const region = { ...coords, latitudeDelta: 0.006, longitudeDelta: 0.006 };
    setMapRegion(region);
    mapRef.current?.animateToRegion(region, 700);
  };

  const handleMapPress = (e) => placeMarker(e.nativeEvent.coordinate);
  const handleDragEnd = (e) => placeMarker(e.nativeEvent.coordinate);

  const handleGPS = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") return;
      const loc = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        new Promise((_, r) => setTimeout(() => r(new Error("timeout")), 6000)),
      ]);
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      placeMarker(coords);
      const region = { ...coords, latitudeDelta: 0.006, longitudeDelta: 0.006 };
      setMapRegion(region);
      mapRef.current?.animateToRegion(region, 600);
    } catch (_) {}
    finally { setLocating(false); }
  };

  const handleConfirm = () => {
    if (!markerCoords) return;
    onConfirm?.(markerCoords, address);
    onClose?.();
  };

  const outsideZone = markerCoords && !insideMorocco(markerCoords.latitude, markerCoords.longitude);

  return (
    <Modal visible={!!visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
    <View style={[s.flex, { backgroundColor: T.bg }]}>
      <StatusBar barStyle={T.bg === "#0D1117" || T.bg === "#000000" ? "light-content" : "dark-content"} />

      {/* ── Map (fills screen) ── */}
      <MapView
        ref={mapRef}
        style={s.map}
        initialRegion={mapRegion}
        onPress={handleMapPress}
        showsUserLocation
        showsMyLocationButton={false}
        showsCompass
        rotateEnabled
      >
        {markerCoords && (
          <Marker
            coordinate={markerCoords}
            draggable
            onDragEnd={handleDragEnd}
            anchor={{ x: 0.5, y: 1 }}
          >
            <Image source={PIN_GREEN} style={s.pickerPinImage} resizeMode="contain" />
          </Marker>
        )}
      </MapView>

      {/* ── Top bar ── */}
      <View style={[s.topBar, { paddingTop: Platform.OS === "ios" ? 54 : 24 }]}>
        <TouchableOpacity
          style={[s.backBtn, { backgroundColor: T.surface, borderColor: T.border }]}
          onPress={onClose}
          activeOpacity={0.85}
        >
          <Ionicons name="arrow-back" size={19} color={T.text} />
        </TouchableOpacity>

        <View style={[s.searchRow, { backgroundColor: T.surface, borderColor: T.border }]}>
          <Ionicons name="search-outline" size={16} color={T.textMuted} />
          <TextInput
            style={[s.searchInput, { color: T.text }]}
            placeholder="Rue, quartier, ville..."
            placeholderTextColor={T.textMuted}
            value={query}
            onChangeText={(t) => { setQuery(t); setShowSuggestions(true); }}
            onFocus={() => suggestions.length > 0 && setShowSuggestions(true)}
            returnKeyType="search"
          />
          {searchLoading
            ? <ActivityIndicator size="small" color={ACCENT} />
            : query.length > 0 && (
              <TouchableOpacity onPress={() => { setQuery(""); setSuggestions([]); setShowSuggestions(false); }}>
                <Ionicons name="close-circle" size={17} color={T.textMuted} />
              </TouchableOpacity>
            )
          }
        </View>

        {showSuggestions && suggestions.length > 0 && (
          <View style={[s.suggestionsBox, { backgroundColor: T.surface, borderColor: T.border }]}>
            {suggestions.map((item, idx) => (
              <TouchableOpacity
                key={idx}
                style={[s.suggestionRow, idx < suggestions.length - 1 && { borderBottomWidth: 0.5, borderBottomColor: T.border }]}
                onPress={() => handleSuggestionPress(item)} activeOpacity={0.75}
              >
                <Ionicons name="location-outline" size={16} color={ACCENT} style={{ width: 22 }} />
                <View style={{ flex: 1 }}>
                  <Text style={[s.suggestionLabel, { color: T.text }]} numberOfLines={1}>{item.label}</Text>
                  {item.sublabel ? <Text style={[s.suggestionSub, { color: T.textMuted }]} numberOfLines={1}>{item.sublabel}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* ── Centered pin overlay hint (only before first pick) ── */}
      {!markerCoords && (
        <View style={s.centerHint} pointerEvents="none">
          <View style={[s.centerHintPill, { backgroundColor: T.surface + "F0", borderColor: T.border }]}>
            <Ionicons name="hand-left-outline" size={14} color={T.textMuted} style={{ marginRight: 6 }} />
            <Text style={[s.centerHintText, { color: T.textMuted }]}>Touchez la carte pour placer votre parking</Text>
          </View>
        </View>
      )}

      {/* ── GPS button ── */}
      <TouchableOpacity
        style={[s.gpsBtn, { backgroundColor: T.surface, borderColor: T.border, bottom: markerCoords ? 176 : 32 }]}
        onPress={handleGPS} disabled={locating} activeOpacity={0.85}
      >
        {locating ? <ActivityIndicator size="small" color={ACCENT} /> : <Ionicons name="navigate-outline" size={19} color={ACCENT} />}
      </TouchableOpacity>

      {/* ── Bottom confirm sheet ── */}
      {markerCoords && (
        <View style={[s.bottomSheet, { backgroundColor: T.surface, borderColor: T.border }]}>
          {outsideZone && (
            <View style={s.warningRow}>
              <Ionicons name="warning-outline" size={14} color="#F0B429" />
              <Text style={s.warningText}>Cet emplacement semble en dehors du Maroc</Text>
            </View>
          )}

          <View style={s.addressRow}>
            <View style={[s.pinBadge, { backgroundColor: `${ACCENT}18` }]}>
              <Ionicons name="location" size={16} color={ACCENT} />
            </View>
            <View style={{ flex: 1 }}>
              {reverseLoading ? (
                <Text style={[s.addressText, { color: T.textMuted }]}>Recherche de l'adresse...</Text>
              ) : (
                <Text style={[s.addressText, { color: T.text }]} numberOfLines={2}>
                  {address || "Emplacement sélectionné"}
                </Text>
              )}
              <Text style={[s.coordsText, { color: T.textMuted }]}>
                {markerCoords.latitude.toFixed(5)}, {markerCoords.longitude.toFixed(5)}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={s.confirmBtn} onPress={handleConfirm} activeOpacity={0.85}>
            <Ionicons name="checkmark-circle" size={18} color="#0D1117" style={{ marginRight: 8 }} />
            <Text style={s.confirmBtnText}>Confirmer cet emplacement</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
    </Modal>
  );
}

// ─────────────────────────────────────────────
//  STYLES
// ─────────────────────────────────────────────
const makeStyles = (T) => StyleSheet.create({
  flex: { flex: 1 },
  map:  { flex: 1 },

  topBar: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16, gap: 10 },
  backBtn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, justifyContent: "center", alignItems: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 6, elevation: 5 },
  searchRow: { flexDirection: "row", alignItems: "center", borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, gap: 8, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 6, elevation: 5 },
  searchInput: { flex: 1, fontSize: 14 },
  suggestionsBox: { borderRadius: 14, borderWidth: 1, overflow: "hidden", shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 10 },
  suggestionRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  suggestionLabel: { fontSize: 13, fontWeight: "700" },
  suggestionSub: { fontSize: 11, marginTop: 2 },

  centerHint: { position: "absolute", top: "44%", left: 0, right: 0, alignItems: "center" },
  centerHintPill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20, borderWidth: 1 },

  pickerPinImage: { width: 70, height: 70 },
  centerHintText: { fontSize: 12, fontWeight: "700" },

  gpsBtn: { position: "absolute", right: 16, width: 46, height: 46, borderRadius: 23, borderWidth: 1, justifyContent: "center", alignItems: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 6 },

  bottomSheet: { position: "absolute", bottom: 0, left: 0, right: 0, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, padding: 18, paddingBottom: Platform.OS === "ios" ? 32 : 20, shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 12 },
  warningRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  warningText: { fontSize: 11, color: "#F0B429", fontWeight: "700" },
  addressRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, marginBottom: 16 },
  pinBadge: { width: 32, height: 32, borderRadius: 10, justifyContent: "center", alignItems: "center" },
  addressText: { fontSize: 14, fontWeight: "700", lineHeight: 19 },
  coordsText: { fontSize: 11, marginTop: 3 },
  confirmBtn: { flexDirection: "row", backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 16, alignItems: "center", justifyContent: "center" },
  confirmBtnText: { color: "#0D1117", fontWeight: "900", fontSize: 15 },
});