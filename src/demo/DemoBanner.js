import React from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { DEMO_OTP, isDemoMode } from "./isDemoMode";

export default function DemoBanner() {
  if (!isDemoMode()) return null;
  return (
    <View pointerEvents="none" style={styles.banner}>
      <Text style={styles.text}>MODE DÉMO · OTP {DEMO_OTP}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    top: Platform.OS === "ios" ? 52 : 34,
    alignSelf: "center",
    zIndex: 9999,
    elevation: 9999,
    backgroundColor: "#C5F135",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  text: {
    color: "#172005",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
});
