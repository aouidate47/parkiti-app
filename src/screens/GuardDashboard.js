// ─────────────────────────────────────────────
//  GUARD DASHBOARD — MAP VERSION
//  Map in the background, stat tiles on top, +1/-1 pinned at the bottom.
//  Live lines: drivers navigating to THIS lot (blue = free navigation,
//  green = driver with a reservation), read from driverLocations.
// ─────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Alert, ActivityIndicator, Switch, Modal, AppState, Image, Platform,
} from "react-native";
import MapView, { Marker, Polyline } from "react-native-maps";
import AndroidGuardMapLibreMap from "../components/AndroidGuardMapLibreMap";
import { doc, onSnapshot, collection, query, where, setDoc, serverTimestamp } from "firebase/firestore";
import { db, auth } from "../config/firebase";
import { signOut } from "firebase/auth";
import {
  updateSpotCount, subscribeToPendingReservations,
  getParkingLot, updateParkingStatus,
  subscribeToUserNotifications, markNotificationRead,
  requestCashPaymentConfirmation,
} from "../services/firestore";
import { useTheme, SHADOW } from "../config/theme";
import { useT, useLang } from "../config/i18n";
import { DARK_MAP_STYLE } from "../config/mapStyle"; // shared with DriverMapScreen
import { Feather } from "@expo/vector-icons";
import CarIcon from "../components/CarIcon";

// Semantic status colors — intentionally NOT theme-dependent,
// they need to read the same in light and dark mode.
const SUCCESS = "#47D77A";
const DANGER  = "#FF5B65";
const INFO    = "#4F8BFF";
const WARNING = "#eab308";
const OSRM_SERVER_URL = "https://router.project-osrm.org";
const ROUTE_REFRESH_DISTANCE_METERS = 80;
const ROUTE_RETRY_INTERVAL_MS = 15000;

// Map pin images — same assets and thresholds as the driver screen.
const PIN_GREEN  = require("../assets/pincolors/greencolor.webp");
const PIN_YELLOW = require("../assets/pincolors/yellowcolor.webp");
const PIN_RED    = require("../assets/pincolors/redcolor.webp");
const PIN_BLACK  = require("../assets/pincolors/blackcolor.webp");

const getLotPin = (available, capacity, isOnline) => {
  if (!isOnline) return PIN_BLACK;
  const total = Math.max(capacity || 1, 1);
  if (available === 0 || available === 1) return PIN_RED;
  const ratio = available / total;
  if (ratio > 0.6) return PIN_GREEN;
  if (ratio >= 0.3) return PIN_YELLOW;
  return PIN_RED;
};

// A driver doc with no update for this long is treated as gone
// (app killed mid-navigation never calls clearLiveLocation).
const STALE_MS = 3 * 60 * 1000;

const haversineDistance = (a, b) => {
  const R = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const c = sinLat * sinLat + Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * sinLon * sinLon;
  return R * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
};

const formatDistance = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

const decodePolyline = (encoded) => {
  const points = [];
  let index = 0, latitude = 0, longitude = 0;
  while (index < encoded.length) {
    let result = 0, shift = 0, byte = null;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    latitude += result & 1 ? ~(result >> 1) : result >> 1;
    result = 0; shift = 0;
    do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20);
    longitude += result & 1 ? ~(result >> 1) : result >> 1;
    points.push({ latitude: latitude / 1e5, longitude: longitude / 1e5 });
  }
  return points;
};

const nearestRoutePoint = (point, routeCoords) => {
  let nearestIndex = 0;
  let nearestDistance = Infinity;
  routeCoords.forEach((coordinate, index) => {
    const distance = haversineDistance(point, coordinate);
    if (distance < nearestDistance) {
      nearestIndex = index;
      nearestDistance = distance;
    }
  });
  return { index: nearestIndex, distance: nearestDistance };
};

const routeAhead = (point, routeCoords) => {
  const { index } = nearestRoutePoint(point, routeCoords);
  return [point, ...routeCoords.slice(index + 1)];
};

