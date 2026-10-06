// src/config/mapStyle.js
// Shared Google Maps night style, used by DriverMapScreen and GuardDashboard.
export const DARK_MAP_STYLE = [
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