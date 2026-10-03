// ─────────────────────────────────────────────
//  DRIVER MAP SCREEN — PARKITI 
// ─────────────────────────────────────────────

import React, { useState, useEffect, useRef, useCallback, useMemo  } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, Alert,
  ActivityIndicator, ScrollView, TextInput,
  TouchableWithoutFeedback, Keyboard, Modal,
  Animated, PanResponder, Dimensions, Linking, Platform,
  Image,
} from "react-native";

import MapView, { Marker, Polyline, UrlTile } from "react-native-maps";
import Svg, { Rect, Ellipse, Defs, LinearGradient, Stop } from "react-native-svg";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { createAudioPlayer } from "expo-audio";
import { createLocationTracker } from "../services/locationTracking";
import { Ionicons } from "@expo/vector-icons";
import { subscribeToParkingLots, sendNotification, confirmCashPayment, cancelReservation, disputeCashPayment } from "../services/firestore";
import { pushLiveLocation, clearLiveLocation } from "../services/liveLocation";
import { askClaude } from "../services/claudeService";
import { ACCENT, useTheme, COLORS } from "../config/theme";
import AsyncStorage from "@react-native-async-storage/async-storage";
import QRCode from "react-native-qrcode-svg";
import DrawerMenuScreen from "./DrawerMenuScreen";
import { onAuthStateChanged } from "firebase/auth";
import { getUserProfile } from "../services/auth";
import { auth, db } from "../config/firebase";
import { useT } from "../config/i18n";
import {
  collection, query, where, getDocs, addDoc, deleteDoc, doc,
  serverTimestamp, getDoc, onSnapshot, updateDoc, arrayUnion,
  setDoc,
} from "firebase/firestore";

const OSRM_SERVER_URL            = "https://router.project-osrm.org";
const OFF_ROUTE_THRESHOLD_METERS = 50;
const ARRIVAL_WALK_THRESHOLD_M   = 80; 

const MOROCCO_BOUNDS = {
  minLat: 27.66, maxLat: 35.93,
  minLon: -13.20, maxLon: -0.99,
};

const SCREEN_HEIGHT      = Dimensions.get("window").height;
const SHEET_COLLAPSED    = SCREEN_HEIGHT * 0.18;
const SHEET_DEFAULT      = SCREEN_HEIGHT * 0.52;
const SHEET_EXPANDED     = SCREEN_HEIGHT * 0.92;
const TOP_OVERLAY_HEIGHT = 110;

// Storage keys
const CACHE_KEY_LOTS = "cachedParkingLots";

const NOMINATIM_MIN_INTERVAL_MS = 1100;
let lastNominatimCallAt = 0;
const throttledNominatimFetch = async (url, options) => {
  const now = Date.now();
  const wait = Math.max(0, NOMINATIM_MIN_INTERVAL_MS - (now - lastNominatimCallAt));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastNominatimCallAt = Date.now();
  return fetch(url, options);
};
// FIX (security/policy): real contact required by Nominatim's usage policy —
// a fake email risks Anthropic/Parkiti traffic being silently rate-limited or blocked.
const NOMINATIM_USER_AGENT = "Parkiti/1.0 (contact: contact@parkiti.app)";

// FIX (reliability): fetch() has no built-in timeout. Without this, a hung
// Nominatim/OSRM server would leave aiSearching/loadingLocation spinners stuck
// forever with no user-facing recovery. Promise.race enforces a hard deadline —
// same pattern already used in requestLocation() below.
const withTimeout = (promise, ms, label = "request") =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`${label}_timeout`)), ms)),
  ]);

const insideMorocco = (lat, lon) =>
  lat >= MOROCCO_BOUNDS.minLat && lat <= MOROCCO_BOUNDS.maxLat &&
  lon >= MOROCCO_BOUNDS.minLon && lon <= MOROCCO_BOUNDS.maxLon;

const getAvailabilityColor = (available, capacity) => {
  const total = Math.max(capacity || 1, 1);
  if (available === 0 || available === 1) return "#ef4444";
  const ratio = available / total;
  if (ratio > 0.6) return ACCENT;
  if (ratio >= 0.3) return "#f59e0b";
  return "#ef4444";
};

// ── Map pin images (green/yellow/red), same thresholds as getAvailabilityColor
const PIN_GREEN  = require("../assets/pincolors/greencolor.png");
const PIN_YELLOW = require("../assets/pincolors/yellowcolor.png");
const PIN_RED    = require("../assets/pincolors/redcolor.png");
const PIN_BLACK  = require("../assets/pincolors/blackcolor.png");

const getAvailabilityPin = (available, capacity) => {
  const total = Math.max(capacity || 1, 1);
  if (available === 0 || available === 1) return PIN_RED;
  const ratio = available / total;
  if (ratio > 0.6) return PIN_GREEN;
  if (ratio >= 0.3) return PIN_YELLOW;
  return PIN_RED;
};

const decodePolyline = (encoded) => {
  const points = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let result = 0, shift = 0, byte = null;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0; shift = 0;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
};

const haversineDistance = (a, b) => {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const c = sinLat * sinLat + Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * sinLon * sinLon;
  return R * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
};

const distanceFromRoute = (point, routeCoords) => {
  if (!routeCoords.length) return Infinity;
  return Math.min(...routeCoords.map((c) => haversineDistance(point, c)));
};

const getTarifLabel = (lot) => {
  if (lot.pricing?.pricePerHour != null) return `${lot.pricing.pricePerHour} DH/h`; // current schema — confirmed field: pricing.pricePerHour
  if (lot.pricePerHour != null)          return `${lot.pricePerHour} DH/h`;         // fallback if ever saved flat/top-level
  if (lot.pricing?.["1h"])               return `${lot.pricing["1h"]} DH/h`;        // legacy schema, kept for old lots not yet re-saved
  if (lot.tarif)                         return `${lot.tarif} DH/h`;                // older legacy field
  return "15 DH/h"; // only used if a lot genuinely has no price set anywhere
};

const getClosedPriceLabel = (lot) => {
  const price = lot.pricing?.pricePerHour ?? lot.pricePerHour ?? lot.pricing?.["1h"] ?? lot.tarif ?? 15;
  return `${price} DH/h`;
};

const getLotPriceValue = (lot) => lot.pricing?.pricePerHour ?? lot.pricePerHour ?? lot.pricing?.["1h"] ?? lot.tarif ?? 15;

const formatTravelTime = (minutes) => {
  if (minutes == null) return "";
  const roundedMinutes = Math.max(0, Math.round(Number(minutes)));
  const hours = Math.floor(roundedMinutes / 60);
  const remainingMinutes = roundedMinutes % 60;
  if (hours === 0) return `${roundedMinutes} min`;
  if (remainingMinutes === 0) return `${hours}h`;
  return `${hours}h${remainingMinutes}`;
};

const formatTravelTimeSpeech = (minutes) => {
  const roundedMinutes = Math.max(0, Math.round(Number(minutes)));
  const hours = Math.floor(roundedMinutes / 60);
  const remainingMinutes = roundedMinutes % 60;
  if (hours === 0) return `${roundedMinutes} minutes`;
  if (remainingMinutes === 0) return `${hours} ${hours === 1 ? "heure" : "heures"}`;
  return `${hours} ${hours === 1 ? "heure" : "heures"} et ${remainingMinutes} minutes`;
};

const fallbackLots = [
  { id: "central-a",  name: "Parking Central Zone A",  available: 0,  capacity: 20, latitude: 31.6295, longitude: -7.9811, isOnline: true,  pricing: { "1h": 10 } },
  { id: "medina-c",   name: "Parking Medina Zone C",   available: 3,  capacity: 20, latitude: 31.6320, longitude: -7.9880, isOnline: true,  pricing: { "1h": 15 } },
  { id: "izdihar-s",  name: "Parking Izdihar Zone S",  available: 14, capacity: 20, latitude: 31.6350, longitude: -7.9790, isOnline: true,  pricing: { "1h": 12 } },
  { id: "dawdiat-q",  name: "Parking Dawdiat Zone Q",  available: 9,  capacity: 20, latitude: 31.6364, longitude: -7.9818, isOnline: false, pricing: { "1h": 8  } },
  { id: "charaf-r",   name: "Parking Charaf Zone R",   available: 1,  capacity: 20, latitude: 31.6318, longitude: -7.9821, isOnline: true,  pricing: { "1h": 20 } },
];

