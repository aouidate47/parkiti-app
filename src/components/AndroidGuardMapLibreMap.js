import React, {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
} from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
} from "@maplibre/maplibre-react-native";
import CarIcon from "./CarIcon";

const OPEN_FREE_MAP_DARK_STYLE = "https://tiles.openfreemap.org/styles/dark";
const OPEN_FREE_MAP_LIGHT_STYLE = "https://tiles.openfreemap.org/styles/bright";
const MAP_PADDING = { top: 0, right: 0, bottom: 0, left: 0 };
const ATTRIBUTION_POSITION = { bottom: 12, right: 12 };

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

const pointsToBounds = (points) => {
  if (!Array.isArray(points) || points.length === 0) return null;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  points.forEach((point) => {
    if (point?.latitude == null || point?.longitude == null) return;
    west = Math.min(west, point.longitude);
    south = Math.min(south, point.latitude);
    east = Math.max(east, point.longitude);
    north = Math.max(north, point.latitude);
  });
  if (!Number.isFinite(west) || !Number.isFinite(south)) return null;
  if (west === east) {
    west -= 0.00005;
    east += 0.00005;
  }
  if (south === north) {
    south -= 0.00005;
    north += 0.00005;
  }
  return [west, south, east, north];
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

const AndroidGuardMapLibreMap = forwardRef(function AndroidGuardMapLibreMap(
  {
    initialRegion,
    lotPoint,
    lotPin,
    lotLabel,
    drivers = [],
    styles,
    isDarkTheme,
    onMapReady,
  },
  ref
) {
  const cameraRef = useRef(null);

  const initialViewState = useMemo(() => {
    const bounds = regionToBounds(initialRegion);
    return bounds
      ? { bounds, padding: MAP_PADDING }
      : { center: [-7.9825, 31.6315], zoom: 13 };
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
        cameraRef.current.fitBounds(bounds, {
          padding: MAP_PADDING,
          duration,
        });
      },
      fitToCoordinates(coordinates, options = {}) {
        const bounds = pointsToBounds(coordinates);
        if (!bounds || !cameraRef.current) return;
        cameraRef.current.fitBounds(bounds, {
          padding: options.edgePadding ?? MAP_PADDING,
          duration: options.animated === false ? 0 : 500,
        });
      },
    }),
    []
  );

  return (
    <Map
      style={StyleSheet.absoluteFill}
      mapStyle={
        isDarkTheme ? OPEN_FREE_MAP_DARK_STYLE : OPEN_FREE_MAP_LIGHT_STYLE
      }
      androidView="texture"
      compass={false}
      attribution
      attributionPosition={ATTRIBUTION_POSITION}
      logo={false}
      touchRotate={false}
      touchPitch={false}
      onDidFinishLoadingStyle={() => onMapReady?.()}
    >
      <Camera ref={cameraRef} initialViewState={initialViewState} />

      {drivers.map((driver) => {
        const shape = toGeoJSONLine(driver.routeCoordinates);
        if (!shape) return null;
        return (
          <GeoJSONSource
            key={`guard-route-${driver.id}`}
            id={`guard-route-${driver.id}`}
            data={shape}
          >
            <Layer
              id={`guard-route-line-${driver.id}`}
              type="line"
              paint={{
                "line-color": driver.color,
                "line-width": 4,
              }}
              layout={{ "line-cap": "round", "line-join": "round" }}
            />
          </GeoJSONSource>
        );
      })}

      {lotPoint && (
        <Marker
          id="guard-lot"
          lngLat={[lotPoint.longitude, lotPoint.latitude]}
        >
          <View style={styles.markerPinWrap}>
            <Image
              source={lotPin}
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
                {lotLabel}
              </Text>
            </View>
          </View>
        </Marker>
      )}

      {drivers.map((driver) => (
        <Marker
          key={`guard-driver-${driver.id}`}
          id={`guard-driver-${driver.id}`}
          lngLat={[driver.lng, driver.lat]}
        >
          <View
            style={{
              transform: [{ rotate: `${driver.heading || 0}deg` }],
            }}
          >
            <CarIcon width={24} height={36} />
          </View>
        </Marker>
      ))}
    </Map>
  );
});

export default AndroidGuardMapLibreMap;
