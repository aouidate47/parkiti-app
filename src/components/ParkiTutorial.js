import React, { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";
import { createAudioPlayer } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import { useTheme } from "../config/theme";
import ParkiMascot from "./ParkiMascot";

const PIP_WAV_BASE64 = "UklGRvQCAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YdACAADm1WITQrjtpDIbeN3Xbho8q+ivQRtoz9yBJjGV4b9XHlO635o4KHnSz3QoPZzbtVUlWrjYlz4td8rLezE9ktO5YixRqNOkTy9muM6QQjd6w8R+OkGLyLluN02Zyq1iN1ijyaJZOWOrxphSPGywwpBOQHOzvopMRHi0u4ZLR3y1uINMSX60tYJNS36ytIJPTX2ws4RRTXuts4dVTXeps4tZTXOks5BeTm2espVlT2iYsZtsUWKPrqF1VF2GqaZ/WVl8o6mJYVZym6qSaldpkKibdlphhKOigmFceJuljmtbbY+kmHdeZIKen4VmX3WUopFyX2mHnpuAZmN5lZ+OcWJsiJyYgGhleZOcjnRkbYWZmINsZnaOmpB5aGuAlJiIcWhyiJeTgG1qeY2XjXlrbn+RlYh1a3KEk5KDcmx2iJOPf3BueoqTjHxwcH2Mkop6cHJ/jJCIeXBzgI2PhnlxdIGMjoZ5cnWBjI6FeXJ2gIuNhnpzdoCKjIZ7dHZ/iIyHfXV2fYeLh353dnyFioiAeHZ7g4mJgnp3eYGHiYR9eHl+hYiGf3l4fIOHh4J7eHuAhoeEfnp6foSHhYB7enyBhYaDfnp7foOGhYF8e3yAhIWDf3x7foKFhIF+fHx/g4SDgH18fYCDhIJ/fXx+gYODgX99fX+Bg4OBf319f4KDgoF+fX6AgoOCgH9+foCBgoKAf35+gIGCgoB/fn6AgYKCgH9+f3+BgYGBf39/f4CBgYGAf39/gIGBgYB/f3+AgYGBgIB/f4CAgYGAgH9/gICAgYGAgH9/gICAgYCAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=";

const TUTORIAL_KEYS = {
  general: "parki_tutorial_live_v2",
  login: "parki_login_tutorial_live_v3",
  driver: "parki_driver_tutorial_live_v3",
};

const TOUR_STEPS = {
  general: [
    {
      label: "Welcome",
      message: "Hi! I'm Parki. Let me show you how PARKITI works.",
      icon: "car-sport-outline",
      illustration: "PARKITI",
      illustrationType: "brand",
    },
    {
      label: "Find",
      message: "Find available parking spots near you.",
      icon: "map-outline",
      illustration: "Available spots",
      illustrationType: "simple",
    },
    {
      label: "Reserve",
      message: "Reserve your spot and choose an available payment method.",
      icon: "calendar-outline",
      illustration: "Your reservation",
      illustrationType: "simple",
    },
    {
      label: "Scan",
      message: "Scan the QR code if required at your parking location.",
      icon: "qr-code-outline",
      illustration: "Parking ticket",
      illustrationType: "simple",
    },
    {
      label: "Done",
      message: "You're ready! Let's find your parking spot.",
      icon: "checkmark-circle-outline",
      illustration: "Ready to go",
      illustrationType: "simple",
    },
  ],
  login: [
    {
      label: "Email or phone",
      message: "Hi, I'm Parki! Enter your email or phone number here. When you're done, I'll show you the password box.",
      icon: "car-sport-outline",
      target: "email",
      advanceOnInputComplete: true,
    },
    {
      label: "Password",
      message: "Now enter your password here. When you finish, I'll point out the sign-in button.",
      icon: "lock-closed-outline",
      target: "password",
      advanceOnInputComplete: true,
    },
    {
      label: "Sign in",
      message: "Tap SE CONNECTER to sign in. New to PARKITI? The registration link is just below.",
      icon: "checkmark-circle-outline",
      target: "submit",
    },
    {
      label: "Register",
      message: "If you don't have an account yet, tap Pas de compte ? S'inscrire to create one.",
      icon: "person-add-outline",
      target: "register",
    },
  ],
  driver: [
    {
      label: "Search",
      message: "Type a neighborhood, address, or parking name here to find places and parking lots.",
      icon: "search-outline",
      target: "search",
    },
    {
      label: "Parking list",
      message: "This list shows nearby lots, available spaces, distance, and price. Tap a lot to select it.",
      icon: "location-outline",
      target: "parkingList",
    },
    {
      label: "Navigate",
      message: "Tap Navigate to start directions to your selected lot. This does not reserve a spot.",
      icon: "navigate-outline",
      target: "navigate",
    },
    {
      label: "Reserve",
      message: "Tap Reserve to choose a duration and payment method, then confirm. Your ticket appears next; show its QR if the lot asks.",
      icon: "qr-code-outline",
      target: "reserve",
    },
    {
      label: "Menu",
      message: "Open this menu for History, Saved Places, Wallet, Notifications, Security, Settings, Help, and Support.",
      icon: "menu-outline",
      target: "menu",
    },
  ],
};

export function useParkiTutorial(autoShow = false, tour = "general") {
  const [visible, setVisible] = useState(false);
  const storageKey = TUTORIAL_KEYS[tour] || TUTORIAL_KEYS.general;

  useEffect(() => {
    if (!autoShow) return undefined;
    let active = true;
    AsyncStorage.getItem(storageKey)
      .then((completed) => {
        if (active && completed !== "true") setVisible(true);
      })
      .catch(() => {
        if (active) setVisible(true);
      });
    return () => { active = false; };
  }, [autoShow, storageKey]);

  const complete = async () => {
    setVisible(false);
    try {
      await AsyncStorage.setItem(storageKey, "true");
    } catch (error) {
      console.warn("Unable to save Parki tutorial status", error);
    }
  };

  return { visible, open: () => setVisible(true), complete };
}

export default function ParkiTutorial({ visible, onComplete, tour = "general", overlayStyle, targetRefs, rootRef, completedInput, onTargetChange }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [pipReady, setPipReady] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const { width } = useWindowDimensions();
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme, width), [theme, width]);
  const steps = TOUR_STEPS[tour] || TOUR_STEPS.general;
  const step = steps[stepIndex];
  const lastStep = stepIndex === steps.length - 1;
  const pipRef = React.useRef(null);
  const pop = React.useRef(new Animated.Value(0.84)).current;
  const travel = React.useRef(new Animated.ValueXY({ x: 0, y: 104 })).current;
  const [pointingDown, setPointingDown] = useState(false);
  const lastInputToken = React.useRef(0);
  const isTargetedTour = Boolean(targetRefs && rootRef);

  useEffect(() => {
    if (visible) setStepIndex(0);
  }, [visible]);

  useEffect(() => {
    onTargetChange?.(visible ? step.target : null);
  }, [visible, step, onTargetChange]);

  useEffect(() => {
    let active = true;
    let player;
    const uri = `${FileSystem.cacheDirectory}parki-pip.wav`;
    FileSystem.writeAsStringAsync(uri, PIP_WAV_BASE64, {
      encoding: FileSystem.EncodingType.Base64,
    }).then(() => {
      if (!active) return;
      player = createAudioPlayer({ uri });
      player.volume = 0.28;
      pipRef.current = player;
      setPipReady(true);
    }).catch((error) => console.warn("Parki pip sound unavailable", error));
    return () => {
      active = false;
      player?.remove();
      pipRef.current = null;
    };
  }, []);

  useEffect(() => {
    const targetRef = step.target && targetRefs?.current?.[step.target];
    const root = rootRef?.current;
    if (!visible || !targetRef?.measureInWindow || !root?.measureInWindow) {
      return undefined;
    }

    let active = true;
    let firstFrame;
    let secondFrame;
    const measure = () => {
      if (!active) return;
      root.measureInWindow((rootX, rootY, rootWidth, rootHeight) => {
        targetRef.measureInWindow((targetX, targetY, _targetWidth, targetHeight) => {
          if (!active) return;
          const targetTop = targetY - rootY;
          const coachHeight = Math.min(170, 112 + Math.ceil(step.message.length / 38) * 18);
          const below = targetTop + targetHeight + coachHeight + 12 <= rootHeight - 8;
          const desiredTop = below
            ? targetTop + targetHeight + 8
            : targetTop - coachHeight - 8;
          const top = Math.max(8, Math.min(rootHeight - coachHeight - 8, desiredTop));
          const coachWidth = Math.min(360, rootWidth - 24);
          const desiredLeft = targetX - rootX + _targetWidth / 2 - coachWidth / 2;
          const left = Math.max(12, Math.min(rootWidth - coachWidth - 12, desiredLeft));
          setPointingDown(!below);
          travel.stopAnimation();
          Animated.spring(travel, {
            toValue: { x: left, y: top },
            speed: 18,
            bounciness: 5,
            useNativeDriver: true,
          }).start();
        });
      });
    };

    firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(measure);
    });
    return () => {
      active = false;
      cancelAnimationFrame(firstFrame);
      if (secondFrame != null) cancelAnimationFrame(secondFrame);
      travel.stopAnimation();
    };
  }, [visible, step, targetRefs, rootRef, travel]);

  useEffect(() => {
    if (!visible) return undefined;
    if (reduceMotion) {
      pop.setValue(1);
    } else {
      pop.setValue(0.82);
      Animated.spring(pop, { toValue: 1, speed: 20, bounciness: 8, useNativeDriver: true }).start();
    }
    if (pipReady && pipRef.current) {
      const player = pipRef.current;
      if (player.isLoaded) player.seekTo(0).then(() => player.play()).catch(() => {});
      else player.play();
    }
  }, [visible, stepIndex, pipReady, pop, reduceMotion]);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (active) setReduceMotion(enabled);
    }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const next = () => {
    if (lastStep) onComplete();
    else setStepIndex((current) => Math.min(current + 1, steps.length - 1));
  };

  useEffect(() => {
    if (!completedInput || completedInput.token === lastInputToken.current) return;
    lastInputToken.current = completedInput.token;
    if (step.target === completedInput.field && step.advanceOnInputComplete) next();
  }, [completedInput, step, next]);

  if (!visible) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[
        styles.coachWrap,
        isTargetedTour ? styles.targetedCoach : overlayStyle,
      ]}
    >
      <Animated.View
        accessibilityLiveRegion="polite"
        accessibilityLabel={`Parki says: ${step.message}`}
        style={[styles.coachRow, { transform: [{ translateX: isTargetedTour ? travel.x : 0 }, { translateY: isTargetedTour ? travel.y : 0 }, { scale: pop }] }]}
      >
        <ParkiMascot
          accessibilityLabel={`Parki pointing toward ${step.label}`}
          pointing={pointingDown ? "down" : "up"}
          style={styles.mascot}
        />
        <View style={styles.coachCopy}>
          <Text style={styles.message}>{step.message}</Text>
          <View style={styles.coachControls}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Previous tip"
              onPress={() => setStepIndex((current) => Math.max(0, current - 1))}
              disabled={stepIndex === 0}
              style={styles.coachControlButton}
              hitSlop={6}
            >
              <Text style={[styles.controlText, stepIndex === 0 && styles.disabledControl]}>Back</Text>
            </TouchableOpacity>
            <Text style={styles.stepCount}>{stepIndex + 1}/{steps.length}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Skip tips" onPress={onComplete} style={styles.coachControlButton} hitSlop={6}>
              <Text style={styles.controlText}>Skip</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={lastStep ? "Finish tips" : "Next tip"} onPress={next} style={styles.coachControlButton} hitSlop={6}>
              <Text style={styles.controlText}>{lastStep ? "Done" : "Next"}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

