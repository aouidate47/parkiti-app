import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from "@maplibre/maplibre-react-native";
import { Ionicons } from "@expo/vector-icons";

const OPEN_FREE_MAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const MAP_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };
const ATTRIBUTION_POSITION = { top: 260, right: 12 };
const COMPASS_POSITION = { top: 215, right: 12 };

const PIN_BLACK = require("../assets/pincolors/blackcolor.webp");

const overlayStyles = StyleSheet.create({
  userLocationDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#1A73E8",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  userLocationHeading: {
    position: "absolute",
    top: -7,
    left: 6,
    width: 0,
    height: 0,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderBottomWidth: 7,
    borderLeftColor: "transparent",
    borderRightColor: "transparent",
    borderBottomColor: "#1A73E8",
  },
});

const regionToBounds = (region) => {
  if (!region) return null;
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;
  if (
    latitude == null ||
    longitude == null ||
    latitudeDelta == null ||
    longitudeDelta == null
  ) {
    return null;
  }
  return [
    longitude - longitudeDelta / 2,
    latitude - latitudeDelta / 2,
    longitude + longitudeDelta / 2,
    latitude + latitudeDelta / 2,
  ];
};

const toGeoJSONLine = (coords) => {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  return {
    type: "Feature",
    properties: {},
    geometry: {
      type: "LineString",
      coordinates: coords.map((point) => [point.longitude, point.latitude]),
    },
  };
};

const AndroidMapLibreMap = forwardRef(function AndroidMapLibreMap(
  {
    initialRegion,
    lots = [],
    savedLotIds,
    routeCoords = [],
    traveledPath = [],
    userLocation,
    userHeading = 0,
    onSelectLot,
    onLongPressLot,
    onPanDrag,
    theme,
    styles,
    t,
    isDarkTheme,
    getAvailabilityPin,
  },
  ref
) {
  const cameraRef = useRef(null);

  const initialViewState = useMemo(() => {
    const bounds = regionToBounds(initialRegion);
    return bounds ? { bounds, padding: MAP_PADDING } : { center: [-7.9825, 31.6315], zoom: 13 };
  }, [
    initialRegion?.latitude,
    initialRegion?.longitude,
    initialRegion?.latitudeDelta,
    initialRegion?.longitudeDelta,
  ]);

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion(region, duration = 500) {
        const bounds = regionToBounds(region);
        if (!bounds || !cameraRef.current) return;
        cameraRef.current.fitBounds(bounds, MAP_PADDING, duration);
      },
      animateCamera(camera, options = {}) {
        const center = camera?.center;
        if (!center || !cameraRef.current) return;
        cameraRef.current.easeTo({
          center: [center.longitude, center.latitude],
          bearing: camera.heading ?? undefined,
          pitch: camera.pitch ?? undefined,
          zoom: camera.zoom ?? undefined,
          duration: options?.duration ?? 500,
        });
      },
    }),
    []
  );

  const routeShape = useMemo(() => toGeoJSONLine(routeCoords), [routeCoords]);
  const traveledShape = useMemo(() => toGeoJSONLine(traveledPath), [traveledPath]);

  const handleRegionChange = useCallback(
    (event) => {
      if (event?.nativeEvent?.userInteraction) onPanDrag?.();
    },
    [onPanDrag]
  );

  return (
    <Map
      style={styles.map}
      mapStyle={OPEN_FREE_MAP_DARK_STYLE}
      androidView="texture"
      compass
      compassPosition={COMPASS_POSITION}
      attribution
      attributionPosition={ATTRIBUTION_POSITION}
      logo={false}
      onRegionIsChanging={handleRegionChange}
    >
      <Camera ref={cameraRef} initialViewState={initialViewState} />

      {traveledShape && (
        <GeoJSONSource id="driver-traveled-path" data={traveledShape}>
          <Layer
            id="driver-traveled-path-line"
            type="line"
            paint={{
              "line-color": theme.textMuted,
              "line-width": 4,
              "line-opacity": 0.55,
            }}
            layout={{ "line-cap": "round", "line-join": "round" }}
          />
        </GeoJSONSource>
      )}

      {routeShape && (
        <GeoJSONSource id="driver-route" data={routeShape}>
          <Layer
            id="driver-route-line"
            type="line"
            paint={{ "line-color": theme.routeLine, "line-width": 5 }}
            layout={{ "line-cap": "round", "line-join": "round" }}
          />
        </GeoJSONSource>
      )}

      {lots
        .filter((lot) => lot.latitude != null && lot.longitude != null)
        .map((lot) => (
          <Marker
            key={lot.id}
            id={String(lot.id)}
            lngLat={[lot.longitude, lot.latitude]}
          >
            <TouchableOpacity
              activeOpacity={0.85}
              delayLongPress={400}
              onPress={() => lot.isOnline !== false && onSelectLot?.(lot)}
              onLongPress={() => onLongPressLot?.(lot)}
              accessibilityRole="button"
              accessibilityLabel={`${t.select} ${lot.name}`}
            >
              <View style={{ alignItems: "center" }}>
                {savedLotIds.has(lot.id) && (
                  <Ionicons
                    name="star"
                    size={12}
                    color="#EAB308"
                    style={{ marginBottom: 2 }}
                  />
                )}
                <View style={styles.markerPinWrap}>
                  <Image
                    source={
                      lot.isOnline === false
                        ? PIN_BLACK
                        : getAvailabilityPin(lot.available, lot.capacity)
                    }
                    style={styles.markerPinImage}
                    resizeMode="contain"
                  />
                  <View style={styles.markerPinLabelWrap} pointerEvents="none">
                    <Text
                      style={[
                        styles.markerPinLabel,
                        { color: isDarkTheme ? "#fff" : "#0D1117" },
                      ]}
                      numberOfLines={1}
                    >
                      {lot.isOnline === false ? t.closed : lot.available}
                    </Text>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          </Marker>
        ))}

      {userLocation && (
        <Marker
          id="driver-user-location"
          lngLat={[userLocation.longitude, userLocation.latitude]}
        >
          <View style={overlayStyles.userLocationDot}>
            <View
              style={[
                overlayStyles.userLocationHeading,
                { transform: [{ rotate: `${userHeading || 0}deg` }] },
              ]}
            />
          </View>
        </Marker>
      )}
    </Map>
  );
});

export default AndroidMapLibreMap;
