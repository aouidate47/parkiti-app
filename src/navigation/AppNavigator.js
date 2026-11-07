// ─────────────────────────────────────────────
//  NAVIGATION
// ─────────────────────────────────────────────
import React, { useState, useEffect } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { NavigationContainer }        from "@react-navigation/native";
import { createStackNavigator }       from "@react-navigation/stack";
import { onAuthStateChanged }         from "firebase/auth";
import { doc, getDoc }                from "firebase/firestore";
import { auth, db }                   from "../config/firebase";
// DEMO-ONLY
import { isDemoMode } from "../demo/isDemoMode";
import { getDemoProfile } from "../demo/demoAuth";
// END DEMO-ONLY

import IntrologScreen             from "../screens/SplashScreen";
import LoginScreen                from "../screens/LoginScreen";
import RegisterScreen             from "../screens/RegisterScreen";
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import GuardShell                 from "../navigation/GuardShell";        // ← was GuardDashboard
import GuardSetupScreen           from "../screens/GuardSetupScreen";
import DriverMapScreen            from "../screens/DriverMapScreen";
import ReservationScreen          from "../screens/reservationScreen";
import WalletScreen from '../screens/WalletScreen';
import RequestDriverHistoryScreen from "../screens/RequestDriverHistoryScreen";
import SupportScreen              from "../screens/SupportScreen";
import SettingsScreen             from "../screens/SettingsScreen";
import SecurityScreen             from "../screens/SecurityScreen";
import SavedPlacesScreen          from "../screens/SavedPlacesScreen";
import HelpDriverScreen           from "../screens/HelpDriverScreen";
import HelpGuardScreen            from "../screens/HelpGuardScreen";
import HomeScreen                 from "../screens/HomeScreen";
import NotificationScreen         from "../screens/NotificationScreen";
import ChatScreen                 from "../screens/ChatScreen";
import ProfileInfoScreen          from "../screens/ProfileInfoScreen";
// GuardChatsScreen and RequestGuardHistoryScreen are no longer
// registered here — they're tabs inside GuardShell now.

const Stack = createStackNavigator();

