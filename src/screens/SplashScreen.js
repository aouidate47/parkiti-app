import React, { useRef, useEffect } from "react";
import { View, Text, StyleSheet, StatusBar } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { setAudioModeAsync } from "expo-audio"; // or expo-av equivalent

const SPLASH_TIMEOUT_MS = 5000;

export default function IntrologScreen({ onVideoEnd }) {
  const calledRef = useRef(false);

  const done = () => {
    if (calledRef.current) return;
    calledRef.current = true;
    onVideoEnd?.();
  };

  const player = useVideoPlayer(require("../../assets/introlog.mp4"), (p) => {
    p.loop  = false;
    p.muted = false; // only if you actually want sound
    p.play();
  });

  // Configure audio session so sound plays even if the phone is on silent (iOS)
  useEffect(() => {
    setAudioModeAsync({ playsInSilentModeIOS: true });
  }, []);

  useEffect(() => {
    const t = setTimeout(done, SPLASH_TIMEOUT_MS);

    const sub = player.addListener("playingChange", (e) => {
      if (!e.isPlaying && player.currentTime > 0.05) done();
    });

    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, []);

  return (
    <View style={s.container}>
      <StatusBar hidden />
      <VideoView
        player={player}
        style={s.video}
        contentFit="cover"
        nativeControls={false}
      />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  video: { flex: 1, width: "100%", height: "100%" },
});