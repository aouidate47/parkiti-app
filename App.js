import React, { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { isRunningInExpoGo } from "expo";
import * as Device from "expo-device";
import appConfig from "./app.json";
import { useFonts, Fredoka_500Medium, Fredoka_700Bold } from "@expo-google-fonts/fredoka";
import { ArchivoBlack_400Regular } from "@expo-google-fonts/archivo-black";
import { Anton_400Regular } from "@expo-google-fonts/anton";
import * as SplashScreen from "expo-splash-screen";
import AppNavigator from "./src/navigation/AppNavigator";
import { StripeProvider } from "@stripe/stripe-react-native";
import { Text, Platform } from "react-native";
import { LangProvider } from "./src/config/i18n";
import { auth } from "./src/config/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { saveExpoPushToken } from "./src/services/auth";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

if (Platform.OS === "android") {
  Text.defaultProps = Text.defaultProps || {};
  Text.defaultProps.style = [
    { includeFontPadding: false },
    Text.defaultProps.style,
  ];
}

SplashScreen.preventAutoHideAsync();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Fredoka_500Medium,
    Fredoka_700Bold,
    ArchivoBlack_400Regular,
    Anton_400Regular,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) return;
      if (!Device.isDevice || (Platform.OS === "android" && isRunningInExpoGo())) return;

      try {
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "Réservations", importance: Notifications.AndroidImportance.HIGH,
          });
        }
        const { status } = await Notifications.requestPermissionsAsync();
        if (status !== "granted") return;

        const token = (await Notifications.getExpoPushTokenAsync({ projectId: appConfig.expo.extra.eas.projectId })).data;
        if (token && auth.currentUser?.uid === currentUser.uid) {
          await saveExpoPushToken(currentUser.uid, token);
        }
      } catch (e) {
        console.error("push registration error:", e);
      }
    });

    return unsubscribe;
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <LangProvider defaultLang="fr">
      <StripeProvider publishableKey="pk_test_51TiK79JlbGB9KA8RFQrc8quD9OT9nJMflnUFqD9QBpOTwvcLS7wmtb4QIE6fONcXZrX1y18uLI30dbRMWrnmnD7G00mPjWz9Pk">
        <StatusBar style="light" />
        <AppNavigator />
      </StripeProvider>
    </LangProvider>
  );
}