export default function AppNavigator() {
  const [user,       setUser]       = useState(null);
  const [profile,    setProfile]    = useState(null);
  const [authReady,  setAuthReady]  = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [needsVerification,setNeedsVerification] = useState(false);

  useEffect(() => {
    let active = true;
    let requestId = 0;
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      const currentRequest = ++requestId;
      if (!active) return;
      setAuthReady(false);
      setProfileError(false);
      setUser(null);
      setProfile(null);
      setNeedsVerification(false);
      try {
        if (currentUser) {
          const token = await currentUser.getIdTokenResult();
          if (!active || currentRequest !== requestId) return;
          if (token.claims.emailVerificationRequired === true && token.claims.email_verified !== true) {
            setUser(currentUser);setNeedsVerification(true);return;
          }
          const snap = await getDoc(doc(db, "users", currentUser.uid));
          if (!active || currentRequest !== requestId) return;
          // DEMO-ONLY
          if (isDemoMode() && !snap.exists()) {
            const demoProfile = await getDemoProfile(currentUser.uid, currentUser.email);
            if (!active || currentRequest !== requestId) return;
            if (demoProfile) {
              setUser(currentUser);
              setProfile({ ...demoProfile, uid: currentUser.uid });
              return;
            }
          }
          // END DEMO-ONLY
          const data = snap.data() ?? {};
          setUser(currentUser);
          setProfile({ ...data, uid: currentUser.uid });
        }
      } catch (error) {
        if (!active || currentRequest !== requestId) return;
        // DEMO-ONLY
        if (isDemoMode()) {
          const demoProfile = await getDemoProfile(currentUser?.uid, currentUser?.email);
          if (!active || currentRequest !== requestId) return;
          if (demoProfile) {
            setUser(currentUser);
            setProfile({ ...demoProfile, uid: currentUser.uid });
            return;
          }
        }
        // END DEMO-ONLY
        setProfileError(true);
      } finally {
        if (active && currentRequest === requestId) setAuthReady(true);
      }
    });
    return () => {
      active = false;
      requestId++;
      unsubscribe();
    };
  }, [retryCount]);

  if (profileError) {
    return (
      <View style={{ flex: 1, backgroundColor: "#161b22", alignItems: "center", justifyContent: "center", padding: 32 }}>
        <Text style={{ color: "white", fontSize: 20, textAlign: "center", marginBottom: 20 }}>
          Impossible de charger votre profil. Vérifiez votre connexion et réessayez.
        </Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => { setProfileError(false); setAuthReady(false); setRetryCount((count) => count + 1); }} style={{ backgroundColor: "#C0F01F", padding: 16, borderRadius: 12 }}>
          <Text style={{ color: "#161b22", fontWeight: "bold" }}>Réessayer</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!authReady || !videoReady) {
    return <IntrologScreen onVideoEnd={() => setVideoReady(true)} />;
  }

  if (needsVerification) return <VerifyEmailScreen key={user?.uid} onVerified={() => setRetryCount(count => count + 1)} />;

  const getInitialRoute = () => {
    if (!user) return "Login";
    if (profile?.role === "guard") {
      return profile?.lotId ? "GuardDashboard" : "GuardSetup";
    }
    return "DriverMap";
  };

  return (
    <NavigationContainer>
      <Stack.Navigator
  key={user?.uid ?? "guest"}
  initialRouteName={getInitialRoute()}
  screenOptions={{ headerShown: false, animationEnabled: true }}
>
        {/* ── Auth ── */}
        <Stack.Screen name="Login"    component={LoginScreen} />
        <Stack.Screen name="Register" component={RegisterScreen} />

        {/* ── Guard — now a single Shell hosting the Home/Reservations/Chat tabs ── */}
        <Stack.Screen
          name="GuardDashboard"
          component={GuardShell}
          initialParams={profile?.role === "guard" ? { profile } : undefined}
        />
        <Stack.Screen
          name="GuardSetup"
          component={GuardSetupScreen}
          initialParams={
            profile?.role === "guard"
              ? { uid: user?.uid, name: profile?.name, phone: profile?.phone }
              : undefined
          }
        />

        {/* ── Driver ── */}
        <Stack.Screen
          name="DriverMap"
          component={DriverMapScreen}
          initialParams={{ driverId: user?.uid, driverName: profile?.name }}
        />

        <Stack.Screen
          name="reservation"
          component={ReservationScreen}
        />

        {/* Chat is reached from inside GuardShell tabs via parentNavigation,
            and from driver screens directly — stays a top-level Stack screen
            so it pushes over the tab bar instead of living inside it. */}
        <Stack.Screen
          name="Chat"
          component={ChatScreen}
        />

        {/* Opened by tapping the other person's pfp inside ChatScreen —
            shows their avatar, name, join date, rating, and lets the
            current user rate them once the reservation is paid/confirmed. */}
        <Stack.Screen
          name="ProfileInfo"
          component={ProfileInfoScreen}
        />

        {/* ── Drawer screens ── */}
        {/* Keep the route stable while profiles load/change. The drawer filters
            roles and WalletScreen checks the current Firestore profile itself. */}
        <Stack.Screen name="WalletCard"           component={WalletScreen}               options={{ headerShown: false }} />
        <Stack.Screen name="Support"              component={SupportScreen}              options={{ headerShown: false }} />
        <Stack.Screen name="Settings"             component={SettingsScreen}             options={{ headerShown: false }} />
        <Stack.Screen name="Security"             component={SecurityScreen}             options={{ headerShown: false }} />
        <Stack.Screen name="SavedPlaces"          component={SavedPlacesScreen}          options={{ headerShown: false }} />
        <Stack.Screen name="Home"                 component={HomeScreen}                 options={{ headerShown: false }} />
        <Stack.Screen name="Help"                 component={HelpDriverScreen}           options={{ headerShown: false }} />
        <Stack.Screen name="HelpGuard"            component={HelpGuardScreen}            options={{ headerShown: false }} />
        <Stack.Screen name="RequestDriverHistory" component={RequestDriverHistoryScreen} options={{ headerShown: false }} />
        <Stack.Screen name="Notifications"        component={NotificationScreen}         options={{ headerShown: false }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
