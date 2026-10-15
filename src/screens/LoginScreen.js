// ─────────────────────────────────────────────
//  LOGIN SCREEN
//  Shared for both guard and driver — dark/light aware
//  • Guard   : PhoneNumber + Password
//  • Driver  : PhoneNumber + Password
//
//  NOTE: comme sur l'écran d'inscription, l'identifiant Firebase reste un
//  "email" en interne. On reconstruit le même pseudo-email à partir du
//  numéro de téléphone saisi ici pour que loginUser() trouve le bon compte.
//  Si vous passez un jour à une auth téléphone native, remplacez
//  pseudoEmailCandidates + loginUser par votre flux téléphone.
// ─────────────────────────────────────────────

import React, { useState, useMemo, useRef } from "react";
import {
  View,
  Text,
  ScrollView,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  TouchableWithoutFeedback,
  Image,
} from "react-native";
import { loginUser, getUserProfile, logoutUser } from "../services/auth";
import { SHADOW, useTheme } from "../config/theme";
import { isValidPhone, pseudoEmailCandidates } from "../utils/phone";
import { ParkiTutorialLauncher } from "../components/ParkiTutorial";

// Errors that mean "this pseudo-email is not the right account" → try next candidate
const WRONG_ACCOUNT = [
  "auth/invalid-credential",
  "auth/user-not-found",
  "auth/wrong-password",
  "auth/invalid-email",
];

const friendlyError = (e) => {
  switch (e?.code) {
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "Email, numéro ou mot de passe incorrect.";
    case "auth/too-many-requests":
      return "Trop de tentatives. Réessayez plus tard.";
    case "auth/network-request-failed":
      return "Problème de connexion. Vérifiez votre réseau.";
    case "auth/user-disabled":
      return "Ce compte a été désactivé.";
    default:
      return e?.message || "Une erreur est survenue. Réessayez.";
  }
};

export default function LoginScreen({ navigation }) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [completedCoachInput, setCompletedCoachInput] = useState(null);
  const [activeCoachTarget, setActiveCoachTarget] = useState(null);
  const submitting = useRef(false);
  const passwordInputRef = useRef(null);
  const loginRootRef = useRef(null);
  const loginCoachTargetsRef = useRef({});
  const coachInputTokenRef = useRef(0);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const markCoachInputComplete = (field, value) => {
    if (!value.trim()) return;
    coachInputTokenRef.current += 1;
    setCompletedCoachInput({ field, token: coachInputTokenRef.current });
  };

  const handleLogin = async () => {
    if (submitting.current) return;
    const cleanPhone = phone.trim();

    if (!cleanPhone || !password) {
      Alert.alert("Erreur", "Veuillez saisir votre téléphone et votre mot de passe.");
      return;
    }
    if (!(cleanPhone.includes("@") ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanPhone) : isValidPhone(cleanPhone))) {
      Alert.alert("Erreur", "numéro de téléphone invalide.");
      return;
    }

    submitting.current = true;
    setLoading(true);
    try {
      // Try each possible pseudo-email until one matches an account.
      // ASSUMPTION: loginUser(email, password). If your loginUser takes the
      // phone number instead, change `loginUser(email, password)` accordingly.
      let user = null;
      let lastErr = null;

      for (const email of (cleanPhone.includes("@") ? [cleanPhone.toLowerCase()] : pseudoEmailCandidates(cleanPhone))) {
        try {
          user = await loginUser(email, password);
          break;
        } catch (e) {
          lastErr = e;
          if (!WRONG_ACCOUNT.includes(e.code)) break; // lockout, network, throttling: stop
        }
      }

      if (!user) throw lastErr ?? new Error("Connexion impossible.");

      const token = await user.getIdTokenResult();
      if (token.claims.emailVerificationRequired && !token.claims.email_verified) return;
      const profile = await getUserProfile(user.uid);

      if (!profile) {
        await logoutUser();
        Alert.alert("Erreur", "Profil utilisateur introuvable.");
        return;
      }

      const restUntil = profile.suspendedUntil?.toMillis?.() ?? 0;
      if (restUntil > Date.now()) {
        await logoutUser();
        Alert.alert(
          "Compte en repos",
          `Votre compte est en pause jusqu'au ${new Date(restUntil).toLocaleString("fr-FR")}.`
        );
        return;
      }

      if (profile.role === "guard") {
        navigation.replace("GuardDashboard", { profile, uid: user.uid });
      } else {
        navigation.replace("DriverMap", {
          driverId: user.uid,
          driverName: profile.name,
        });
      }
    } catch (err) {
      console.log("login error:", err?.code, err?.message);
      Alert.alert("Échec de connexion", friendlyError(err));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
      <KeyboardAvoidingView
        ref={loginRootRef}
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
      >
        <View style={styles.decorTop} />
        <View style={styles.decorBottom} />

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brandBlock}>
            <View style={styles.logoShadowWrap}>
              <Image
                source={require("../../logo/loginlogo.png")}
                style={styles.brandLogoImage}
                resizeMode="contain"
              />
            </View>

            <Text style={styles.brandSubtitle}>Trouvez votre place en quelques secondes</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Bienvenue</Text>
            <Text style={styles.cardDescription}>Accès rapide pour gardiens et conducteurs.</Text>
            <ParkiTutorialLauncher
              autoShow
              tour="login"
              showButton={false}
              rootRef={loginRootRef}
              targetRefs={loginCoachTargetsRef}
              completedInput={completedCoachInput}
              onTargetChange={setActiveCoachTarget}
            />

            <Text style={styles.label}>Téléphone</Text>
            <TextInput
              ref={(node) => {
                loginCoachTargetsRef.current.phone = node;
              }}
              style={[styles.input, activeCoachTarget === "phone" && styles.inputGuided]}
              value={phone}
              onChangeText={setPhone}
              placeholder="Numéro de téléphone"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="next"
              blurOnSubmit={false}
              onBlur={() => markCoachInputComplete("phone", phone)}
              onSubmitEditing={() => {
                markCoachInputComplete("password", phone);
                passwordInputRef.current?.focus();
              }}
            />

            <Text style={styles.label}>Mot de passe</Text>
            <TextInput
              ref={(node) => {
                passwordInputRef.current = node;
                loginCoachTargetsRef.current.password = node;
              }}
              style={[styles.input, activeCoachTarget === "password" && styles.inputGuided]}
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              onBlur={() => markCoachInputComplete("password", password)}
              onSubmitEditing={handleLogin}
              returnKeyType="go"
            />

            <TouchableOpacity
              ref={(node) => { loginCoachTargetsRef.current.submit = node; }}
              style={[styles.button, loading && { opacity: 0.7 }]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading
                ? <ActivityIndicator color="#0D1117" />
                : <Text style={styles.buttonText}>SE CONNECTER</Text>
              }
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  "Mot de passe oublié",
                  "La réinitialisation du mot de passe n'est pas encore disponible."
                )
              }
            >
              <Text style={styles.forgotLink}>Mot de passe oublié ?</Text>
            </TouchableOpacity>

            <TouchableOpacity ref={(node) => { loginCoachTargetsRef.current.register = node; }} onPress={() => navigation.navigate("Register")}>
              <Text style={styles.link}>Pas de compte ? S'inscrire</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.creditText}>
            © 2026 Parkiti · Maroc | All rights reserved.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </TouchableWithoutFeedback>
  );
}

