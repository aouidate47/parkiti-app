// components/CarIcon.js
// Shared by DriverMapScreen and GuardDashboardContent.
import React from "react";
import Svg, { Rect, Ellipse, Defs, LinearGradient, Stop } from "react-native-svg";
import { ACCENT } from "../config/theme";

// Default size matches the old driver-screen icon (34 x 52).
// The guard map passes a smaller size, e.g. <CarIcon width={24} height={36} />.
function CarIcon({ width = 34, height = 52 }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 36 54">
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
  );
}

export default React.memo(CarIcon);