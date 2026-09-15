// ─────────────────────────────────────────────
//  SHARED BOTTOM NAV BAR
//  Fixed:
//   - No positional jump on mount (setValue before first paint)
//   - Highlight circle stays locked; only icon changes between screens
//   - Scan and Menu tabs never become "active" visually
// ─────────────────────────────────────────────

import React, { useEffect, useRef, useState } from "react";
import {
  Animated, StyleSheet, Text, TouchableOpacity, View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SHADOW } from "../config/theme";

export const NAV_ITEMS = [
  { id: "home",         icon: "home-outline",      iconActive: "home"       },
  { id: "chat",         icon: "chatbubble-outline", iconActive: "chatbubble" },
  { id: "scan",         icon: "qr-code-outline",   iconActive: "qr-code"    },
  { id: "reservations", icon: "calendar-outline",  iconActive: "calendar"   },
  { id: "menu",         icon: "menu-outline",      iconActive: "menu"       },
];

// Tabs that never get the highlight ring (they open modals, not screens)
const MODAL_TABS = new Set(["scan", "menu"]);

const CIRCLE_SIZE = 50;
const BAR_HEIGHT  = 68;

export default function BottomNavBar({
  activeTab,
  onTabPress,
  reservationCount = 0,
}) {
  const [barWidth, setBarWidth] = useState(0);
  const translateX   = useRef(new Animated.Value(-1000)).current; // off-screen until measured
  const scaleAnims   = useRef(NAV_ITEMS.map(() => new Animated.Value(1))).current;
  const hasPositioned = useRef(false);
  

  // Derive the effective active index, ignoring modal tabs
  const activeIndex = MODAL_TABS.has(activeTab)
    ? -1
    : NAV_ITEMS.findIndex((item) => item.id === activeTab);

  const tabWidth = barWidth > 0 ? barWidth / NAV_ITEMS.length : 0;

  useEffect(() => {
    if (!barWidth || activeIndex < 0) return;

    const target = activeIndex * tabWidth + (tabWidth - CIRCLE_SIZE) / 2;

    if (!hasPositioned.current) {
      // Snap to position instantly on first render — no visible slide from left
      translateX.setValue(target);
      hasPositioned.current = true;
      return;
    }

    Animated.spring(translateX, {
      toValue: target,
      useNativeDriver: true,
      tension: 140,
      friction: 16,
    }).start();
  }, [activeIndex, barWidth, tabWidth]);

  const handlePress = (item, index) => {
    // Bounce animation on every tap
    Animated.sequence([
      Animated.timing(scaleAnims[index], {
        toValue: 0.82,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnims[index], {
        toValue: 1,
        useNativeDriver: true,
        tension: 220,
        friction: 9,
      }),
    ]).start();

    onTabPress(item.id);
  };

  return (
    <View
      style={nb.bar}
      onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
    >
      {/* Sliding highlight circle — only shown when a screen tab is active */}
      {barWidth > 0 && activeIndex >= 0 && (
        <Animated.View
        style={[
        nb.highlightCircle,
       { transform: [{ translateX }] },
         ]}
        />
      )}

      {NAV_ITEMS.map((item, index) => {
        const isActive   = activeTab === item.id && !MODAL_TABS.has(item.id);
        const badgeCount =
          item.id === "reservations" || item.id === "chat"
            ? reservationCount
            : 0;

        return (
          <TouchableOpacity
            key={item.id}
            style={nb.tab}
            onPress={() => handlePress(item, index)}
            activeOpacity={0.7}
          >
            <Animated.View style={{ transform: [{ scale: scaleAnims[index] }] }}>
              <Ionicons
                name={isActive ? item.iconActive : item.icon}
                size={isActive ? 24 : 22}
                color="#000000"
              />
              {badgeCount > 0 && (
                <View style={nb.badge}>
                  <Text style={nb.badgeText}>{badgeCount}</Text>
                </View>
              )}
            </Animated.View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const nb = StyleSheet.create({
  bar: {
    position: "absolute",
    bottom: 20,
    left: 16,
    right: 16,
    height: BAR_HEIGHT,
    backgroundColor: "#C0F01F",
    borderRadius: 34,
    flexDirection: "row",
    alignItems: "center",
    overflow: "visible",
    ...SHADOW,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
  },
  highlightCircle: {
    position: "absolute",
    top: (BAR_HEIGHT - CIRCLE_SIZE) / 2,
    width: CIRCLE_SIZE,
    height: CIRCLE_SIZE,
    borderRadius: CIRCLE_SIZE / 2,
    backgroundColor: "rgba(0,0,0,0.12)",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -10,
    backgroundColor: "#dc2626",
    borderRadius: 8,
    minWidth: 16,
    height: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeText: { color: "#fff", fontSize: 9, fontWeight: "900" },
});