const makeStyles = (T) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: T.bg,
  },
  decorTop: {
    position: "absolute",
    top: -120,
    left: -80,
    width: 240,
    height: 240,
    borderRadius: 140,
    backgroundColor: T.decorTop,
  },
  decorBottom: {
    position: "absolute",
    bottom: -140,
    right: -90,
    width: 260,
    height: 260,
    borderRadius: 140,
    backgroundColor: T.decorBottom,
  },
  logoShadowWrap: {
    ...Platform.select({
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 10,
      },
      android: {},
    }),
    borderRadius: 16,
  },
  brandLogoImage: {
    width: 200,
    height: 120,
  },
  creditText: {
    color: T.text,
    fontSize: 11,
    textAlign: "center",
    opacity: 0.6,
    marginTop: 20,
    letterSpacing: 0.5,
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 16,
  },
  brandBlock: {
    alignItems: "center",
    marginBottom: 28,
  },
  brandSubtitle: {
    marginTop: 8,
    color: T.brandAccent,
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
    opacity: 0.92,
  },
  card: {
    backgroundColor: T.surface,
    borderRadius: 28,
    padding: 26,
    ...SHADOW,
  },
  cardTitle: {
    color: T.text,
    fontSize: 22,
    fontWeight: "800",
    marginBottom: 6,
  },
  cardDescription: {
    color: T.brandAccent,
    marginBottom: 28,
    lineHeight: 20,
  },
  inputGuided: { borderColor: T.brandAccent, borderWidth: 2 },
  label: {
    color: T.textMuted,
    fontSize: 13,
    marginBottom: 8,
    fontWeight: "600",
  },
  input: {
    backgroundColor: T.surfaceAlt,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 14,
    color: T.text,
    fontSize: 15,
    borderWidth: 1,
    borderColor: T.border,
    marginBottom: 16,
  },
  button: {
    backgroundColor: T.brandAccent,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 12,
  },
  buttonText: {
    color: "#0D1117",
    fontWeight: "800",
    fontSize: 15,
  },
  forgotLink: {
    color: T.textMuted,
    textAlign: "center",
    marginTop: 14,
    fontSize: 13,
  },
  link: {
    color: T.brandAccent,
    textAlign: "center",
    marginTop: 10,
    fontSize: 13,
  },
});
