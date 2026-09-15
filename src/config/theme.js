// src/config/theme.js
import { useColorScheme } from "react-native";

export const ACCENT = "#C0F01F";

export const DARK = {
  isDark:       true,
  bg:           "#4e4b4b",
  surface:      "#161b22",
  surfaceAlt:   "#1c2128",
  border:       "#21262d",
  borderMid:    "#30363d",
  text:         "#FFFFFF",
  textMuted:    "#6b7280",
  textSub:      "#4b5563",
  markerText:   "#0D1117",
  lotRowActive: "rgba(122,244,57,0.05)",
  badgeAI:      "rgba(122,244,57,0.15)",
  closedPill:   "#1f2937",
  closedText:   "#9ca3af",
  capacityTrack:"#21262d",
  selectBorder: "#30363d",
  navBannerBorder:"rgba(122,244,57,0.2)",
  routeLine:    ACCENT,
  adBorder:     "rgba(122,244,57,0.25)",
  toastBorder:  ACCENT,
  overlay:      "rgba(0,0,0,0.75)",
  ticketBg:     "#fff",
  ticketHeader: "#0D1117",
  ticketText:   "#fff",
  ticketSub:    "#6b7280",
  ticketCode:   "#374151",
  ticketInfo:   "#6b7280",
  ticketDivider:"#e5e7eb",
  gpsBtn:       "rgba(122,244,57,0.1)",
  gpsBorder:    "rgba(122,244,57,0.3)",
  fromToRow:    "#0D1117",
  markerClosed: "#374151",
  brandAccent:  "#C0F01F",        
  decorTop:     "rgba(255,255,255,0.10)", 
  decorBottom:  "rgba(255,255,255,0.07)", 
};

export const LIGHT = {
  isDark:       false,
  bg:           "#EDF3E7",   
  surface:      "#ffffff",
  surfaceAlt:   "#F5F9F2",  
  border:       "#D0E1C7",   
  borderMid:    "#AECC9E",   
  text:         "#0B0E12",   
  textMuted:    "#3B6D11",   
  textSub:      "#6B7280",
  markerText:   "#0D1117",
  lotRowActive: "rgba(47,102,19,0.08)",
  badgeAI:      "rgba(47,102,19,0.14)",
  closedPill:   "#F1F3F5",
  closedText:   "#6B7280",
  capacityTrack:"#D0E1C7",
  selectBorder: "#AECC9E",
  navBannerBorder:"rgba(47,102,19,0.3)",
  routeLine:    "#2F6613",  
  adBorder:     "rgba(47,102,19,0.25)",
  toastBorder:  "#2F6613",
  overlay:      "rgba(0,0,0,0.55)",
  ticketBg:     "#fff",
  ticketHeader: "#0D1117",
  ticketText:   "#fff",
  ticketSub:    "#6b7280",
  ticketCode:   "#374151",
  ticketInfo:   "#6b7280",
  ticketDivider:"#e5e7eb",
  gpsBtn:       "rgba(47,102,19,0.10)",
  gpsBorder:    "rgba(47,102,19,0.3)",
  fromToRow:    "#EDF3E7",
  markerClosed: "#9CA3AF",
  brandAccent:  "#2F6613",  
  decorTop:     "rgba(0,0,0,0.05)",
  decorBottom:  "rgba(0,0,0,0.03)",
};


export function useTheme() {
  const scheme = useColorScheme();
  return scheme === "dark" ? DARK : LIGHT;
}

export const COLORS = {
  background: "#090B11",
  page: "#10141D",
  surface: "#161A25",
  surfaceLight: "#1E2430",
  surfaceSoft: "#222A37",
  accent: "#7AF439",
  accentStrong: "#5FDD23",
  accentSoft: "#9EEB6C",
  text: "#F6F9FF",
  textSoft: "#9CA7B7",
  textMuted: "#6F7C92",
  border: "#29334B",
  danger: "#FF5B65",
  success: "#47D77A",
  info: "#4F8BFF",
};

export const SHADOW = {
  shadowColor: "#000",
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.18,
  shadowRadius: 16,
  elevation: 8,
};