function PinnedActions({ free, occupied, updating, onAction, t, T }) {
  const pa = useMemo(() => makePaStyles(T), [T]);

  return (
    <View style={pa.wrapper}>
      <TouchableOpacity
        style={[pa.btn, pa.btnLeft, (updating || free <= 0) && pa.btnDisabled]}
        onPress={() => onAction("arrival")}
        disabled={updating || free <= 0}
        activeOpacity={0.8}
      >
        {updating ? (
          <ActivityIndicator color={DANGER} size="small" />
        ) : (
          <>
            <Text style={[pa.number, { color: DANGER }]}>-1</Text>
            <Text style={pa.label}>{t.arrival}</Text>
            {free <= 0 && <Text style={pa.hint}>{t.parkingFull}</Text>}
          </>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={[pa.btn, pa.btnRight, (updating || occupied <= 0) && pa.btnDisabled]}
        onPress={() => onAction("departure")}
        disabled={updating || occupied <= 0}
        activeOpacity={0.8}
      >
        {updating ? (
          <ActivityIndicator color={SUCCESS} size="small" />
        ) : (
          <>
            <Text style={[pa.number, { color: SUCCESS }]}>+1</Text>
            <Text style={pa.label}>{t.departure}</Text>
            {occupied <= 0 && <Text style={pa.hint}>{t.noCars}</Text>}
          </>
        )}
      </TouchableOpacity>
    </View>
  );
}

const makePaStyles = (T) => StyleSheet.create({
  wrapper:     { position: "absolute", bottom: 102, left: 16, right: 16, flexDirection: "row", gap: 12 },
  btn:         { flex: 1, borderRadius: 18, paddingVertical: 18, alignItems: "center", backgroundColor: T.surface, ...SHADOW },
  btnLeft:     { borderWidth: 1, borderColor: DANGER  },
  btnRight:    { borderWidth: 1, borderColor: SUCCESS },
  btnDisabled: { opacity: 0.4 },
  number:      { fontSize: 28, fontWeight: "900" },
  label:       { color: T.text, marginTop: 4, fontWeight: "700", fontSize: 13 },
  hint:        { color: T.textMuted, fontSize: 10, marginTop: 2 },
});

export default function GuardDashboardContent({ profile, parentNavigation, lastScanResult, onReservationCountChange }) {
  // ALL hooks must be declared before any early return
  const uid = auth.currentUser?.uid;
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);

  const lang = useLang(profile?.lang || "fr");
  const [lot,           setLot]           = useState(null);
  const [reservations,  setReservations]  = useState([]);
  const [loading,       setLoading]       = useState(true);
  const [updating,      setUpdating]      = useState(false);
  const [isOnline,      setIsOnline]      = useState(true);
  const [togglingStatus,setTogglingStatus]= useState(false);
  const [aiAlert,       setAiAlert]       = useState(null);
  const [alertDismissed,setAlertDismissed]= useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifModalVisible, setNotifModalVisible] = useState(false);

  // ── Map + live drivers ──
  const mapRef = useRef(null);
  const [mapReady, setMapReady]     = useState(false);
  const [incoming, setIncoming]     = useState([]);   // raw driverLocations docs for this lot
  const [nowTick,  setNowTick]      = useState(Date.now());

  const t = useT(lang);

  // reserved is now part of the derived counts
  const totalSpots = lot?.capacity  ?? 20;
  const reserved   = lot?.reserved  ?? 0;
  const free       = lot?.available ?? 0;
  const occupied   = Math.max(totalSpots - free - reserved, 0);

  const lotId = profile?.lotId;
  const pendingCash = reservations.filter(
    (r) => r.paymentMethod === "especes" && r.status === "pending"
  );

  const lotPoint = useMemo(
    () => (lot?.latitude != null && lot?.longitude != null
      ? { latitude: lot.latitude, longitude: lot.longitude }
      : null),
    [lot?.latitude, lot?.longitude]
  );

  // Moves the map back onto the guard's own lot (chosen in the setup screen).
  const goToLot = () => {
    if (!lotPoint) return;
    mapRef.current?.animateToRegion(
      { ...lotPoint, latitudeDelta: 0.008, longitudeDelta: 0.008 },
      600
    );
  };

  const handleConfirmCashReceived = async (reservationId) => {
    try {
      await requestCashPaymentConfirmation(reservationId);
    } catch (e) {
      Alert.alert(t.error, "Impossible de confirmer le paiement.");
    }
  };

  // Keeps the lot pin redrawing for a moment after the count / status changes,
  // then stops (continuous tracking drains battery and can flicker on Android).
  const [trackPin, setTrackPin] = useState(true);
  useEffect(() => {
    setTrackPin(true);
    const id = setTimeout(() => setTrackPin(false), 800);
    return () => clearTimeout(id);
  }, [free, isOnline, totalSpots]);

  // ── Presence heartbeat — lets the dashboard know the guard app is open ──
  useEffect(() => {
    if (!uid || !lotId) return;   // ← guard: skip entirely until lotId is real
    let interval;

    const writeHeartbeat = async () => {
      try {
        await setDoc(
          doc(db, "guardPresence", uid),
          { lastSeen: serverTimestamp(), lotId },
          { merge: true }
        );
      } catch (e) {
        console.error("guardPresence heartbeat failed:", e);
      }
    };

    const startHeartbeat = () => {
      writeHeartbeat();
      interval = setInterval(writeHeartbeat, 60000);
    };

    const stopHeartbeat = () => {
      if (interval) clearInterval(interval);
    };

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") startHeartbeat();
      else stopHeartbeat();
    });

    startHeartbeat();

    return () => {
      stopHeartbeat();
      sub.remove();
    };
  }, [uid, lotId]);

  useEffect(() => {
    if (!lot) return;
    const ratio = free / Math.max(totalSpots, 1);
    const newAlert =
      free === 0   ? t.alertFull :
      ratio < 0.2  ? t.alertFewSpots(free) :
      null;

    if (newAlert !== aiAlert) {
      setAiAlert(newAlert);
      setAlertDismissed(false);
    }
  }, [free, totalSpots, lot, lang]);

  // ── Live drivers heading to THIS lot ───────
  // pushLiveLocation already writes lotId / status / reservationId, so a
  // single-field query is enough (no composite index needed).
  useEffect(() => {
    if (!lotId) return;
    const q = query(collection(db, "driverLocations"), where("lotId", "==", lotId));
    const unsub = onSnapshot(
      q,
      (snap) => setIncoming(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (error) => console.error("driverLocations listener error:", error?.code, error?.message)
    );
    return () => unsub();
  }, [lotId]);

  // Re-evaluate staleness even when no new snapshot arrives.
  useEffect(() => {
    const i = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(i);
  }, []);

  const incomingDrivers = useMemo(() => incoming.filter((d) => {
    // clearLiveLocation() sets status "idle" but leaves lotId/lat/lng in place,
    // so the status check is what removes a driver who arrived or cancelled.
    if (d.status !== "navigating" && d.status !== "reservation") return false;
    if (d.lat == null || d.lng == null) return false;
    const ts = d.updatedAt?.toMillis?.();
    return ts == null || nowTick - ts < STALE_MS;
  }), [incoming, nowTick]);

  const [driverRoutes, setDriverRoutes] = useState({});
  const driverRoutesRef = useRef({});
  const incomingDriversRef = useRef(incomingDrivers);
  const lotIdRef = useRef(lotId);
  const routeTargetRef = useRef(null);
  const routeLastRequestAtRef = useRef({});
  const routeRequestsInFlightRef = useRef(new Set());
  incomingDriversRef.current = incomingDrivers;
  lotIdRef.current = lotId;

  const reservedCount = incomingDrivers.filter((d) => d.status === "reservation").length;
  const navigatingCount = incomingDrivers.length - reservedCount;

  // Re-fit the camera only when drivers appear/disappear — not on every GPS tick.
  const driverKey = useMemo(() => incomingDrivers.map((d) => d.id).sort().join(","), [incomingDrivers]);

  useEffect(() => {
    if (!lotPoint) return;

    const targetKey = `${lotPoint.latitude},${lotPoint.longitude}`;
    if (routeTargetRef.current !== targetKey) {
      routeTargetRef.current = targetKey;
      driverRoutesRef.current = {};
      routeLastRequestAtRef.current = {};
      setDriverRoutes({});
    }

    const activeDriverIds = new Set(incomingDrivers.map((driver) => driver.id));
    let routesChanged = false;
    Object.keys(driverRoutesRef.current).forEach((driverId) => {
      if (!activeDriverIds.has(driverId)) {
        delete driverRoutesRef.current[driverId];
        delete routeLastRequestAtRef.current[driverId];
        routesChanged = true;
      }
    });
    if (routesChanged) setDriverRoutes({ ...driverRoutesRef.current });

    incomingDrivers.forEach(async (driver) => {
      const driverPoint = { latitude: driver.lat, longitude: driver.lng };
      const cachedRoute = driverRoutesRef.current[driver.id];
      if (cachedRoute?.length && nearestRoutePoint(driverPoint, cachedRoute).distance <= ROUTE_REFRESH_DISTANCE_METERS) return;
      if (routeRequestsInFlightRef.current.has(driver.id)) return;

      const now = Date.now();
      const lastRequestAt = routeLastRequestAtRef.current[driver.id] || 0;
      if (now - lastRequestAt < ROUTE_RETRY_INTERVAL_MS) return;
      routeLastRequestAtRef.current[driver.id] = now;
      routeRequestsInFlightRef.current.add(driver.id);

      const requestTargetKey = targetKey;
      const requestLotId = lotId;
      const url = `${OSRM_SERVER_URL}/route/v1/driving/${driver.lng},${driver.lat};${lotPoint.longitude},${lotPoint.latitude}?overview=full&geometries=polyline&steps=false`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) return;
        const json = await response.json();
        if (json.code !== "Ok" || !json.routes?.[0]?.geometry) return;
        if (routeTargetRef.current !== requestTargetKey || lotIdRef.current !== requestLotId) return;
        if (!incomingDriversRef.current.some((activeDriver) => activeDriver.id === driver.id)) return;

        const coordinates = decodePolyline(json.routes[0].geometry);
        if (coordinates.length < 2) return;
        const nextRoutes = { ...driverRoutesRef.current, [driver.id]: coordinates };
        driverRoutesRef.current = nextRoutes;
        setDriverRoutes(nextRoutes);
      } catch (error) {
        if (error?.name !== "AbortError") console.warn("Guard route request failed:", error?.message);
      } finally {
        clearTimeout(timeout);
        routeRequestsInFlightRef.current.delete(driver.id);
      }
    });
  }, [incomingDrivers, lotId, lotPoint]);

  // Must stay BELOW driverKey (it uses it). Keeps the car markers redrawing for
  // one second after a driver appears/disappears so the SVG renders, then stops.
  const [trackCars, setTrackCars] = useState(true);
  useEffect(() => {
    setTrackCars(true);
    const id = setTimeout(() => setTrackCars(false), 1000);
    return () => clearTimeout(id);
  }, [driverKey]);

  useEffect(() => {
    if (!mapReady || !lotPoint) return;
    if (incomingDrivers.length === 0) {
      mapRef.current?.animateToRegion({ ...lotPoint, latitudeDelta: 0.008, longitudeDelta: 0.008 }, 500);
      return;
    }
    const points = [lotPoint, ...incomingDrivers.map((d) => ({ latitude: d.lat, longitude: d.lng }))];
    mapRef.current?.fitToCoordinates(points, {
      edgePadding: { top: 290, right: 60, bottom: 300, left: 60 },
      animated: true,
    });
  }, [driverKey, mapReady, lotPoint]);

  // ── Notifications ──────────────────────────
  useEffect(() => {
    if (!uid) return;
    const unsub = subscribeToUserNotifications(
      uid,
      (notifs) => setNotifications(notifs),
      (error) => console.error("subscribeToUserNotifications error:", error?.code, error?.message)
    );
    return () => unsub();
  }, [uid]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpenNotifications = async () => {
    setNotifModalVisible(true);
    const unread = notifications.filter((n) => !n.read);
    for (const n of unread) {
      try { await markNotificationRead(n.id); } catch (e) { console.error("markNotificationRead error:", e); }
    }
  };

  const refreshLot = useCallback(async () => {
    if (!lotId) return;
    const data = await getParkingLot(lotId);
    setLot(data);
    setIsOnline(data?.isOnline !== false);
  }, [lotId]);

  useEffect(() => {
    if (!lotId) return;
    refreshLot().finally(() => setLoading(false));
  }, [refreshLot]);

  useEffect(() => {
    if (!lotId) return;
    const unsub = subscribeToPendingReservations(lotId, (res) => setReservations(res));
    return () => unsub();
  }, [lotId]);

  // Only count reservations that actually need guard action.
  useEffect(() => {
    const actionable = reservations.filter((r) => r.status === "pending").length;
    onReservationCountChange?.(actionable);
  }, [reservations, onReservationCountChange]);

  const handleAction = async (actionType) => {
    if (actionType === "arrival"   && free     <= 0) return;
    if (actionType === "departure" && occupied <= 0) return;
    setUpdating(true);
    try {
      await updateSpotCount(lotId, actionType === "arrival" ? -1 : +1);
      await refreshLot();
    } catch {
      Alert.alert(t.error, t.errorUpdate);
    } finally {
      setUpdating(false);
    }
  };

  const handleToggleStatus = () => {
    const newStatus = !isOnline;
    Alert.alert(
      newStatus ? t.openParking : t.closeParking,
      newStatus ? t.confirmOpen : t.confirmClose,
      [
        { text: t.cancel, style: "cancel" },
        {
          text: t.confirm,
          style: newStatus ? "default" : "destructive",
          onPress: async () => {
            setTogglingStatus(true);
            try {
              await updateParkingStatus(lotId, newStatus);
              setIsOnline(newStatus);
              setLot((prev) => ({ ...prev, isOnline: newStatus }));
            } catch {
              Alert.alert(t.error, t.errorStatus);
            } finally {
              setTogglingStatus(false);
            }
          },
        },
      ]
    );
  };

  // ── Rest / disabled check — signs the guard out as soon as the owner pauses the account ──
  useEffect(() => {
    if (!uid) return;
    let handled = false;
    const unsub = onSnapshot(
      doc(db, "users", uid),
      async (snap) => {
        const data = snap.data();
        const until = data?.suspendedUntil?.toMillis?.() ?? 0;
        const onRest = until > Date.now();
        if (handled || !(onRest || data?.disabled)) return;
        handled = true;
        const msg = onRest
          ? `Votre compte est en pause jusqu'au ${new Date(until).toLocaleString()}.`
          : "Votre compte est désactivé.";
        try { await signOut(auth); } catch (e) { console.error("signOut failed:", e); }
        Alert.alert("Compte en repos", msg);
      },
      (error) => console.error("user doc listener error:", error?.code, error?.message)
    );
    return () => unsub();
  }, [uid]);

  // early returns come AFTER all hooks
  if (!lotId) {
    return (
      <View style={styles.center}>
        <Text style={{ color: DANGER }}>Parking introuvable. Reconfigurez votre profil.</Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={T.brandAccent} />
      </View>
    );
  }

  const showAlert = aiAlert && !alertDismissed;

  const initialRegion = lotPoint
    ? { ...lotPoint, latitudeDelta: 0.008, longitudeDelta: 0.008 }
    : { latitude: 31.6315, longitude: -7.9825, latitudeDelta: 0.02, longitudeDelta: 0.02 };

  const mapDrivers = incomingDrivers.map((d) => {
    const driverPoint = { latitude: d.lat, longitude: d.lng };
    const route = driverRoutes[d.id];
    const routeCoordinates = route?.length ? routeAhead(driverPoint, route) : null;
    return {
      ...d,
      routeCoordinates,
      color: d.status === "reservation" ? SUCCESS : INFO,
    };
  });

  return (
    <View style={styles.container}>

      {/* MAP */}
      {Platform.OS === "android" ? (
        <AndroidGuardMapLibreMap
          ref={mapRef}
          initialRegion={initialRegion}
          lotPoint={lotPoint}
          lotPin={getLotPin(free, totalSpots, isOnline)}
          lotLabel={isOnline ? free : (t.closed ?? "Fermé")}
          drivers={mapDrivers}
          styles={styles}
          isDarkTheme={T.isDark}
          onMapReady={() => setMapReady(true)}
        />
      ) : (
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        mapType="standard"
        customMapStyle={T.isDark ? DARK_MAP_STYLE : []}
        onMapReady={() => setMapReady(true)}
        showsCompass={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        {/* Guard's own lot */}
        {lotPoint && (
          <Marker
            coordinate={lotPoint}
            tracksViewChanges={trackPin}
            title={lot?.name || "Parking"}
          >
            <View style={styles.markerPinWrap}>
              <Image
                source={getLotPin(free, totalSpots, isOnline)}
                style={styles.markerPinImage}
                resizeMode="contain"
              />
              <View style={styles.markerPinLabelWrap} pointerEvents="none">
                <Text style={[styles.markerPinLabel, { color: T.isDark ? "#fff" : "#0D1117" }]} numberOfLines={1}>
                  {isOnline ? free : (t.closed ?? "Fermé")}
                </Text>
              </View>
            </View>
          </Marker>
        )}

        {/* Incoming drivers: road route + one car each */}
        {lotPoint && incomingDrivers.map((d) => {
          const color = d.status === "reservation" ? SUCCESS : INFO;
          const driverPoint = { latitude: d.lat, longitude: d.lng };
          const route = driverRoutes[d.id];
          const routeCoordinates = route?.length ? routeAhead(driverPoint, route) : null;
          return (
            <React.Fragment key={d.id}>
              {routeCoordinates?.length > 1 && (
                <Polyline
                  coordinates={routeCoordinates}
                  strokeColor={color}
                  strokeWidth={4}
                  lineCap="round"
                  lineJoin="round"
                />
              )}
              <Marker
                key={`${d.id}-${d.status}`}
                coordinate={driverPoint}
                anchor={{ x: 0.5, y: 0.5 }}
                flat
                rotation={d.heading || 0}
                tracksViewChanges={trackCars}
                title={d.driverName || "Conducteur"}
                description={`${formatDistance(haversineDistance(driverPoint, lotPoint))} · ${d.status === "reservation" ? "Réservation" : "En route"}`}
              >
                <CarIcon width={24} height={36} />
              </Marker>
            </React.Fragment>
          );
        })}
      </MapView>
      )}

      {/* TOP STACK — floats over the map; touches pass through the gaps */}
      <View style={styles.topStack} pointerEvents="box-none">

        <View style={styles.topOverlay}>
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>{t.dashboard}</Text>
            <View style={styles.subtitleRow}>
              <Feather
                name={isOnline ? "check-circle" : "x-circle"}
                size={14}
                color={isOnline ? SUCCESS : DANGER}
              />
              <Text style={styles.pageSubtitle} numberOfLines={1}>
                {lot?.name || "Parking Central"}
              </Text>
            </View>
          </View>

          <View style={styles.switchBox}>
            {togglingStatus
              ? <ActivityIndicator color={T.brandAccent} />
              : (
                <Switch
                  value={isOnline}
                  onValueChange={handleToggleStatus}
                  trackColor={{ false: DANGER, true: SUCCESS }}
                  thumbColor="#fff"
                  style={styles.switchInner}
                />
              )
            }
          </View>

          <TouchableOpacity
            style={styles.bellBtn}
            onPress={handleOpenNotifications}
            accessibilityRole="button"
            accessibilityLabel="Notifications"
          >
            <Feather name="bell" size={20} color={T.text} />
            {unreadCount > 0 && (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          {lastScanResult && (
            <View style={[styles.scanBadge, { backgroundColor: lastScanResult.ok ? SUCCESS : DANGER }]}>
              <Text style={styles.scanBadgeText}>{lastScanResult.ok ? "✓" : "✗"}</Text>
            </View>
          )}
        </View>

        <View style={styles.statsRow}>
          <View style={[styles.statTile, { borderColor: SUCCESS }]}>
            <Text style={[styles.statValue, { color: SUCCESS }]}>{free}</Text>
            <Text style={styles.statLabel}>{t.free}</Text>
          </View>
          <View style={[styles.statTile, { borderColor: DANGER }]}>
            <Text style={[styles.statValue, { color: DANGER }]}>{occupied}</Text>
            <Text style={styles.statLabel}>{t.occupied}</Text>
          </View>
          <View style={[styles.statTile, { borderColor: T.brandAccent }]}>
            <Text style={[styles.statValue, { color: T.brandAccent }]}>{reserved}</Text>
            <Text style={styles.statLabel}>{t.reserved ?? "Réservés"}</Text>
          </View>
          <View style={[styles.statTile, { borderColor: INFO }]}>
            <Text style={[styles.statValue, { color: INFO }]}>{totalSpots}</Text>
            <Text style={styles.statLabel}>{t.total}</Text>
          </View>
        </View>

        {/* Incoming drivers summary — doubles as the legend for the line colors */}
        <View style={styles.incomingPill}>
          {incomingDrivers.length === 0 ? (
            <Text style={styles.incomingText}>Aucun conducteur en route</Text>
          ) : (
            <>
              <View style={[styles.legendDot, { backgroundColor: INFO }]} />
              <Text style={styles.incomingText}>{navigatingCount} en route</Text>
              <View style={[styles.legendDot, { backgroundColor: SUCCESS, marginLeft: 12 }]} />
              <Text style={styles.incomingText}>{reservedCount} réservé{reservedCount > 1 ? "s" : ""}</Text>
            </>
          )}

          <TouchableOpacity
            style={styles.locateBtn}
            onPress={goToLot}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Centrer sur mon parking"
          >
            <Feather name="map-pin" size={14} color={T.brandAccent} />
          </TouchableOpacity>
        </View>

        {showAlert && (
          <View style={styles.aiAlertCard}>
            <Feather name="alert-triangle" size={18} color={WARNING} style={{ marginRight: 8 }} />
            <Text style={styles.aiAlertText}>{aiAlert}</Text>
            <TouchableOpacity
              style={styles.aiAlertDismiss}
              onPress={() => setAlertDismissed(true)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.aiAlertDismissText}>✕</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* PENDING CASH PAYMENTS — floats above the +1/-1 buttons */}
      {pendingCash.length > 0 && (
        <View style={styles.cashCard}>
          <Text style={styles.cashTitle}>Paiements en espèces à confirmer</Text>
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {pendingCash.map((r) => (
              <View key={r.id} style={styles.cashRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: T.text, fontWeight: "800" }}>{r.driverName}{r.spotNumber ? ` · S-${r.spotNumber}` : ""}</Text>
                  <Text style={{ color: T.textMuted, fontSize: 12 }}>{r.amount} DH</Text>
                </View>
                <TouchableOpacity
                  style={{ backgroundColor: SUCCESS, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 14 }}
                  onPress={() => handleConfirmCashReceived(r.id)}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>Paiement reçu</Text>
                </TouchableOpacity>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      <PinnedActions free={free} occupied={occupied} updating={updating} onAction={handleAction} t={t} T={T} />

      <Modal
        visible={notifModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setNotifModalVisible(false)}
      >
        <View style={styles.notifOverlay}>
          <View style={styles.notifModal}>
            <View style={styles.notifHeader}>
              <Text style={styles.notifHeaderTitle}>Notifications</Text>
              <TouchableOpacity onPress={() => setNotifModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.notifClose}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.notifList} showsVerticalScrollIndicator={false}>
              {notifications.length === 0 && (
                <Text style={styles.notifEmpty}>Aucune notification pour le moment.</Text>
              )}
              {notifications.map((n) => (
                <View key={n.id} style={[styles.notifRow, !n.read && styles.notifRowUnread]}>
                  <Text style={styles.notifTitle}>{n.title}</Text>
                  <Text style={styles.notifMessage}>{n.message}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  center:    { flex: 1, backgroundColor: T.bg, justifyContent: "center", alignItems: "center" },

  topStack: { position: "absolute", top: 50, left: 16, right: 16 },

  topOverlay:   {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: T.surface,
    borderRadius: 18, paddingHorizontal: 16, paddingVertical: 12, marginBottom: 10,
    borderWidth: 1, borderColor: T.border,
  },
  pageTitle:    { color: T.text, fontSize: 16, fontWeight: "900" },
  subtitleRow:  { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  pageSubtitle: { color: T.textMuted, fontSize: 12, flexShrink: 1 },

  scanBadge:     { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  scanBadgeText: { color: "#fff", fontSize: 18, fontWeight: "900" },

  bellBtn:        { width: 40, height: 40, borderRadius: 20, backgroundColor: T.bg, justifyContent: "center", alignItems: "center", borderWidth: 1, borderColor: T.border },
  bellBadge:      { position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: DANGER, justifyContent: "center", alignItems: "center", paddingHorizontal: 4 },
  bellBadgeText:  { color: "#fff", fontSize: 10, fontWeight: "900" },

  switchBox:   { height: 40, minWidth: 52, justifyContent: "center", alignItems: "center" },
  switchInner: { transform: [{ scale: 0.85 }] },

  statsRow:  { flexDirection: "row", gap: 8, marginBottom: 8 },
  statTile:  { flex: 1, backgroundColor: T.surface, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 6, alignItems: "center", borderWidth: 1 },
  statValue: { fontSize: 22, fontWeight: "900", marginBottom: 2 },
  statLabel: { color: T.textMuted, fontSize: 11, fontWeight: "700" },

  incomingPill: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center",
    backgroundColor: T.surface, borderRadius: 14, borderWidth: 1, borderColor: T.border,
    paddingHorizontal: 12, paddingVertical: 7, marginBottom: 8,
  },
  incomingText: { color: T.text, fontSize: 12, fontWeight: "700", marginLeft: 6 },
  locateBtn:    { marginLeft: 10, justifyContent: "center", alignItems: "center" },
  legendDot:    { width: 10, height: 10, borderRadius: 5 },

  markerPinWrap:  { width: 44, height: 56, alignItems: "center", justifyContent: "flex-start" },
  markerPinImage: { width: 90, height: 70 },
  markerPinLabelWrap: {
    position: "absolute", top: 6, left: 0, right: 0,
    alignItems: "center", justifyContent: "center",
  },
  markerPinLabel: { fontWeight: "900", fontSize: 13, textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },

  aiAlertCard:        { backgroundColor: T.isDark ? "rgba(234,179,8,0.18)" : "rgba(234,179,8,0.16)", borderWidth: 1, borderColor: WARNING, borderRadius: 14, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  aiAlertText:        { color: WARNING, fontWeight: "700", fontSize: 13, flex: 1 },
  aiAlertDismiss:     { paddingLeft: 12 },
  aiAlertDismissText: { color: WARNING, fontSize: 16, fontWeight: "900" },

  cashCard:  { position: "absolute", left: 16, right: 16, bottom: 210, maxHeight: 190, backgroundColor: T.surface, borderRadius: 18, borderWidth: 1, borderColor: T.border, padding: 12, ...SHADOW },
  cashTitle: { color: T.text, fontSize: 14, fontWeight: "900", marginBottom: 6 },
  cashRow:   { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8 },

  notifOverlay:      { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  notifModal:        { backgroundColor: T.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "70%", paddingBottom: 24 },
  notifHeader:       { flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 20, borderBottomWidth: 1, borderBottomColor: T.border },
  notifHeaderTitle:  { color: T.text, fontSize: 16, fontWeight: "900" },
  notifClose:        { color: T.textMuted, fontSize: 18, fontWeight: "700" },
  notifList:         { paddingHorizontal: 20, paddingTop: 10 },
  notifEmpty:        { color: T.textMuted, fontSize: 13, textAlign: "center", paddingVertical: 30 },
  notifRow:          { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: T.border },
  notifRowUnread:    { backgroundColor: T.isDark ? "rgba(59,130,246,0.06)" : "rgba(59,130,246,0.08)" },
  notifTitle:        { color: T.text, fontSize: 13, fontWeight: "800", marginBottom: 3 },
  notifMessage:      { color: T.textMuted, fontSize: 12 },
});