// ── FIX #1: Dark tile style for Google Maps (Night Mode, trimmed).
const DARK_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#1d2c31" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#1d2c31" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8ec3b9" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#1a3646" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#283d3b" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#6f9ba5" }] },
  { featureType: "poi.park", elementType: "geometry.fill", stylers: [{ color: "#023e58" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#304a4f" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#98a5a6" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#2c4048" }] },
  { featureType: "road.highway", elementType: "labels.text.fill", stylers: [{ color: "#b0d5db" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#1e353a" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0e1f26" }] },
  { featureType: "water", elementType: "labels.text.fill", stylers: [{ color: "#4b6d7c" }] },
];

// ── CUSTOM CAR MARKER
const CarIcon = React.memo(() => (
  <Svg width={34} height={52} viewBox="0 0 36 54">
    <Defs>
      <LinearGradient id="carBody" x1="0" y1="0" x2="1" y2="0">
        <Stop offset="0" stopColor="#5FCB16" stopOpacity="1" />
        <Stop offset="0.5" stopColor={ACCENT} stopOpacity="1" />
        <Stop offset="1" stopColor="#5FCB16" stopOpacity="1" />
      </LinearGradient>
    </Defs>
    <Ellipse cx="18" cy="49" rx="11" ry="4" fill="#000000" opacity="0.28" />
    <Rect x="6" y="5" width="24" height="40" rx="10" fill="url(#carBody)" stroke="#0D1117" strokeWidth="1.5" />
    <Rect x="10" y="9" width="16" height="10" rx="4" fill="#0D1117" opacity="0.55" />
    <Rect x="11" y="31" width="14" height="8" rx="3" fill="#0D1117" opacity="0.4" />
    <Rect x="8" y="6" width="4" height="2.5" rx="1" fill="#ffffff" opacity="0.9" />
    <Rect x="24" y="6" width="4" height="2.5" rx="1" fill="#ffffff" opacity="0.9" />
  </Svg>
));

// ─────────────────────────────────────────────
//  MAIN COMPONENT
// ─────────────────────────────────────────────
export default function DriverMapScreen({ navigation, route }) {
  const T = useTheme();
  const s = makeStyles(T);
  const isDarkTheme = T.isDark ?? false;
  const t = useT();

  const [userLocation, setUserLocation]               = useState(null);
  const [searchQuery, setSearchQuery]                 = useState("");
  const [parkingLots, setParkingLots]                 = useState([]);
  const [selectedLot, setSelectedLot]                 = useState(null);
  const [routeCoords, setRouteCoords]                 = useState([]);
  const [loadingLocation, setLoadingLocation]         = useState(true);
  const [routeError, setRouteError]                   = useState(null);
  const [lotsSource, setLotsSource]                   = useState("loading");
  const [isNavigating, setIsNavigating]               = useState(false);
  const [distance, setDistance]                       = useState(null);
  const [duration, setDuration]                       = useState(null);
  const [minutesLeft, setMinutesLeft]                 = useState(null);
  const [isRerouting, setIsRerouting]                 = useState(false);
  const [aiSearching, setAiSearching]                 = useState(false);
  const [recommendedLotId, setRecommendedLotId]       = useState(null);
  const [darijaMode, setDarijaMode]                   = useState(false);
  const [drawerVisible, setDrawerVisible]             = useState(false);
  const [adWatched, setAdWatched]                     = useState(true);
  const [activeReservationId, setActiveReservationId] = useState(null);
  const [reservationExpiresAt, setReservationExpiresAt] = useState(null); 
  const [awaitingCashConfirm, setAwaitingCashConfirm] = useState(false);
  const [userHeading, setUserHeading]                 = useState(0);
  const [suggestions, setSuggestions]                 = useState([]);
  const [showSuggestions, setShowSuggestions]         = useState(false);
  const suggestDebounceRef                            = useRef(null);
  const [hasReservation, setHasReservation]           = useState(false);
  const [lastTicket, setLastTicket]                   = useState(null);
  const [ticketVisible, setTicketVisible]             = useState(false);
  const [hasArrived, setHasArrived]                   = useState(false);
  const [ratingVisible, setRatingVisible]             = useState(false);
  const [ratingStars, setRatingStars]                 = useState(0);
  const [ratingSending, setRatingSending]             = useState(false);
  const [arrivalInfo, setArrivalInfo]                 = useState(null); // { reservationId, guardId, lotName }
  const [destinationLabel, setDestinationLabel]       = useState(null);
  const [destinationCoords, setDestinationCoords]     = useState(null); 
  const [walkingInfo, setWalkingInfo]                 = useState(null); 
  const [savedLotIds, setSavedLotIds]                 = useState(new Set());
  const [userAvatar, setUserAvatar]                   = useState(null);
  const [toastMessage, setToastMessage]               = useState(null);
  const toastTimeoutRef                               = useRef(null);
  const toastAnim                                     = useRef(new Animated.Value(0)).current;

  const [locationPermissionDenied, setLocationPermissionDenied] = useState(false);

  const [sortBy, setSortBy]     = useState("distance");
  const [openOnly, setOpenOnly] = useState(false);

  const [isFollowingCamera, setIsFollowingCamera]     = useState(true);
  const isFollowingCameraRef                          = useRef(true);

  const pendingSearchRef     = useRef(null);
  const mapRef               = useRef(null);
  const userLocationRef      = useRef(null);
  const userHeadingRef       = useRef(0); 
  const watcherRef           = useRef(null);
  const locationTrackerRef   = useRef(null);
  const navigationRequestRef = useRef(0);
  const routeRequestRef      = useRef(0);
  const mountedRef           = useRef(true);
  const headingWatcherRef    = useRef(null);
  const navigationLotRef     = useRef(null);
  const routeCoordsRef       = useRef([]);
  const minutesLeftRef       = useRef(null);
  const lastSpokenMinute     = useRef(null);
  const offRouteWarningRef   = useRef(false);
  const soundRef             = useRef(null);
  const destinationCoordsRef = useRef(null); 
  const liveArrivedRef       = useRef(false);
  const traveledPathRef      = useRef([]); 
  const [traveledPath, setTraveledPath] = useState([]);
  const sheetHeight          = useRef(new Animated.Value(SHEET_DEFAULT)).current;
  const sheetHeightValueRef    = useRef(SHEET_DEFAULT);
  const sheetSnapIndexRef      = useRef(1);
  const dragStartHeightRef     = useRef(SHEET_DEFAULT);
  const SNAP_POINTS            = [SHEET_COLLAPSED, SHEET_DEFAULT, SHEET_EXPANDED];
  const activeReservationIdRef = useRef(null);

  useEffect(() => { activeReservationIdRef.current = activeReservationId; }, [activeReservationId]);
  useEffect(() => { setHasArrived(false); }, [activeReservationId]);
  useEffect(() => {
    const id = sheetHeight.addListener(({ value }) => { sheetHeightValueRef.current = value; });
    return () => sheetHeight.removeListener(id);
  }, []);

  const centerOnLotAboveSheet = useCallback((lot, sheetH) => {
    if (!lot) return;
    const latitudeDelta  = 0.008;
    const longitudeDelta = 0.008;
    const visibleTop     = TOP_OVERLAY_HEIGHT;
    const visibleBottom  = SCREEN_HEIGHT - sheetH;
    const visibleCenterY = (visibleTop + visibleBottom) / 2;
    const trueCenterY    = SCREEN_HEIGHT / 2;
    const centerLat = lot.latitude - ((trueCenterY - visibleCenterY) * latitudeDelta) / SCREEN_HEIGHT;
    mapRef.current?.animateToRegion({ latitude: centerLat, longitude: lot.longitude, latitudeDelta, longitudeDelta }, 600);
  }, []);

  const snapToIndex = useCallback((index) => {
    const clampedIndex = Math.max(0, Math.min(SNAP_POINTS.length - 1, index));
    sheetSnapIndexRef.current = clampedIndex;
    const target = SNAP_POINTS[clampedIndex];
    Animated.spring(sheetHeight, { toValue: target, useNativeDriver: false, bounciness: 2, speed: 16 }).start(() => {
      if (selectedLot) centerOnLotAboveSheet(selectedLot, target);
    });
  }, [sheetHeight, selectedLot, centerOnLotAboveSheet]);

  const sheetPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 4,
      onPanResponderGrant: () => { dragStartHeightRef.current = sheetHeightValueRef.current; },
      onPanResponderMove: (_, gesture) => {
        const next = dragStartHeightRef.current - gesture.dy;
        sheetHeight.setValue(Math.max(SHEET_COLLAPSED * 0.7, Math.min(SHEET_EXPANDED + 20, next)));
      },
      onPanResponderRelease: (_, gesture) => {
        const draggedUpDistance = -gesture.dy;
        const velocity = -gesture.vy;
        const currentIndex = sheetSnapIndexRef.current;
        if (velocity > 0.6)  { snapToIndex(currentIndex + 1); return; }
        if (velocity < -0.6) { snapToIndex(currentIndex - 1); return; }
        if (draggedUpDistance > 60)  { snapToIndex(currentIndex + 1); return; }
        if (draggedUpDistance < -60) { snapToIndex(currentIndex - 1); return; }
        snapToIndex(currentIndex);
      },
    })
  ).current;

  const driverId   = route?.params?.driverId;
  const driverName = route?.params?.driverName;
  const lots       = useMemo( () => (parkingLots.length ? parkingLots : (lotsSource === "demo" ? fallbackLots : [])), [parkingLots, lotsSource] );
  const activeLot  = selectedLot || lots.find((l) => l.isOnline !== false) || lots[0];

  useEffect(() => { if (!isNavigating) snapToIndex(1); }, [recommendedLotId]);

  const showToast = useCallback((message) => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setToastMessage(message);
    Animated.sequence([
      Animated.timing(toastAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(1600),
      Animated.timing(toastAnim, { toValue: 0, duration: 250, useNativeDriver: true }),
    ]).start(() => setToastMessage(null));
  }, [toastAnim]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) return;
      try {
        const profile = await getUserProfile(user.uid);
        if (profile?.avatar) setUserAvatar(profile.avatar);
      } catch (e) { console.error("loadAvatar error:", e); }
      try {
        const q = query(collection(db, "savedPlaces"), where("uid", "==", user.uid));
        const snap = await getDocs(q);
        setSavedLotIds(new Set(snap.docs.map((d) => d.data().lotId).filter(Boolean)));
      } catch (e) { console.error("loadSavedLots error:", e); }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (!user) { setActiveReservationId(null); setHasReservation(false); return; }
      try {
        const pendingQ = query(
          collection(db, "reservations"),
          where("driverId", "==", user.uid),
          where("status", "==", "pending")
        );
        const awaitingQ = query(
          collection(db, "reservations"),
          where("driverId", "==", user.uid),
          where("status", "==", "awaiting_driver_confirmation")
        );
        const [pendingSnap, awaitingSnap] = await Promise.all([getDocs(pendingQ), getDocs(awaitingQ)]);
        const activeDoc = awaitingSnap.docs[0] || pendingSnap.docs[0];
        if (activeDoc) {
          setActiveReservationId(activeDoc.id);
          setHasReservation(true);
        }
      } catch (e) {
        console.error("restoreActiveReservation error:", e?.code, e?.message);
      }
    });
    return () => unsubAuth();
  }, []);

  const handleLongPressLot = useCallback(async (lot) => {
    const uid = auth.currentUser?.uid;
    if (!uid) { Alert.alert(t.notLoggedIn, t.mustBeLoggedInSave); return; }
    const alreadySaved = savedLotIds.has(lot.id);
    try {
      if (alreadySaved) {
        const q = query(collection(db, "savedPlaces"), where("uid", "==", uid), where("lotId", "==", lot.id));
        const snap = await getDocs(q);
        await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, "savedPlaces", d.id))));
        setSavedLotIds((prev) => { const next = new Set(prev); next.delete(lot.id); return next; });
        showToast(t.removedFromSaved);
      } else {
        await addDoc(collection(db, "savedPlaces"), {
          uid, lotId: lot.id, name: lot.name || t.parking,
          lat: lot.latitude, lng: lot.longitude,
          available: lot.available ?? null, capacity: lot.capacity ?? null,
          isOnline: lot.isOnline !== false, tarif: lot.tarif ?? null,
          pricing: lot.pricing ?? null, createdAt: serverTimestamp(),
        });
        setSavedLotIds((prev) => { const next = new Set(prev); next.add(lot.id); return next; });
        showToast(t.lotSaved);
      }
    } catch (err) {
      console.error("handleLongPressLot error:", err?.code, err?.message);
      Alert.alert(t.error, `${err?.code || "?"}: ${err?.message || t.error}`);
    }
  }, [savedLotIds, showToast, t]);

  useEffect(() => {
    if (suggestDebounceRef.current) clearTimeout(suggestDebounceRef.current);
    const q = searchQuery.trim();
    if (q.length < 2) {
    if (suggestions.length > 0) setSuggestions([]);
    if (showSuggestions) setShowSuggestions(false);
     return;
   }
    const lotMatches = lots
      .filter((l) => (l.name || "").toLowerCase().includes(q.toLowerCase()))
      .map((l) => ({ type: "lot", label: l.name || t.parking, sublabel: t.parking, lot: l }));
    suggestDebounceRef.current = setTimeout(async () => {
      try {
        const encoded = encodeURIComponent(`${q}, Maroc`);
        const res = await withTimeout(
          throttledNominatimFetch(
            `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=5&countrycodes=ma`,
            { headers: { "Accept-Language": "fr", "User-Agent": NOMINATIM_USER_AGENT } }
          ),
          6000,
          "nominatim"
        );
        const data = await res.json();
        const placeSuggestions = data
          .filter((r) => insideMorocco(parseFloat(r.lat), parseFloat(r.lon)))
          .map((r) => ({
            type: "place",
            label: r.display_name.split(",")[0],
            sublabel: r.display_name.split(",").slice(1, 3).join(",").trim(),
            lat: parseFloat(r.lat), lon: parseFloat(r.lon),
          }));
        const combined = [...lotMatches, ...placeSuggestions];
        setSuggestions(combined);
        setShowSuggestions(combined.length > 0);
      } catch {
        setSuggestions(lotMatches);
        setShowSuggestions(lotMatches.length > 0);
      }
    }, 350);
    return () => clearTimeout(suggestDebounceRef.current);
  }, [searchQuery, lots]);

  const handleSuggestionPress = useCallback((item) => {
    Keyboard.dismiss(); setShowSuggestions(false); setSuggestions([]); setSearchQuery(""); setRecommendedLotId(null);
    if (item.type === "lot") { handleSelectLot(item.lot); setDestinationCoords(null); destinationCoordsRef.current = null; return; }
    const place = { latitude: item.lat, longitude: item.lon };
    setDestinationLabel(item.label);
    setDestinationCoords(place); destinationCoordsRef.current = place;
    const closest = lots.filter((l) => l.isOnline !== false)
      .sort((a, b) => haversineDistance(place, a) - haversineDistance(place, b))[0];
    if (closest) { setSelectedLot(closest); setRecommendedLotId(closest.id); centerOnLotAboveSheet(closest, sheetHeightValueRef.current); }
    else mapRef.current?.animateToRegion({ ...place, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 800);
  }, [lots, centerOnLotAboveSheet]);

  const handleAiSearch = async () => {
    if (!searchQuery.trim() || aiSearching) return;
    Keyboard.dismiss(); setShowSuggestions(false); setSuggestions([]);
    const directMatch = lots.find((l) => (l.name || "").toLowerCase().includes(searchQuery.toLowerCase()));
    if (directMatch) { handleSelectLot(directMatch); setDestinationCoords(null); destinationCoordsRef.current = null; setSearchQuery(""); return; }
    setAiSearching(true);
    try {
      const encoded = encodeURIComponent(`${searchQuery}, Maroc`);
      const res = await withTimeout(
        throttledNominatimFetch(
          `https://nominatim.openstreetmap.org/search?q=${encoded}&format=json&limit=1&countrycodes=ma`,
          { headers: { "Accept-Language": "fr", "User-Agent": NOMINATIM_USER_AGENT } }
        ),
        6000,
        "nominatim"
      );
      const results = await res.json();
      if (results.length > 0) {
        const lat = parseFloat(results[0].lat);
        const lon = parseFloat(results[0].lon);
        if (!insideMorocco(lat, lon)) throw new Error("outside");
        const place = { latitude: lat, longitude: lon };
        setDestinationLabel(searchQuery);
        setDestinationCoords(place); destinationCoordsRef.current = place; 
        const closest = lots.filter((l) => l.isOnline !== false)
          .sort((a, b) => haversineDistance(place, a) - haversineDistance(place, b))[0];
        if (closest) { setSelectedLot(closest); setRecommendedLotId(closest.id); centerOnLotAboveSheet(closest, sheetHeightValueRef.current); }
        else mapRef.current?.animateToRegion({ ...place, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 800);
      } else {
        pendingSearchRef.current = searchQuery;
        navigation.navigate("AdScreen", { nextScreen: "DriverMap", params: { pendingSearch: searchQuery, driverId, driverName } });
      }
    } catch { Alert.alert(t.notFound, t.notFoundMsg(searchQuery)); }
    finally { setAiSearching(false); setSearchQuery(""); }
  };

  useEffect(() => {
    const loadTicket = async () => {
      try { const data = await AsyncStorage.getItem("lastTicket"); if (data) { const ticket = JSON.parse(data); if (ticket.driverId === auth.currentUser?.uid) { setLastTicket(ticket); if (ticket.reservationId) setActiveReservationId(ticket.reservationId); } } } catch (_) {}
    };
    loadTicket();
    const unsubFocus = navigation.addListener("focus", loadTicket);
    return () => unsubFocus();
  }, [navigation]);

  useEffect(() => {
    if (route?.params?.reservationMade) {
      setHasReservation(true);
      if (route?.params?.reservationId) setActiveReservationId(route.params.reservationId);
      if (route?.params?.reservationExpiresAt) setReservationExpiresAt(route.params.reservationExpiresAt);
      navigation.setParams({ reservationMade: undefined, reservationId: undefined, reservationExpiresAt: undefined });
    }
  }, [route?.params?.reservationMade]);

  useEffect(() => {
    if (route?.params?.adWatched) { setAdWatched(true); navigation.setParams({ adWatched: undefined }); }
  }, [route?.params?.adWatched]);

  // Watches the active reservation: cash confirmation request from the guard,
  // and the driver's own arrival (kept even if the screen reloads).
  useEffect(() => {
    if (!activeReservationId) { setAwaitingCashConfirm(false); return; }
    const unsub = onSnapshot(doc(db, "reservations", activeReservationId), (snap) => {
      if (!snap.exists() || snap.data().status === "cancelled") {
        setHasReservation(false); setAwaitingCashConfirm(false); setLastTicket(null);
        setReservationExpiresAt(null); setActiveReservationId(null);
        AsyncStorage.removeItem("lastTicket").catch(console.warn);
        return;
      }
      const data = snap.data();
      setHasReservation(true);
      setAwaitingCashConfirm(data.status === "awaiting_driver_confirmation");
      setHasArrived(Boolean(data.driverArrivedAt) || data.status === "confirmed");
    });
    return () => unsub();
  }, [activeReservationId]);

  const driverUid = auth.currentUser?.uid || driverId;

  const handleCashConfirm = async () => {
  try {
    await confirmCashPayment(activeReservationId);
    setAwaitingCashConfirm(false);
    showToast(t.paymentConfirmed);
  } catch (e) {
    console.error("handleCashConfirm error:", e?.code, e?.message);
    Alert.alert(t.error, t.cannotConfirm);
  }
};

  const handleCashDispute = async () => {
    try {
      await disputeCashPayment(activeReservationId);
      setAwaitingCashConfirm(false);
      Alert.alert(t.disputeLogged, t.disputeLoggedMsg);
    } catch (e) { Alert.alert(t.error, t.cannotDispute); }
  };

  useEffect(() => {
    const pendingSearch = route?.params?.pendingSearch;
    const fromAd = route?.params?.fromAd;
    if (!fromAd || !pendingSearch) return;
    navigation.setParams({ fromAd: false, pendingSearch: undefined });
    const runAiSearch = async (query) => {
      setAiSearching(true); setRecommendedLotId(null);
      const lotsInfo = lots.map((l) => ({ id: l.id, name: l.name, available: l.available, capacity: l.capacity, isOnline: l.isOnline !== false }));
      const prompt = `Tu es un assistant pour une app de parking à travers le Maroc.\nL'utilisateur cherche: "${query}"\nVoici les parkings disponibles:\n${JSON.stringify(lotsInfo, null, 2)}\nRéponds en JSON avec ce format exact (sans markdown):\n{\n  "recommendation": "ID du parking recommandé",\n  "reason": "Explication courte en français ou darija"\n}`.trim();
      try {
        const result = await askClaude(prompt);
        const clean = result.replace(/```json|```/g, "").trim();
        const parsed = JSON.parse(clean);
        const rec = lots.find((l) => l.id === parsed.recommendation);
        if (rec) { setRecommendedLotId(rec.id); setSelectedLot(rec); setDestinationLabel(query); centerOnLotAboveSheet(rec, sheetHeightValueRef.current); }
      } catch { Alert.alert(t.aiTitle, t.noAiResults); }
      finally { setAiSearching(false); }
    };
    runAiSearch(pendingSearch);
  }, [route?.params?.fromAd, route?.params?.pendingSearch]);

  useEffect(() => {
    const focusLotId = route?.params?.focusLotId;
    if (!focusLotId) return;
    navigation.setParams({ focusLotId: undefined, focusLat: undefined, focusLng: undefined });
    const lot = lots.find((l) => l.id === focusLotId);
    if (lot) { handleSelectLot(lot); }
    else {
      const focusLat = route?.params?.focusLat;
      const focusLng = route?.params?.focusLng;
      if (focusLat != null && focusLng != null) {
        mapRef.current?.animateToRegion({ latitude: focusLat, longitude: focusLng, latitudeDelta: 0.01, longitudeDelta: 0.01 }, 800);
        Alert.alert(t.lotNotFoundTitle, t.lotNotFoundMsg);
      }
    }
  }, [route?.params?.focusLotId, lots]);

  // Voice announcements — kept in French/Darija by design (TTS output, not UI text)
  const speak = useCallback((text, darija = false) => {
    if (darija || darijaMode) Speech.speak(text, { language: "ar-MA", rate: 0.85 });
    else Speech.speak(text, { language: "fr-FR", rate: 0.9 });
  }, [darijaMode]);

  const speakDarija = useCallback((mins) => {
    if (mins <= 0) speak("لبارك وصلتي", true);
    else if (mins === 1) speak("غادي توصل دابا، دقيقة واحدة", true);
    else if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const remainingMinutes = mins % 60;
      if (remainingMinutes === 0) speak(`غادي توصل من بعد ${hours} ساعة`, true);
      else speak(`غادي توصل من بعد ${hours} ساعة و ${remainingMinutes} دقيقة`, true);
    }
    else speak(`غادي توصل من بعد ${mins} دقايق`, true);
  }, [speak]);

  const playBeep = useCallback(async () => {
    try {
      if (soundRef.current) { await soundRef.current.seekTo(0); soundRef.current.play(); }
      else {
        soundRef.current = createAudioPlayer({ uri: "https://www.soundjay.com/buttons/sounds/button-09a.mp3" });
        soundRef.current.play();
      }
    } catch (_) {}
  }, []);

  const checkWalkingLeg = useCallback(async (lot) => {
    const dest = destinationCoordsRef.current;
    if (!dest) { setWalkingInfo(null); return; }
    const lotPoint = { latitude: lot.latitude, longitude: lot.longitude };
    const gap = haversineDistance(lotPoint, dest);
    if (gap < ARRIVAL_WALK_THRESHOLD_M) { setWalkingInfo(null); return; }
    try {
      const url = `${OSRM_SERVER_URL}/route/v1/foot/${lot.longitude},${lot.latitude};${dest.longitude},${dest.latitude}?overview=false`;
      const res = await withTimeout(fetch(url), 6000, "osrm-walk");
      const json = await res.json();
      if (json.code === "Ok" && json.routes?.length) {
        const r = json.routes[0];
        setWalkingInfo({
          distance: Math.round(r.distance),
          durationMin: Math.max(1, Math.round(r.duration / 60)),
          label: destinationLabel,
          destLat: dest.latitude, destLon: dest.longitude,
        });
      } else {
        setWalkingInfo({ distance: Math.round(gap), durationMin: Math.max(1, Math.round(gap / 80)), label: destinationLabel, destLat: dest.latitude, destLon: dest.longitude });
      }
    } catch {
      setWalkingInfo({ distance: Math.round(gap), durationMin: Math.max(1, Math.round(gap / 80)), label: destinationLabel, destLat: dest.latitude, destLon: dest.longitude });
    }
  }, [destinationLabel]);

  const openWalkingDirections = () => {
    if (!walkingInfo) return;
    const { destLat, destLon } = walkingInfo;
    const url = Platform.select({
      ios: `maps://?daddr=${destLat},${destLon}&dirflg=w`,
      android: `google.navigation:q=${destLat},${destLon}&mode=w`,
      default: `https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLon}&travelmode=walking`,
    });
    Linking.openURL(url).catch(() => {
      Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${destLat},${destLon}&travelmode=walking`);
    });
  };

  const announceMinutes = useCallback((mins) => {
    if (mins <= 0) {
      darijaMode ? speakDarija(0) : speak("Vous êtes arrivé à destination.");
      playBeep();
      if (navigationLotRef.current) checkWalkingLeg(navigationLotRef.current);

      if (watcherRef.current) { watcherRef.current.remove(); watcherRef.current = null; }
      if (driverUid) clearLiveLocation(driverUid);

      return;
    }
    if (lastSpokenMinute.current !== mins) {
      lastSpokenMinute.current = mins;
      darijaMode ? speakDarija(mins) : speak(`Vous arriverez dans ${formatTravelTimeSpeech(mins)}.`);
      playBeep();
    }
  }, [speak, speakDarija, playBeep, darijaMode, checkWalkingLeg, driverUid]);

  const fetchRoute = useCallback(async (lot, currentLocation, silent = false) => {
    const requestId = ++routeRequestRef.current;
    const location = currentLocation || userLocationRef.current;
    if (!location) return;
    const url = `${OSRM_SERVER_URL}/route/v1/driving/${location.longitude},${location.latitude};${lot.longitude},${lot.latitude}?overview=full&geometries=polyline&steps=false`;
    try {
      const response = await withTimeout(fetch(url), 8000, "osrm");
      const json = await response.json();
      if (!mountedRef.current || requestId !== routeRequestRef.current || navigationLotRef.current?.id !== lot.id) return;
      if (!response.ok || json.code !== "Ok") {
        setRouteError("route_unavailable");
        return;
      }
      if (json.routes?.length > 0) {
        const r = json.routes[0];
        const coords = decodePolyline(r.geometry);
        setRouteCoords(coords); routeCoordsRef.current = coords;
        setDistance((r.distance / 1000).toFixed(1) + " km");
        setDuration(Math.ceil(r.duration / 60) + " min");
        setRouteError(null);

        const minsCalc = Math.max(0, Math.ceil(r.duration / 60));
        minutesLeftRef.current = minsCalc;
        setMinutesLeft(minsCalc);
        if (!silent) lastSpokenMinute.current = null;
        announceMinutes(minsCalc);
      }
    } catch {
      if (!mountedRef.current || requestId !== routeRequestRef.current) return;
      setRouteError("route_load_failed");
    }
  }, [announceMinutes]);

  const recenterCamera = useCallback(() => {
    setIsFollowingCamera(true);
    isFollowingCameraRef.current = true;
    if (userLocationRef.current) {
      mapRef.current?.animateCamera(
        {
          center: userLocationRef.current,
          heading: userHeadingRef.current || 0,
          pitch: 60,
          zoom: 18,       
          altitude: 400,  
        },
        { duration: 500 }
      );
    }
  }, []);

  const startNavigation = useCallback(async (lot) => {
    if (lot.isOnline === false) { Alert.alert(t.lotClosedTitle, t.lotClosedMsg, [{ text: t.ok }]); return; }
    const requestId = ++navigationRequestRef.current;
    try {
      const permission = await Location.getForegroundPermissionsAsync();
      if (!mountedRef.current || requestId !== navigationRequestRef.current) return;
      if (permission.status !== "granted" || !userLocationRef.current) {
        setLocationPermissionDenied(permission.status !== "granted");
        Alert.alert(t.error, "Activez la localisation et attendez votre position GPS avant de démarrer.");
        return;
      }
    } catch {
      Alert.alert(t.error, "La localisation est indisponible. Réessayez.");
      return;
    }
    locationTrackerRef.current?.stop("heading");
    locationTrackerRef.current?.stop("navigation");
    if (headingWatcherRef.current) { headingWatcherRef.current.remove(); headingWatcherRef.current = null; }
    navigationLotRef.current = lot; setIsNavigating(true); setSelectedLot(lot); offRouteWarningRef.current = false;
    setWalkingInfo(null);
    traveledPathRef.current = []; setTraveledPath([]);

    setIsFollowingCamera(true);
    isFollowingCameraRef.current = true;

    if (userLocationRef.current) {
      mapRef.current?.animateCamera(
        {
          center: userLocationRef.current,
          heading: userHeadingRef.current || 0,
          pitch: 60,
          zoom: 18,       
          altitude: 400,  
        },
        { duration: 700 }
      );
    }

    await fetchRoute(lot);
    if (!mountedRef.current || requestId !== navigationRequestRef.current) return;
    if (watcherRef.current) { watcherRef.current.remove(); watcherRef.current = null; }
    try {
    watcherRef.current = await locationTrackerRef.current.start("navigation",
      { accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 10 },
      async (loc) => {
        const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        const safeHeading = loc.coords.heading != null && loc.coords.heading >= 0 ? loc.coords.heading : 0;
        userLocationRef.current = coords; setUserLocation(coords);
        userHeadingRef.current = safeHeading; setUserHeading(safeHeading);
        const now = Date.now();
        traveledPathRef.current = [...traveledPathRef.current, { latitude: coords.latitude, longitude: coords.longitude, t: now }]
        .filter((p) => now - p.t <= 5 * 60 * 1000); 
        setTraveledPath(traveledPathRef.current);
          pushLiveLocation(driverUid, {
          lat: coords.latitude,
          lng: coords.longitude,
          heading: safeHeading,
          status: activeReservationIdRef.current ? "reservation" : "navigating",
          reservationId: activeReservationIdRef.current || null,
          lotId: lot.id,
          lotName: lot.name,
          driverName: driverName || null,
        });
        const dist = distanceFromRoute(coords, routeCoordsRef.current);
        if (dist > OFF_ROUTE_THRESHOLD_METERS && !offRouteWarningRef.current) {
          offRouteWarningRef.current = true; playBeep();
          darijaMode ? speak("خرجتي من الطريق، كنحسبو من جديد", true) : speak("Vous vous êtes écarté de l'itinéraire. Recalcul en cours.");
          setIsRerouting(true);
          if (navigationLotRef.current) await fetchRoute(navigationLotRef.current, coords, false);
          setIsRerouting(false);
          setTimeout(() => { offRouteWarningRef.current = false; }, 10000);
        }
        if (navigationLotRef.current && !offRouteWarningRef.current) fetchRoute(navigationLotRef.current, coords, true);
        if (isFollowingCameraRef.current) {
          mapRef.current?.animateCamera(
            { center: coords, heading: safeHeading, pitch: 60, zoom: 18, altitude: 400 },
            { duration: 1000 }
          );
        }
      }
    );
    } catch {
      if (!mountedRef.current || requestId !== navigationRequestRef.current) return;
      setIsNavigating(false); navigationLotRef.current = null;
      setRouteCoords([]); routeCoordsRef.current = [];
      setRouteError("route_load_failed");
      clearLiveLocation(driverUid);
      Alert.alert(t.error, "Le suivi GPS n'a pas démarré. Réessayez.");
    }
  }, [fetchRoute, speak, playBeep, darijaMode, t, driverUid, driverName]);

  const stopNavigation = () => {
    navigationRequestRef.current++;
    routeRequestRef.current++;
    locationTrackerRef.current?.stop("navigation");
    if (watcherRef.current)   { watcherRef.current.remove();         watcherRef.current   = null; }
    Speech.stop();
    setIsNavigating(false); setRouteCoords([]); routeCoordsRef.current = [];
    setDistance(null); setDuration(null); setMinutesLeft(null);
    navigationLotRef.current = null; offRouteWarningRef.current = false;
    clearLiveLocation(driverUid);
    setIsFollowingCamera(true); isFollowingCameraRef.current = true; 
    if (userLocationRef.current) mapRef.current?.animateToRegion({ ...userLocationRef.current, latitudeDelta: 0.02, longitudeDelta: 0.02 }, 600);
    startHeadingWatcher();
  };

  const startHeadingWatcher = useCallback(async () => {
  if (!mountedRef.current) return;
  if (headingWatcherRef.current) { headingWatcherRef.current.remove(); headingWatcherRef.current = null; }
  try {
  headingWatcherRef.current = await locationTrackerRef.current.start("heading",
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 500, distanceInterval: 1 },
    (loc) => {
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      const safeHeading = loc.coords.heading != null && loc.coords.heading >= 0 ? loc.coords.heading : 0;
      userLocationRef.current = coords; setUserLocation(coords);
      userHeadingRef.current = safeHeading; setUserHeading(safeHeading);
    }
  );
  } catch (error) { if (mountedRef.current) setRouteError("route_load_failed"); }
}, []);

  const requestLocation = useCallback(async () => {
    setLoadingLocation(true);
    setLocationPermissionDenied(false);
    try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (!mountedRef.current) return;
    if (status !== "granted") {
      setLocationPermissionDenied(true);
      setLoadingLocation(false);
      return;
    }
      const loc = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
      ]);
      if (!mountedRef.current) return;
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      userLocationRef.current = coords; setUserLocation(coords);
    } catch {
      if (!mountedRef.current) return;
      // The map's default Marrakech region is not the driver's actual location.
      userLocationRef.current = null; setUserLocation(null);
      setRouteError("route_load_failed");
    }
    if (!mountedRef.current) return;
    setLoadingLocation(false);
    await startHeadingWatcher();
  }, [startHeadingWatcher]);

  useEffect(() => {
  mountedRef.current = true;
  locationTrackerRef.current = createLocationTracker(Location);
  requestLocation();
  return () => {
    mountedRef.current = false;
    navigationRequestRef.current++;
    routeRequestRef.current++;
    locationTrackerRef.current?.dispose();
    if (watcherRef.current)        watcherRef.current.remove();
    if (headingWatcherRef.current) headingWatcherRef.current.remove();
    if (soundRef.current)          soundRef.current.remove();
    Speech.stop();
    const uid = auth.currentUser?.uid || driverId;
    if (uid && navigationLotRef.current) clearLiveLocation(uid);
  };
}, []);

  useEffect(() => {
    (async () => {
      try {
        const cached = await AsyncStorage.getItem(CACHE_KEY_LOTS);
        if (liveArrivedRef.current) return;
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length) {
            setParkingLots(parsed);
            setLotsSource("cache");
          }
        }
      } catch (_) {}
    })();
  }, []);

  useEffect(() => {
    let unsubLots = null;
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubLots) { unsubLots(); unsubLots = null; }
      if (!user) return;

      try {
        await user.getIdToken(true);
      } catch (e) {
        console.error("getIdToken error before subscribing:", e);
        return;
      }

      unsubLots = subscribeToParkingLots(
        (fetchedLots) => {
          liveArrivedRef.current = true;
          if (fetchedLots?.length) {
            setParkingLots(fetchedLots);
            setLotsSource("live");
            setSelectedLot((prev) => prev || fetchedLots[0]);
            AsyncStorage.setItem(CACHE_KEY_LOTS, JSON.stringify(fetchedLots)).catch(() => {});
          } else {
            setParkingLots([]);
            setSelectedLot(null);
            setLotsSource("live");
            AsyncStorage.removeItem(CACHE_KEY_LOTS).catch(() => {});
          }
        },
        (error) => {
          liveArrivedRef.current = true;
          console.error("Parking lots subscription error:", error.code, error.message);
          setLotsSource((prev) => (prev === "cache" ? "cache" : "demo"));
        }
      );
    });
    return () => {
      unsubAuth();
      if (unsubLots) unsubLots();
    };
  }, []);

  useEffect(() => {
    const incomingLot = route?.params?.lot;
    const showRoute   = route?.params?.showRoute;
    if (!incomingLot || !showRoute) return;
    if (userLocationRef.current) { startNavigation(incomingLot); }
    else {
      const interval = setInterval(() => {
        if (userLocationRef.current) { clearInterval(interval); startNavigation(incomingLot); }
      }, 500);
      return () => clearInterval(interval);
    }
  }, [route?.params?.lot, route?.params?.showRoute]);

  const filteredLots = lots
    .filter((p) =>
      (p.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.streetName || "").toLowerCase().includes(searchQuery.toLowerCase())
    )
    .filter((p) => (openOnly ? p.isOnline !== false : true))
    .slice()
    .sort((a, b) => {
      if (sortBy === "price") return getLotPriceValue(a) - getLotPriceValue(b);
      if (sortBy === "availability") return (b.available ?? 0) - (a.available ?? 0);
      if (!userLocation) return 0;
      const da = haversineDistance(userLocation, { latitude: a.latitude, longitude: a.longitude });
      const db_ = haversineDistance(userLocation, { latitude: b.latitude, longitude: b.longitude });
      return da - db_;
    });

  const initialRegion = userLocation
    ? { ...userLocation, latitudeDelta: 0.02, longitudeDelta: 0.02 }
    : { latitude: 31.6315, longitude: -7.9825, latitudeDelta: 0.02, longitudeDelta: 0.02 };

  const handleSelectLot = (lot) => { setSelectedLot(lot); setDestinationLabel(lot.name); centerOnLotAboveSheet(lot, sheetHeightValueRef.current); };
  const handleNavigate  = (lot) => { handleSelectLot(lot); startNavigation(lot); };
  const handleReserve   = () => {
    if (!activeLot || activeLot.isOnline === false) return;
    navigation.navigate("reservation", { lot: activeLot, driverId, driverName, routeDurationMinutes: minutesLeft || null });
  };
  const handleOpenTicket = async () => {
    try { const data = await AsyncStorage.getItem("lastTicket"); if (data) { const ticket = JSON.parse(data); if (ticket.driverId === auth.currentUser?.uid) { setLastTicket(ticket); if (ticket.reservationId) setActiveReservationId(ticket.reservationId); } } } catch (_) {}
    setTicketVisible(true);
  };

  const handleMapPanDrag = useCallback(() => {
    if (isNavigating && isFollowingCameraRef.current) {
      setIsFollowingCamera(false);
      isFollowingCameraRef.current = false;
    }
  }, [isNavigating]);

  // Driver taps "I arrived": mark it on the reservation, tell the guard, open the rating.
  const handleArrived = async () => {
    if (!activeReservationId) return;
    try {
      const resRef  = doc(db, "reservations", activeReservationId);
      const resSnap = await getDoc(resRef);
      if (!resSnap.exists()) return;
      const resData = resSnap.data();

      if (!resData.driverArrivedAt) {
        await updateDoc(resRef, { driverArrivedAt: serverTimestamp() });
      }

      if (resData.guardId) {
        try {
          await sendNotification({
            uid: resData.guardId,
            title: "Conducteur arrivé 🚗",
            message: `${driverName || t.driver} est arrivé au parking.`,
            type: "reservation",
          });
        } catch (notifErr) {
          console.error("sendNotification (arrived) error:", notifErr);
        }
      }

      setArrivalInfo({
        reservationId: activeReservationId,
        guardId: resData.guardId || null,
        lotName: resData.lotName || "",
      });
      setHasArrived(true);
      setRatingStars(0);
      setRatingVisible(true);
    } catch (err) {
      console.error("handleArrived error:", err?.code, err?.message);
      Alert.alert(t.error, "Impossible de confirmer votre arrivée. Réessayez.");
    }
  };

  // Saves the star rating of the guard. One rating per person per reservation:
  // the document id is fixed, and the rules forbid updating an existing rating.
  const handleSubmitRating = async () => {
    if (!arrivalInfo || ratingStars < 1) return;
    const uid = auth.currentUser?.uid;
    if (!uid || !arrivalInfo.guardId) { setRatingVisible(false); return; }

    setRatingSending(true);
    try {
      await setDoc(doc(db, "ratings", `${arrivalInfo.reservationId}_${uid}`), {
        reservationId: arrivalInfo.reservationId,
        raterId: uid,
        raterRole: "driver",
        raterName: driverName || t.driver,
        ratedUserId: arrivalInfo.guardId,
        stars: ratingStars,
        createdAt: serverTimestamp(),
      });
      setRatingVisible(false);
      showToast(t.thanksForRating ?? "Merci pour votre avis !");
    } catch (err) {
      console.error("handleSubmitRating error:", err?.code, err?.message);
      Alert.alert(t.error, "Impossible d'envoyer la note (déjà notée ?).");
    } finally {
      setRatingSending(false);
    }
  };

  const handleCancelReservation = () => {
    if (!activeReservationId) return;
    Alert.alert(
      t.cancelReservationTitle,
      t.cancelReservationBody,
      [
        { text: t.back, style: "cancel" },
        {
          text: t.cancelReservationCta, style: "destructive",
          onPress: async () => {
            try {
              await cancelReservation(activeReservationId);

              setHasReservation(false);
              setActiveReservationId(null);
              setReservationExpiresAt(null);
              setLastTicket(null);
              await AsyncStorage.removeItem("lastTicket");
              showToast(t.reservationCancelled);
            } catch (err) {
              Alert.alert(t.error, err?.message || t.cancelReservationError);
            }
          },
        },
      ]
    );
  };

  const reservationMinutesLeft = reservationExpiresAt
    ? Math.max(0, Math.round((reservationExpiresAt - Date.now()) / 60000))
    : null;

  if (locationPermissionDenied) {
    return (
      <View style={[s.center, { backgroundColor: T.bg, paddingHorizontal: 32 }]}>
        <Text style={{ fontSize: 34, marginBottom: 14 }}>📍</Text>
        <Text style={[s.permissionTitle, { color: T.text }]}>{t.locationNeeded}</Text>
        <Text style={[s.permissionSub, { color: T.textMuted }]}>
          {t.locationNeededSub}
        </Text>
        <TouchableOpacity
          style={[s.permissionButton, { backgroundColor: ACCENT }]}
          onPress={requestLocation}
          accessibilityRole="button"
          accessibilityLabel={t.retry}
        >
          <Text style={[s.permissionButtonText, { color: T.bg }]}>{t.retry}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.permissionButton, s.permissionButtonOutline, { borderColor: ACCENT }]}
          onPress={() => Linking.openSettings()}
          accessibilityRole="button"
          accessibilityLabel={t.openSettings}
        >
          <Text style={[s.permissionButtonText, { color: ACCENT }]}>{t.openSettings}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (loadingLocation) {
    return (
      <View style={[s.center, { backgroundColor: T.bg }]}>
        <ActivityIndicator size="large" color={ACCENT} />
        <Text style={[s.loadingText, { color: T.textMuted }]}>{t.locatingInProgress}</Text>
      </View>
    );
  }

  const confirmDisabled = !adWatched || !activeLot || activeLot.isOnline === false;

  // ─────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────
  return (
    <TouchableWithoutFeedback onPress={() => { Keyboard.dismiss(); setShowSuggestions(false); }}>
      <View style={[s.container, { backgroundColor: T.bg }]}>

        {/* MAP */}
        <MapView
          ref={mapRef}
          style={s.map}
          initialRegion={initialRegion}
          mapType="standard"
          showsUserLocation={true}
          showsMyLocationButton={!isNavigating}
          showsCompass
          rotateEnabled
          onPanDrag={handleMapPanDrag}
          customMapStyle={isDarkTheme ? DARK_MAP_STYLE : []} 
        >
          {traveledPath.length > 1 && (
            <Polyline coordinates={traveledPath} strokeColor={T.textMuted} strokeWidth={4} lineCap="round" lineJoin="round" strokeOpacity={0.55} />
          )}
          {routeCoords.length > 1 && (
            <Polyline coordinates={routeCoords} strokeColor={T.routeLine} strokeWidth={5} lineCap="round" lineJoin="round" />
          )}
          {filteredLots
            .filter((lot) => lot.latitude != null && lot.longitude != null)
            .map((lot) => (
              <Marker
                key={lot.id}
                coordinate={{ latitude: lot.latitude, longitude: lot.longitude }}
                tracksViewChanges={savedLotIds.has(lot.id) || selectedLot?.id === lot.id}
                onPress={() => adWatched && lot.isOnline !== false && handleSelectLot(lot)}
                accessibilityLabel={`${t.parking} ${lot.name}, ${lot.isOnline === false ? t.closed : `${lot.available} ${t.spotsFree(lot.available)}`}`}
              >
                <TouchableOpacity activeOpacity={0.85} delayLongPress={400}
                  onPress={() => adWatched && lot.isOnline !== false && handleSelectLot(lot)}
                  onLongPress={() => adWatched && handleLongPressLot(lot)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.select} ${lot.name}`}
                >
                  <View style={{ alignItems: "center" }}>
                    {savedLotIds.has(lot.id) && <Text style={s.markerStar}>⭐</Text>}
                    <View style={s.markerPinWrap}>
                      {lot.isOnline === false ? (
                        <Image
                          source={PIN_BLACK}
                          style={s.markerPinImage}
                          resizeMode="contain"
                        />
                      ) : adWatched ? (
                        <Image
                          source={getAvailabilityPin(lot.available, lot.capacity)}
                          style={s.markerPinImage}
                          resizeMode="contain"
                        />
                      ) : (
                        <View style={[s.markerPinClosed, { backgroundColor: "transparent" }]} />
                      )}
                      <View style={s.markerPinLabelWrap} pointerEvents="none">
                        <Text style={[s.markerPinLabel, { color: isDarkTheme ? "#fff" : "#0D1117" }]} numberOfLines={1}>
                          {lot.isOnline === false ? t.closed : adWatched ? lot.available : "?"}
                        </Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              </Marker>
            ))}

        </MapView>

        {/* TOAST */}
        {toastMessage != null && (
          <Animated.View style={[s.toast, { borderColor: T.toastBorder, backgroundColor: T.surface, opacity: toastAnim, transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] }]} pointerEvents="none">
            <Text style={[s.toastText, { color: T.text }]}>{toastMessage}</Text>
          </Animated.View>
        )}

        {/* NAV BANNER */}
        {isNavigating && distance && (
          <View style={[s.navBanner, { backgroundColor: T.bg, borderColor: T.navBannerBorder }]}>
            <View style={s.navBannerLeft}>
              <Text style={[s.navBannerEta, { color: ACCENT }]}>{minutesLeft != null ? formatTravelTime(minutesLeft) : duration}</Text>
              <Text style={[s.navBannerName, { color: T.text }]} numberOfLines={1}>{isRerouting ? t.recalculating : selectedLot?.name}</Text>
              <Text style={[s.navBannerDist, { color: T.textMuted }]}>{distance}</Text>
            </View>
            <TouchableOpacity
              style={s.stopNavBtn} onPress={stopNavigation}
              accessibilityRole="button" accessibilityLabel={t.close}
            >
              <Text style={[s.stopNavBtnText, { color: T.bg }]}>✕</Text>
            </TouchableOpacity>
          </View>
        )}

        {isNavigating && !isFollowingCamera && (
          <TouchableOpacity
            style={[s.recenterBtn, { backgroundColor: T.surface, borderColor: ACCENT }]}
            onPress={recenterCamera}
            accessibilityRole="button" accessibilityLabel={t.recenter}
          >
            <Ionicons name="navigate" size={18} color={ACCENT} />
            <Text style={[s.recenterBtnText, { color: ACCENT }]}>{t.recenter}</Text>
          </TouchableOpacity>
        )}

        {/* WALKING LEG CARD */}
        {isNavigating && !distance === false && walkingInfo && (
          <View style={[s.walkingCard, { backgroundColor: T.surface, borderColor: ACCENT }]}>
            <Text style={[s.walkingTitle, { color: T.text }]}>
              🚶  {walkingInfo.label ? t.toDestination(walkingInfo.label) : t.yourDestination}
            </Text>
            <Text style={[s.walkingSub, { color: T.textMuted }]}>
              {walkingInfo.distance < 1000 ? `${walkingInfo.distance} m` : `${(walkingInfo.distance / 1000).toFixed(1)} km`} · {t.walkingMinutes(walkingInfo.durationMin)}
            </Text>
            <TouchableOpacity
              style={[s.walkingBtn, { backgroundColor: ACCENT }]}
              onPress={openWalkingDirections}
              accessibilityRole="button" accessibilityLabel={t.walkingDirections}
            >
              <Text style={[s.walkingBtnText, { color: T.bg }]}>{t.walkingDirections}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* NAV BOTTOM BUTTONS */}
        {isNavigating && hasReservation && lastTicket && (
          <View style={s.navBottomBtns}>
            {activeReservationId && !hasArrived && (
              <TouchableOpacity
                style={[s.chatFloatBtn, { backgroundColor: "#2E7D32", borderColor: "#2E7D32" }]}
                onPress={handleArrived}
                accessibilityRole="button" accessibilityLabel={t.iArrived ?? "Je suis arrivé"}
              >
                <View style={s.actionBtnContent}>
                  <Ionicons name="checkmark-circle-outline" size={18} color="#fff" />
                  <Text style={[s.chatFloatBtnText, { color: "#fff" }]}>{t.iArrived ?? "Je suis arrivé"}</Text>
                </View>
              </TouchableOpacity>
            )}
            {activeReservationId && (
              <TouchableOpacity
                style={[s.chatFloatBtn, { backgroundColor: T.bg, borderColor: ACCENT }]}
                onPress={() => navigation.navigate("Chat", { reservationId: activeReservationId, driverName: driverName || t.driver, guardName: lastTicket?.guardName || t.guard, role: "driver" })}
                accessibilityRole="button" accessibilityLabel={t.guardChat}
              >
                <View style={s.actionBtnContent}>
                  <Ionicons name="chatbubble-ellipses-outline" size={18} color={ACCENT} />
                  <Text style={[s.chatFloatBtnText, { color: ACCENT }]}>{t.guardChat}</Text>
                </View>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[s.ticketBtn, { backgroundColor: ACCENT }]} onPress={handleOpenTicket}
              accessibilityRole="button" accessibilityLabel={t.myTicket}
            >
              <View style={s.actionBtnContent}>
                <Ionicons name="ticket-outline" size={18} color={T.bg} />
                <Text style={[s.ticketBtnText, { color: T.bg }]}>{t.myTicket}</Text>
              </View>
            </TouchableOpacity>
          </View>
        )}

        {/* SEARCH BAR */}
        {!isNavigating && (
          <View style={s.topOverlay}>
            <View style={s.searchWrapper}>
              <Text style={s.searchIcon}>🔍</Text>
              <TextInput
                style={[s.searchBar, { backgroundColor: T.surface, borderColor: T.border, color: T.text }, !adWatched && { opacity: 0.4 }]}
                placeholder={t.searchPlaceholder}
                placeholderTextColor={T.textMuted}
                onChangeText={(txt) => { if (!adWatched) return; setSearchQuery(txt); setRecommendedLotId(null); }}
                value={searchQuery}
                returnKeyType="search"
                onSubmitEditing={handleAiSearch}
                onFocus={() => { if (!adWatched) { Keyboard.dismiss(); return; } suggestions.length > 0 && setShowSuggestions(true); }}
                editable={adWatched}
                blurOnSubmit
                accessibilityLabel={t.searchPlaceholder}
              />
              {aiSearching && <ActivityIndicator style={s.searchSpinner} size="small" color={ACCENT} />}
              {showSuggestions && suggestions.length > 0 && (
                <View style={[s.suggestionsBox, { backgroundColor: T.surface, borderColor: T.border }]}>
                  {suggestions.map((item, idx) => (
                    <TouchableOpacity key={idx}
                      style={[s.suggestionRow, idx < suggestions.length - 1 && { borderBottomWidth: 0.5, borderBottomColor: T.border }]}
                      onPress={() => handleSuggestionPress(item)} activeOpacity={0.75}
                      accessibilityRole="button" accessibilityLabel={item.label}
                    >
                      <Text style={[s.suggestionIcon, { color: ACCENT }]}>{item.type === "lot" ? "🅿" : "📍"}</Text>
                      <View style={s.suggestionText}>
                        <Text style={[s.suggestionLabel, { color: T.text }]} numberOfLines={1}>{item.label}</Text>
                        {item.sublabel ? <Text style={[s.suggestionSub, { color: T.textMuted }]} numberOfLines={1}>{item.sublabel}</Text> : null}
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
            <TouchableOpacity
              style={[s.hamburger, { backgroundColor: T.surface, borderColor: T.border }]} onPress={() => setDrawerVisible(true)}
              accessibilityRole="button" accessibilityLabel={t.menu}
            >
              <View style={[s.hLine, { backgroundColor: ACCENT }]} />
              <View style={[s.hLine, { width: 14, backgroundColor: ACCENT }]} />
              <View style={[s.hLine, { backgroundColor: ACCENT }]} />
            </TouchableOpacity>
          </View>
        )}

        {!isNavigating && lotsSource === "demo" && (
          <View style={[s.fallbackBanner, { backgroundColor: T.surface, borderColor: "#f59e0b" }]}>
            <Text style={[s.fallbackText, { color: "#f59e0b" }]}>{t.demoMode}</Text>
          </View>
        )}
        {!isNavigating && lotsSource === "cache" && (
          <View style={[s.fallbackBanner, { backgroundColor: T.surface, borderColor: T.textMuted }]}>
            <Text style={[s.fallbackText, { color: T.textMuted }]}>{t.offlineData}</Text>
          </View>
        )}

        {/* RESERVATION BANNER */}
        {!isNavigating && hasReservation && activeReservationId && (
          <View style={[s.reservationBanner, { backgroundColor: T.surface, borderColor: ACCENT }]}>
            <View style={{ flex: 1 }}>
              <Text style={[s.reservationTitle, { color: T.text }]}>
                {hasArrived ? (t.youArrived ?? "Vous êtes arrivé ✓") : t.activeReservation}
              </Text>
              {!hasArrived && reservationMinutesLeft != null && (
                <Text style={[s.reservationSub, { color: reservationMinutesLeft <= 5 ? "#ef4444" : T.textMuted }]}>
                  {reservationMinutesLeft > 0 ? t.expiresIn(reservationMinutesLeft) : t.expired}
                </Text>
              )}
            </View>

            {hasArrived ? (
              // Arrived: no more cancel. The driver still needs the ticket to show the guard.
              <TouchableOpacity
                style={s.cancelReservationBtn} onPress={handleOpenTicket}
                accessibilityRole="button" accessibilityLabel={t.myTicket}
              >
                <Text style={[s.cancelReservationText, { color: ACCENT }]}>{t.myTicket}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={s.cancelReservationBtn} onPress={handleCancelReservation}
                accessibilityRole="button" accessibilityLabel={t.cancel}
              >
                <Text style={s.cancelReservationText}>{t.cancel}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* CASH CONFIRMATION MODAL */}
        <Modal visible={awaitingCashConfirm} animationType="fade" transparent onRequestClose={() => {}}>
          <View style={[s.ticketOverlay, { backgroundColor: T.overlay }]}>
            <View style={[s.ticketModal, { backgroundColor: T.ticketBg, padding: 24 }]}>
              <Text style={{ color: T.text, fontSize: 16, fontWeight: "900", textAlign: "center", marginBottom: 10 }}>
                {t.guardMarkedPaid}
              </Text>
              <Text style={{ color: T.textMuted, fontSize: 13, textAlign: "center", marginBottom: 20 }}>
                {t.confirmCashPaid}
              </Text>
              <TouchableOpacity
                style={{ backgroundColor: "#2E7D32", borderRadius: 14, paddingVertical: 14, alignItems: "center", marginBottom: 10 }}
                onPress={handleCashConfirm}
              >
                <Text style={{ color: "#fff", fontWeight: "800" }}>{t.confirm}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ borderColor: "#FF4D6A", borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center" }}
                onPress={handleCashDispute}
              >
                <Text style={{ color: "#FF4D6A", fontWeight: "800" }}>{t.reportProblem}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* RATING MODAL (after "I arrived") */}
        <Modal visible={ratingVisible} animationType="fade" transparent onRequestClose={() => setRatingVisible(false)}>
          <View style={[s.ticketOverlay, { backgroundColor: T.overlay }]}>
            <View style={[s.ticketModal, { backgroundColor: T.ticketBg, padding: 24 }]}>
              <Text style={{ color: T.text, fontSize: 18, fontWeight: "900", textAlign: "center", marginBottom: 6 }}>
                {t.parkedWellTitle ?? "Vous êtes bien garé ?"}
              </Text>
              <Text style={{ color: T.textMuted, fontSize: 13, textAlign: "center", marginBottom: 18 }}>
                {t.rateGuardSub ?? "Notez le service du gardien"}
                {arrivalInfo?.lotName ? ` · ${arrivalInfo.lotName}` : ""}
              </Text>

              <View style={{ flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 22 }}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <TouchableOpacity key={n} onPress={() => setRatingStars(n)} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button" accessibilityLabel={`${n}`}>
                    <Ionicons name={n <= ratingStars ? "star" : "star-outline"} size={38} color="#f59e0b" />
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity
                style={{ backgroundColor: ACCENT, borderRadius: 14, paddingVertical: 14, alignItems: "center", marginBottom: 10, opacity: ratingStars < 1 || ratingSending ? 0.4 : 1 }}
                onPress={handleSubmitRating} disabled={ratingStars < 1 || ratingSending}
              >
                {ratingSending
                  ? <ActivityIndicator color={T.bg} />
                  : <Text style={{ color: T.bg, fontWeight: "900", fontSize: 14 }}>{t.send ?? "Envoyer"}</Text>}
              </TouchableOpacity>

              <TouchableOpacity style={{ paddingVertical: 10, alignItems: "center" }} onPress={() => setRatingVisible(false)} disabled={ratingSending}>
                <Text style={{ color: T.textMuted, fontWeight: "700", fontSize: 13 }}>{t.later ?? "Plus tard"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* TICKET MODAL */}
        <Modal visible={ticketVisible} animationType="slide" transparent onRequestClose={() => setTicketVisible(false)}>
          <View style={[s.ticketOverlay, { backgroundColor: T.overlay }]}>
            <View style={[s.ticketModal, { backgroundColor: T.ticketBg }]}>
              <View style={[s.ticketModalHeader, { backgroundColor: T.ticketHeader }]}>
                <Text style={[s.ticketModalTitle, { color: T.ticketText }]}>{lastTicket?.lotName}</Text>
                <Text style={[s.ticketModalSub, { color: T.ticketSub }]}>{t.smartParkingBrand}</Text>
              </View>
              {lastTicket?.ticketCode ? (
                <View style={s.ticketModalQR}>
                  <QRCode value={lastTicket.ticketCode} size={180} color="#0D1117" backgroundColor="white" />
                  <Text style={[s.ticketModalCode, { color: T.ticketCode }]}>{lastTicket.ticketCode}</Text>
                </View>
              ) : (
                <Text style={s.ticketModalCash}>{t.cashAmount(lastTicket?.amount)}</Text>
              )}
              <View style={[s.ticketModalDivider, { backgroundColor: T.ticketDivider }]} />
              <Text style={[s.ticketModalInfo, { color: T.ticketInfo }]}>{t.driver} · {lastTicket?.driverName}</Text>
              <Text style={[s.ticketModalInfo, { color: T.ticketInfo }]}>{t.amount} · {lastTicket?.amount} DH</Text>
              <Text style={[s.ticketModalInfo, { color: T.ticketInfo }]}>{t.date} · {lastTicket?.time}</Text>
              <TouchableOpacity
                style={[s.ticketModalClose, { backgroundColor: ACCENT }]} onPress={() => setTicketVisible(false)}
                accessibilityRole="button" accessibilityLabel={t.close}
              >
                <Text style={[s.ticketModalCloseText, { color: T.bg }]}>{t.close}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* AD PROMPT */}
        {!isNavigating && !adWatched && (
          <View style={[s.adPromptCard, { backgroundColor: T.surface, borderColor: T.adBorder }]}>
            <View style={s.adPromptTop}>
              <View style={[s.adPromptDot, { backgroundColor: ACCENT }]} />
              <Text style={[s.adPromptTitle, { color: T.text }]}>{t.spotsNearYou}</Text>
            </View>
            <Text style={[s.adPromptSub, { color: T.textMuted }]}>{t.watchAdSub}</Text>
            <TouchableOpacity
              style={[s.adPromptBtn, { backgroundColor: ACCENT }]}
              onPress={() => navigation.navigate("AdScreen", { nextScreen: "DriverMap", params: { driverId, driverName } })}
              accessibilityRole="button" accessibilityLabel={t.watchAd}
            >
              <Text style={[s.adPromptBtnText, { color: T.bg }]}>{t.watchAd}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* BOTTOM SHEET */}
        {!isNavigating && adWatched && (
          <Animated.View style={[s.bottomSheet, { height: sheetHeight, backgroundColor: T.surface }]}>

            <View {...sheetPanResponder.panHandlers}>
              <View style={[s.sheetHandle, { backgroundColor: T.borderMid }]} />

              <View style={[s.fromToRow, { backgroundColor: T.fromToRow }]}>
                <View style={s.fromToTrack}>
                  <View style={[s.fromDot, { backgroundColor: T.text }]} />
                  <View style={[s.fromToLine, { backgroundColor: T.borderMid }]} />
                  <View style={[s.toDot, { backgroundColor: ACCENT }]} />
                </View>
                <View style={s.fromToLabels}>
                  <Text style={[s.fromLabel, { color: T.textMuted }]}>{t.myPosition}</Text>
                  <View style={[s.fromToDivider, { backgroundColor: T.border }]} />
                  <Text style={[s.toLabel, { color: T.text }]} numberOfLines={1}>
                    {destinationLabel || activeLot?.name || t.choosePark}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[s.gpsBtn, { backgroundColor: T.gpsBtn, borderColor: T.gpsBorder }]}
                  onPress={() => { if (userLocationRef.current) mapRef.current?.animateToRegion({ ...userLocationRef.current, latitudeDelta: 0.008, longitudeDelta: 0.008 }, 600); }}
                  accessibilityRole="button" accessibilityLabel={t.myPosition}
                >
                  <Text style={[s.gpsBtnText, { color: ACCENT, transform: [{ rotate: `${userHeading + 45}deg` }] }]}>➤</Text>
                </TouchableOpacity>
              </View>

              <View style={s.sheetTitleRow}>
                <Text style={[s.sheetHeading, { color: T.text }]}>{t.nearbyParkings}</Text>
                <Text style={[s.sheetCount, { color: T.textMuted }]}>{t.openCount(filteredLots.filter(l => l.isOnline !== false).length)}</Text>
              </View>

              {/* FILTER/SORT CHIPS */}
              <View style={s.filterRow}>
                {[
                  { key: "distance", label: t.distanceFilter },
                  { key: "price", label: t.priceFilter },
                  { key: "availability", label: t.spotsFilter },
                ].map((opt) => (
                  <TouchableOpacity
                    key={opt.key}
                    style={[s.filterChip, { borderColor: T.border }, sortBy === opt.key && { backgroundColor: ACCENT, borderColor: ACCENT }]}
                    onPress={() => setSortBy(opt.key)}
                    accessibilityRole="button" accessibilityLabel={opt.label}
                  >
                    <Text style={[s.filterChipText, { color: sortBy === opt.key ? T.bg : T.textMuted }]}>{opt.label}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  style={[s.filterChip, { borderColor: T.border }, openOnly && { backgroundColor: ACCENT, borderColor: ACCENT }]}
                  onPress={() => setOpenOnly((v) => !v)}
                  accessibilityRole="button" accessibilityLabel={t.openFilter}
                >
                  <Text style={[s.filterChipText, { color: openOnly ? T.bg : T.textMuted }]}>{t.openFilter}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* LOT LIST */}
            <ScrollView style={s.lotsScroll} contentContainerStyle={s.lotsScrollContent}
              showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
            >
              {lotsSource === "loading" && (
                <View>
                  {[0, 1, 2].map((i) => (
                    <View key={i} style={s.skeletonRow}>
                      <View style={[s.skeletonBar, { width: 4, height: 44, backgroundColor: T.border }]} />
                      <View style={{ flex: 1, gap: 6 }}>
                        <View style={[s.skeletonBar, { width: "60%", height: 12, backgroundColor: T.border }]} />
                        <View style={[s.skeletonBar, { width: "40%", height: 10, backgroundColor: T.border }]} />
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {lotsSource !== "loading" && filteredLots.length === 0 && (
                <View style={s.emptyState}>
                  <Text style={[s.emptyStateText, { color: T.text }]}>{t.noLotsFound}</Text>
                  <Text style={[s.emptyStateSub, { color: T.textMuted }]}>{t.noLotsFoundSub}</Text>
                </View>
              )}

              {lotsSource !== "loading" && filteredLots.map((lot) => {
                const active     = selectedLot?.id === lot.id;
                const isClosed   = lot.isOnline === false;
                const isAI       = lot.id === recommendedLotId;
                const isSaved    = savedLotIds.has(lot.id);
                const distMeters = userLocation ? haversineDistance(userLocation, { latitude: lot.latitude, longitude: lot.longitude }) : null;
                const distLabel  = distMeters != null ? distMeters < 1000 ? `${Math.round(distMeters)} m` : `${(distMeters / 1000).toFixed(1)} km` : "—";
                const availColor = getAvailabilityColor(lot.available, lot.capacity);

                return (
                  <TouchableOpacity key={lot.id}
                    style={[
                      s.lotRow,
                      { borderBottomColor: T.border },
                      active && [s.lotRowActive, { backgroundColor: T.lotRowActive }],
                      isClosed && s.lotRowClosed,
                    ]}
                    onPress={() => !isClosed && handleSelectLot(lot)}
                    onLongPress={() => adWatched && handleLongPressLot(lot)}
                    disabled={isClosed} activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`${lot.name}, ${isClosed ? t.closed : `${lot.available} ${t.spotsFree(lot.available)} / ${lot.capacity}`}, ${getTarifLabel(lot)}`}
                  >
                    <View style={[s.lotBar, { backgroundColor: isClosed ? T.markerClosed : availColor }]} />

                    <View style={s.lotText}>
                      <View style={s.lotNameRow}>
                        <Text style={[s.lotName, { color: T.text }, isClosed && { color: T.textMuted }]} numberOfLines={1}>{lot.name}</Text>
                        {isSaved && !isClosed && <Text style={s.savedStar}>⭐</Text>}
                        {isAI && !isClosed && (
                            <View style={[s.badgeAI,     { backgroundColor: T.badgeAI }]}>
                            <Text style={[s.badgeAIText, { color: ACCENT }]}>{t.recommended}</Text>
                            </View>
                        )}
                      </View>

                      <View style={s.lotMetaRow}>
                        <Text style={[s.lotMetaDist, { color: T.textMuted }]}>{distLabel}</Text>
                        <Text style={[s.lotMetaSep,  { color: T.borderMid }]}>·</Text>
                        {isClosed ? (
                          <>
                            <View style={[s.closedPill,       { backgroundColor: T.closedPill }]}>
                              <Text style={[s.closedPillText, { color: T.closedText }]}>{t.closed}</Text>
                            </View>
                            <Text style={[s.lotMetaSep,   { color: T.borderMid }]}>·</Text>
                            <Text style={[s.lotMetaPrice, { color: ACCENT }]}>{getClosedPriceLabel(lot)}</Text>
                          </>
                        ) : (
                          <>
                            <Text style={[s.lotMetaAvailDot, { color: availColor }]}>·</Text>
                            <Text style={[s.lotMetaAvail,    { color: availColor }]}>{t.spotsFree(lot.available)}</Text>
                            <Text style={[s.lotMetaTotal,    { color: COLORS.info }]}> · {t.spotsTotal(lot.capacity)}</Text>
                            <Text style={[s.lotMetaSep,      { color: T.borderMid }]}>·</Text>
                            <Text style={[s.lotMetaPrice,    { color: ACCENT }]}>{getTarifLabel(lot)}</Text>
                          </>
                        )}
                      </View>
                    </View>

                    <View style={s.lotRight}>
                      {!isClosed && (
                          <View style={[s.capacityBar,    { backgroundColor: T.capacityTrack }]}>
                          <View style={[s.capacityFill, { height: `${Math.round((lot.available / Math.max(lot.capacity, 1)) * 100)}%`, backgroundColor: availColor }]} />
                          </View>
                      )}
                      {!isClosed && (
                        <View style={[s.selectDot, { borderColor: T.selectBorder }, active && { borderColor: ACCENT }]}>
                          {active && <View style={[s.selectDotInner, { backgroundColor: ACCENT }]} />}
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* CONFIRM ROW */}
            <View style={[s.confirmRow, { borderTopColor: T.border }]}>
              {activeLot && (
                <View style={s.confirmMeta}>
                  <Text style={[s.confirmMetaName, { color: T.text }]} numberOfLines={1}>{activeLot.name}</Text>
                  <Text style={[s.confirmMetaPrice, { color: ACCENT }]}>{getTarifLabel(activeLot)}</Text>
                </View>
              )}
              <View style={s.confirmButtons}>
                <TouchableOpacity
                  style={[s.navigateBtn, { borderColor: ACCENT }, confirmDisabled && s.btnDisabled]}
                  onPress={() => activeLot && handleNavigate(activeLot)} disabled={confirmDisabled}
                  accessibilityRole="button" accessibilityLabel={t.navigate}
                >
                  <Text style={[s.navigateBtnText, { color: ACCENT }]}>{t.navigate}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.reserveBtn, { backgroundColor: ACCENT }, confirmDisabled && { backgroundColor: T.border, borderWidth: 1, borderColor: T.borderMid }]}
                  onPress={handleReserve} disabled={confirmDisabled}
                  accessibilityRole="button" accessibilityLabel={t.reserve}
                >
                  <Text style={[s.reserveBtnText, { color: T.bg }, confirmDisabled && { color: T.textMuted }]}>{t.reserve}</Text>
                </TouchableOpacity>
              </View>
            </View>

          </Animated.View>
        )}

        {/* DRAWER */}
        <DrawerMenuScreen visible={drawerVisible} onClose={() => setDrawerVisible(false)} navigation={navigation} userName={driverName || t.driver} userRole="driver" avatar={userAvatar} />
      </View>
    </TouchableWithoutFeedback>
  );
}

// ─────────────────────────────────────────────
//  STYLES — static only (no colors here)
// ─────────────────────────────────────────────
const makeStyles = (T) => StyleSheet.create({
  container:   { flex: 1 },
  center:      { flex: 1, justifyContent: "center", alignItems: "center" },
  loadingText: { marginTop: 14, fontSize: 13 },
  map:         { flex: 1 },

  permissionTitle:  { fontSize: 18, fontWeight: "900", textAlign: "center", marginBottom: 8 },
  permissionSub:    { fontSize: 13, textAlign: "center", lineHeight: 19, marginBottom: 24 },
  permissionButton: { width: "100%", borderRadius: 14, paddingVertical: 15, alignItems: "center", marginBottom: 12 },
  permissionButtonOutline: { backgroundColor: "transparent", borderWidth: 1.5 },
  permissionButtonText:    { fontWeight: "800", fontSize: 14 },

  navBanner: {
    position: "absolute", top: 52, left: 16, right: 16,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderRadius: 20, paddingHorizontal: 18, paddingVertical: 14,
    borderWidth: 1,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 12, elevation: 12,
  },
  navBannerLeft: { flex: 1 },
  navBannerEta:  { fontSize: 22, fontWeight: "900", letterSpacing: -0.5 },
  navBannerName: { fontSize: 13, fontWeight: "700", marginTop: 2 },
  navBannerDist: { fontSize: 12, marginTop: 1 },
  stopNavBtn:    { width: 40, height: 40, borderRadius: 20, backgroundColor: ACCENT, justifyContent: "center", alignItems: "center", marginLeft: 12 },
  stopNavBtnText:{ fontWeight: "900", fontSize: 18 },

  recenterBtn: {
    position: "absolute", bottom: 190, alignSelf: "center",
    flexDirection: "row", alignItems: "center", gap: 6,
    borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1.5,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 10, elevation: 12,
  },
  recenterBtnText: { fontWeight: "800", fontSize: 13 },

  walkingCard: {
    position: "absolute", top: 130, left: 16, right: 16,
    borderRadius: 18, padding: 16, borderWidth: 1.5,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 10, elevation: 10,
  },
  walkingTitle: { fontSize: 14, fontWeight: "800", marginBottom: 3 },
  walkingSub:   { fontSize: 12, marginBottom: 12 },
  walkingBtn:      { borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  walkingBtnText:  { fontWeight: "800", fontSize: 13 },

  navBottomBtns:    { position: "absolute", left: 16, right: 16, bottom: 24, gap: 10 },
  chatFloatBtn:     { borderRadius: 18, paddingVertical: 15, alignItems: "center", borderWidth: 1 },
  chatFloatBtnText: { fontWeight: "800", fontSize: 14 },
  ticketBtn:        { borderRadius: 18, paddingVertical: 16, alignItems: "center" },
  ticketBtnText:    { fontWeight: "900", fontSize: 15 },
  actionBtnContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },

  topOverlay: {
    position: "absolute", top: 52, left: 16, right: 16,
    flexDirection: "row", alignItems: "center", gap: 10, zIndex: 50,
  },
  searchWrapper: { flex: 1, position: "relative" },
  searchIcon:    { position: "absolute", left: 13, top: 15, fontSize: 14, zIndex: 1 },
  searchBar: {
    borderRadius: 14, paddingHorizontal: 14, paddingLeft: 36,
    fontSize: 13, borderWidth: 1, height: 44,
  },
  searchSpinner: { position: "absolute", right: 12, top: 12 },
  hamburger:     { width: 44, height: 44, borderRadius: 14, borderWidth: 1, justifyContent: "center", alignItems: "center", gap: 5 },
  hLine:         { height: 2, width: 18, borderRadius: 1 },

  lotMetaAvailDot: { fontSize: 14, lineHeight: 18, fontWeight: "700", marginRight: 3 },

  suggestionsBox: {
    position: "absolute", top: 50, left: 0, right: 0,
    borderRadius: 14, borderWidth: 1, zIndex: 100, overflow: "hidden",
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, elevation: 10,
  },
  suggestionRow:  { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  suggestionIcon: { fontSize: 15, width: 20, textAlign: "center" },
  suggestionText: { flex: 1 },
  suggestionLabel:{ fontSize: 13, fontWeight: "700" },
  suggestionSub:  { fontSize: 11, marginTop: 1 },

  fallbackBanner: {
    position: "absolute", top: 108, alignSelf: "center",
    borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1,
  },
  fallbackText: { fontSize: 11, fontWeight: "700" },

  reservationBanner: {
    position: "absolute", top: 108, left: 16, right: 16,
    flexDirection: "row", alignItems: "center",
    borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1,
  },
  reservationTitle: { fontSize: 13, fontWeight: "800" },
  reservationSub:   { fontSize: 11, marginTop: 2 },
  cancelReservationBtn:  { paddingHorizontal: 12, paddingVertical: 8 },
  cancelReservationText: { color: "#ef4444", fontWeight: "800", fontSize: 12 },

  markerBubble: {
    paddingHorizontal: 10, paddingVertical: 6, borderRadius: 14,
    justifyContent: "center", alignItems: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 6,
  },
  markerCount:  { fontWeight: "900", fontSize: 12 },
  markerClosed: { fontWeight: "700", fontSize: 11 },
  markerStar:   { fontSize: 12, marginBottom: 2 },
  markerPin:    { width: 2, height: 8, borderRadius: 1, marginTop: 1 },

  toast: {
    position: "absolute", top: 108, alignSelf: "center",
    borderRadius: 16, paddingHorizontal: 16, paddingVertical: 9, borderWidth: 1, zIndex: 200,
    shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8, elevation: 10,
  },
  toastText: { fontWeight: "700", fontSize: 13 },

  adPromptCard: {
    position: "absolute", bottom: 24, left: 16, right: 16,
    borderRadius: 22, padding: 20, borderWidth: 1,
    shadowColor: "#000", shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.15, shadowRadius: 12, elevation: 12,
  },
  adPromptTop:    { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 },
  adPromptDot:    { width: 8, height: 8, borderRadius: 4 },
  adPromptTitle:  { fontSize: 14, fontWeight: "800", flex: 1 },
  adPromptSub:    { fontSize: 12, marginBottom: 16 },
  adPromptBtn:    { borderRadius: 14, paddingVertical: 13, alignItems: "center" },
  adPromptBtnText:{ fontWeight: "900", fontSize: 14 },

  bottomSheet: {
    position: "absolute", left: 0, right: 0, bottom: 0,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingTop: 10, paddingHorizontal: 16, paddingBottom: 28,
    shadowColor: "#000", shadowOffset: { width: 0, height: -6 }, shadowOpacity: 0.2, shadowRadius: 16, elevation: 24,
  },
  sheetHandle: { width: 36, height: 4, borderRadius: 2, alignSelf: "center", marginBottom: 18 },

  fromToRow:    { flexDirection: "row", alignItems: "center", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 14, gap: 12 },
  fromToTrack:  { alignItems: "center", gap: 3 },
  fromDot:      { width: 8, height: 8, borderRadius: 4 },
  fromToLine:   { width: 1.5, height: 16 },
  toDot:        { width: 8, height: 8, borderRadius: 2 },
  fromToLabels: { flex: 1 },
  fromLabel:    { fontSize: 11, fontWeight: "600" },
  fromToDivider:{ height: 0.5, marginVertical: 5 },
  toLabel:      { fontSize: 13, fontWeight: "800" },

  gpsBtn:     { width: 36, height: 36, borderRadius: 18, borderWidth: 1, justifyContent: "center", alignItems: "center" },
  gpsBtnText: { fontSize: 14, fontWeight: "800" },

  sheetTitleRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  sheetHeading:  { fontSize: 14, fontWeight: "900" },
  sheetCount:    { fontSize: 12 },

  filterRow:      { flexDirection: "row", gap: 8, marginBottom: 10 },
  filterChip:     { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 },
  filterChipText: { fontSize: 11, fontWeight: "700" },

  markerPinWrap:  { width: 44, height: 56, alignItems: "center", justifyContent: "flex-start" },
  markerPinImage: { width: 90, height: 70 },
  markerPinClosed:{ width: 40, height: 40, borderRadius: 20, marginTop: 4 },
  markerPinLabelWrap: {
    position: "absolute", top: 6, left: 0, right: 0,
    alignItems: "center", justifyContent: "center",
  },
  markerPinLabel: { fontWeight: "900", fontSize: 13, textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },

  skeletonRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 4 },
  skeletonBar: { borderRadius: 4, opacity: 0.5 },

  emptyState:     { alignItems: "center", paddingVertical: 32 },
  emptyStateText: { fontSize: 14, fontWeight: "700" },
  emptyStateSub:  { fontSize: 12, marginTop: 4 },

  lotRow:       { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 4, borderBottomWidth: 0.5, gap: 10 },
  lotRowActive: { borderRadius: 12, borderBottomWidth: 0, marginVertical: 2, paddingHorizontal: 8 },
  lotRowClosed: { opacity: 0.4 },
  lotBar:       { width: 3, height: 44, borderRadius: 2 },
  lotText:      { flex: 1 },

  lotNameRow:    { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4, flexWrap: "wrap" },
  lotName:       { fontSize: 13, fontWeight: "800", flexShrink: 1 },
  savedStar:     { fontSize: 12 },

  badgeAI:     { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  badgeAIText: { fontSize: 10, fontWeight: "800" },

  closedPill:     { borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
  closedPillText: { fontSize: 10, fontWeight: "700" },

  lotMetaRow:   { flexDirection: "row", alignItems: "center", gap: 5 },
  lotMetaDist:  { fontSize: 11 },
  lotMetaSep:   { fontSize: 11 },
  lotMetaAvail: { fontSize: 11, fontWeight: "700" },
  lotMetaTotal: { fontSize: 11, fontWeight: "700", color: COLORS.info },
  lotMetaPrice: { fontSize: 11, fontWeight: "800" },

  lotRight:      { alignItems: "center", gap: 6 },
  capacityBar:   { width: 3, height: 36, borderRadius: 2, overflow: "hidden", justifyContent: "flex-end" },
  capacityFill:  { width: "100%", borderRadius: 2 },
  selectDot:     { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, justifyContent: "center", alignItems: "center" },
  selectDotInner:{ width: 9, height: 9, borderRadius: 4.5 },

  confirmRow:       { marginTop: 10, paddingTop: 12, borderTopWidth: 0.5, gap: 10 },
  confirmMeta:      { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  confirmMetaName:  { fontSize: 13, fontWeight: "800", flex: 1, marginRight: 8 },
  confirmMetaPrice: { fontSize: 13, fontWeight: "900" },
  confirmButtons:   { flexDirection: "row", gap: 10 },
  navigateBtn:      { flex: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center", borderWidth: 1.5 },
  navigateBtnText:  { fontWeight: "800", fontSize: 13 },
  btnDisabled:      { opacity: 0.25 },
  reserveBtn:       { flex: 1.5, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  reserveBtnText:   { fontWeight: "900", fontSize: 14 },

  ticketOverlay:        { flex: 1, justifyContent: "center", padding: 24 },
  ticketModal:          { borderRadius: 24, overflow: "hidden" },
  ticketModalHeader:    { padding: 22, alignItems: "center" },
  ticketModalTitle:     { fontSize: 17, fontWeight: "900" },
  ticketModalSub:       { fontSize: 11, marginTop: 3 },
  ticketModalQR:        { alignItems: "center", padding: 24 },
  ticketModalCode:      { fontWeight: "800", letterSpacing: 2, marginTop: 12, fontSize: 12 },
  ticketModalCash:      { fontSize: 15, fontWeight: "800", padding: 24, textAlign: "center" },
  ticketModalDivider:   { height: 0.5, marginHorizontal: 20 },
  ticketModalInfo:      { fontSize: 12, marginTop: 10, marginHorizontal: 22 },
  ticketModalClose:     { margin: 20, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  ticketModalCloseText: { fontWeight: "900", fontSize: 14 },
});