export function ParkiTutorialLauncher({ autoShow = false, label = "Take a quick tour", style, overlayStyle, targetRefs, rootRef, completedInput, onTargetChange, tour = "general", showButton = true }) {
  const theme = useTheme();
  const tutorial = useParkiTutorial(autoShow, tour);

  return (
    <>
      {showButton && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={tutorial.open}
          style={[
            {
              minHeight: 44,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              paddingHorizontal: 12,
            },
            style,
          ]}
        >
          <Ionicons name="help-circle-outline" size={18} color={theme.brandAccent} />
          <Text style={{ color: theme.brandAccent, fontSize: 13, fontWeight: "800" }}>{label}</Text>
        </TouchableOpacity>
      )}
      <ParkiTutorial
        visible={tutorial.visible}
        onComplete={tutorial.complete}
        tour={tour}
        overlayStyle={overlayStyle}
        targetRefs={targetRefs}
        rootRef={rootRef}
        completedInput={completedInput}
        onTargetChange={onTargetChange}
      />
    </>
  );
}

const makeStyles = (theme, width) => StyleSheet.create({
  coachWrap: { backgroundColor: "transparent" },
  targetedCoach: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 55 },
  coachRow: { width: Math.min(360, width - 24), flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "transparent" },
  mascot: { width: Math.min(104, Math.max(84, width * 0.27)), height: Math.min(96, Math.max(72, width * 0.25)), flexShrink: 0 },
  coachCopy: { flex: 1, minWidth: 0, paddingHorizontal: 4 },
  message: {
    color: theme.text,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.25)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  coachControls: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 14, marginTop: 3 },
  coachControlButton: { minHeight: 32, justifyContent: "center" },
  stepCount: { color: theme.textMuted, fontSize: 10, fontWeight: "700" },
  controlText: { color: theme.brandAccent, fontSize: 11, fontWeight: "900", paddingVertical: 5 },
  disabledControl: { opacity: 0.35 },
});