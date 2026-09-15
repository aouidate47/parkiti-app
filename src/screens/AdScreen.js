// ─────────────────────────────────────────────
//  AD SCREEN
//  Mandatory 10-second ad before parking lots info, navigate, reserve buttens load 
// ─────────────────────────────────────────────

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Linking,
  AppState,
} from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { COLORS } from "../config/theme";
import { Ionicons } from '@expo/vector-icons';

const ADS = [
  { source: require("../../assets/glovoAd.mp4"),   url: "https://glovoapp.com" },
  { source: require("../../assets/orangeAd2.mp4"), url: "https://orange.ma" },
  { source: require("../../assets/orangeAd.mp4"),  url: "https://orange.ma" },
];

export default function AdScreen({ navigation, route }) {
  const randomAd = useMemo(
    () => ADS[Math.floor(Math.random() * ADS.length)],
    []
  );

  const { nextScreen, params } = route.params || {};

  // FIX: single countdown state — canSkip is derived, not separate state
  const [countdown, setCountdown] = useState(10);
  const canSkip = countdown === 0;

  // FIX: track mounted state so AppState listener doesn't call player after unmount
  const isMounted = useRef(true);

  const player = useVideoPlayer(randomAd.source, (p) => {
    p.loop = true;
    p.muted = false;
    p.play();
  });

  const handleAdClick = () => {
    Linking.openURL(randomAd.url);
  };

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  // FIX: guard isMounted before calling player.play() to avoid post-unmount crash
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && isMounted.current) {
        player.play();
      }
    });

    return () => subscription.remove();
  }, [player]);

  const handlePasser = () => {
  if (!canSkip) return;
  if (nextScreen === "GuardDashboard") {
    navigation.replace("GuardDashboard", params || {});
  } else if (nextScreen === "DriverMap") {
    navigation.navigate("DriverMap", { ...params, adWatched: true, fromAd: true });
  } else {
    console.warn("AdScreen: unknown nextScreen →", nextScreen);
    navigation.navigate("DriverMap", { adWatched: true, fromAd: true }); // safe fallback
  }
};
  const [muted, setMuted] = useState(false);
  const toggleMute = () => {
  const newMuted = !muted;
      player.muted = newMuted;
      setMuted(newMuted);
  };
  return (
    <View style={styles.container}>

      {/* Video — clickable to open advertiser site */}
      <TouchableOpacity
        style={styles.adVideo}
        onPress={handleAdClick}
        activeOpacity={1}
      >
        <VideoView
          player={player}
          style={styles.adVideo}
          contentFit="cover"
          nativeControls={false}
        />
      </TouchableOpacity>

{/* Top bar */}
<View style={styles.topBar}>
  <Text style={styles.topLabel}>PUB</Text>
  <View style={styles.topBarRight}>
    <TouchableOpacity style={styles.soundPill} onPress={toggleMute}>
      <Ionicons 
        name={muted ? "volume-mute" : "volume-high"} 
        size={18} 
        color="#ffffff" 
      />
    </TouchableOpacity>
    <View style={styles.timerPill}>
      <Text style={styles.timerText}>
        {countdown > 0 ? `${countdown}s` : "✓"}
      </Text>
    </View>
  </View>
</View>
      {/* Footer — skip button */}
      {/* FIX: both labels are now French */}
      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.ctaButton, !canSkip && styles.ctaDisabled]}
          onPress={handlePasser}
          disabled={!canSkip}
        >
          <Text style={styles.ctaText}>
            {canSkip ? "Passer" : `Passer dans ${countdown}s`}
          </Text>
        </TouchableOpacity>
      </View>

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  adVideo: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: "100%",
    height: "100%",
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 24,
    paddingTop: 50,
  },
  topLabel: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.2,
  },
  topBarRight: {
  flexDirection: "row",
  alignItems: "center",
  gap: 8,
  },
  timerPill: {
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  timerText: {
    color: "#ffffff",
    fontWeight: "700",
  },
  soundPill: {
  backgroundColor: 'rgba(0,0,0,0.5)',
  borderRadius: 16,
  paddingHorizontal: 14,
  paddingVertical: 8,
 }, 
 soundIcon: {
  fontSize: 13,
 },
  footer: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    padding: 24,
    paddingBottom: 40,
  },
  ctaButton: {
    backgroundColor: "#C0F01F",
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
  },
  ctaText: {
    color: COLORS.background,
    fontWeight: "800",
    fontSize: 15,
  },
  ctaDisabled: {
    backgroundColor: "rgba(255,255,255,0.3)",
  },
});