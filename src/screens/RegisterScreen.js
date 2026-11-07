import React, { useState, useRef, useMemo, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  TouchableWithoutFeedback,
  Platform,
  ScrollView,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { registerPhoneUser, sendPhoneVerificationCode, verifyPhoneVerificationCode } from "../services/auth";
import { SHADOW, useTheme } from "../config/theme";
import { isValidPhone } from "../utils/phone";
// DEMO-ONLY
import { DEMO_OTP, isDemoMode } from "../demo/isDemoMode";
// END DEMO-ONLY

// ── Main Screen ─────────────────────────────
export default function RegisterScreen({ navigation }) {
  const [name,     setName]     = useState("");
  const [phone,    setPhone]    = useState(""); // contact information, not a verified login identifier
  const [password, setPassword] = useState("");
  const [role,     setRole]     = useState("driver");
  const [loading, setLoading] = useState(false);
  const [challengeId, setChallengeId] = useState(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationProof, setVerificationProof] = useState(null);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const submitting = useRef(false);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const isDriver = role === "driver";

  useEffect(() => {
    if (resendSeconds <= 0) return undefined;
    const timer = setTimeout(() => setResendSeconds((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(timer);
  }, [resendSeconds]);

  const validateRegistrationDetails = () => {
    if (!name.trim()) {
      Alert.alert("Erreur", "Veuillez saisir votre nom complet.");
      return false;
    }
    if (!isValidPhone(phone)) {
      Alert.alert("Erreur", "Numéro de téléphone invalide (ex : +212612345678).");
      return false;
    }
    if (password.length < 8) {
      Alert.alert("Erreur", "Le mot de passe doit contenir au moins 8 caractères.");
      return false;
    }
    return true;
  };

  const handleSendCode = async () => {
    if (submitting.current || resendSeconds > 0) return;
    if (!validateRegistrationDetails()) return;

    submitting.current = true;
    setLoading(true);
    setVerificationMessage("");
    try {
      const result = await sendPhoneVerificationCode(phone.trim());
      setChallengeId(result.challengeId);
      setVerificationCode("");
      setVerificationProof(null);
      setResendSeconds(60);
      setVerificationMessage("Code envoyé sur WhatsApp.");
    } catch (error) {
      setVerificationMessage(error.message || "Impossible d'envoyer le code WhatsApp.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (submitting.current || !challengeId) return;
    if (!/^\d{6}$/.test(verificationCode)) {
      setVerificationMessage("Saisissez le code à 6 chiffres reçu sur WhatsApp.");
      return;
    }

    submitting.current = true;
    setLoading(true);
    setVerificationMessage("");
    try {
      const result = await verifyPhoneVerificationCode(phone.trim(), challengeId, verificationCode);
      if (!result.success || !result.proof) {
        setVerificationMessage("Code incorrect. Vérifiez le code reçu et réessayez.");
        return;
      }
      setVerificationProof(result.proof);
      setVerificationMessage("Numéro WhatsApp vérifié.");
    } catch (error) {
      setVerificationMessage(error.message || "Impossible de vérifier le code.");
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    if (submitting.current) return;
    if (!validateRegistrationDetails()) return;
    if (!challengeId || !verificationProof) {
      Alert.alert("Vérification", "Vérifiez votre numéro WhatsApp avant de créer le compte.");
      return;
    }

    submitting.current = true;
    setLoading(true);
    try {
      await registerPhoneUser(phone.trim(), password, name.trim(), role, { challengeId, proof: verificationProof });
    } catch (error) { Alert.alert("Inscription", error.message || "Impossible de créer le compte."); }
    finally { submitting.current = false; setLoading(false); }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.decorTop} />
      <View style={styles.decorBottom} />


      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.goBack}>{"< Retour"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.title}>Créer un compte</Text>
        <Text style={styles.subtitle}>Rejoignez Parkiti</Text>
        {/* DEMO-ONLY */}
        {isDemoMode() && <Text style={styles.demoHint}>Mode démo : utilisez le code {DEMO_OTP}.</Text>}
        {/* END DEMO-ONLY */}

        <View style={styles.form}>

          <Text style={styles.label}>Nom complet</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Ahmed El Mansouri"
            placeholderTextColor={theme.textMuted}
          />

          <Text style={styles.label}>
            Numéro de téléphone{" "}
            <Text style={styles.labelHint}>(obligatoire)</Text>
          </Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={(value) => {
              setPhone(value);
              setChallengeId(null);
              setVerificationCode("");
              setVerificationProof(null);
              setVerificationMessage("");
              setResendSeconds(0);
            }}
            placeholder="0612345678"
            placeholderTextColor={theme.textMuted}
            keyboardType="phone-pad"
          />
          <TouchableOpacity
            style={[styles.codeButton, (loading || resendSeconds > 0) && styles.buttonDisabled]}
            onPress={handleSendCode}
            disabled={loading || resendSeconds > 0}
            accessibilityRole="button"
          >
            <MaterialCommunityIcons name="whatsapp" size={19} color="#25D366" />
            <Text style={styles.codeButtonText}>
              {verificationProof
                ? resendSeconds > 0 ? "NUMÉRO VÉRIFIÉ" : "RENVOYER LE CODE WHATSAPP"
                : resendSeconds > 0
                  ? `RENVOYER DANS ${resendSeconds}s`
                  : challengeId ? "RENVOYER LE CODE WHATSAPP" : "ENVOYER LE CODE WHATSAPP"}
            </Text>
          </TouchableOpacity>
          {!verificationProof && (
            <View style={styles.otpBlock}>
              <Text style={styles.label}>
                Code WhatsApp{" "}
                <Text style={styles.labelHint}>(6 chiffres)</Text>
              </Text>
              <TextInput
                style={[styles.input, styles.otpInput]}
                value={verificationCode}
                onChangeText={(value) => setVerificationCode(value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Code à 6 chiffres"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel="Code WhatsApp à six chiffres"
              />
              <TouchableOpacity
                style={[styles.verifyButton, (loading || !challengeId || verificationCode.length !== 6) && styles.buttonDisabled]}
                onPress={handleVerifyCode}
                disabled={loading || !challengeId || verificationCode.length !== 6}
                accessibilityRole="button"
              >
                {loading ? <ActivityIndicator color="#0D1117" /> : <Text style={styles.verifyButtonText}>VÉRIFIER LE CODE</Text>}
              </TouchableOpacity>
            </View>
          )}
          {!!verificationMessage && <Text style={styles.verificationMessage}>{verificationMessage}</Text>}

          <Text style={styles.label}>
            Mot de passe{" "}
            <Text style={styles.labelHint}>(8 caractères minimum)</Text>
          </Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            placeholderTextColor={theme.textMuted}
            secureTextEntry
          />

          <Text style={styles.label}>Rôle</Text>
          <View style={styles.roleRow}>
            <TouchableOpacity
              style={[styles.roleBtn, isDriver && styles.roleBtnActive]}
              onPress={() => setRole("driver")}
            >
              <View style={styles.btnRow}>
                <Ionicons
                  name="car-outline"
                  size={18}
                  color={isDriver ? "#0D1117" : theme.brandAccent}
                  style={styles.iconSpacing}
                />
                <Text style={[styles.roleText, isDriver && styles.roleTextActive]}>
                  Conducteur
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roleBtn, !isDriver && styles.roleBtnActive]}
              onPress={() => setRole("guard")}
            >
              <View style={styles.btnRow}>
                <Ionicons
                  name="shield-checkmark-outline"
                  size={18}
                  color={!isDriver ? "#0D1117" : theme.brandAccent}
                  style={styles.iconSpacing}
                />
                <Text style={[styles.roleText, !isDriver && styles.roleTextActive]}>
                  Gardien
                </Text>
              </View>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.button}
            onPress={handleRegister}
            disabled={loading || !verificationProof}
          >
            {loading ? (
              <ActivityIndicator color="#0D1117" />
            ) : (
              <Text style={styles.buttonText}>S'INSCRIRE</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate("Login")}>
            <Text style={styles.link}>Déjà un compte ? Se connecter</Text>
          </TouchableOpacity>

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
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
    right: -90,
    width: 240,
    height: 240,
    borderRadius: 140,
    backgroundColor: T.decorTop,
  },
  decorBottom: {
    position: "absolute",
    bottom: -140,
    left: -100,
    width: 260,
    height: 260,
    borderRadius: 140,
    backgroundColor: T.decorBottom,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 28,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "flex-start",
    marginBottom: 18,
  },
  goBack: {
    color: T.brandAccent,
    fontSize: 14,
    fontWeight: "700",
  },
  title: {
    color: T.text,
    fontSize: 28,
    fontWeight: "800",
    marginBottom: 6,
  },
  subtitle: {
    color: T.brandAccent,
    opacity: 0.92,
    marginBottom: 24,
    lineHeight: 20,
  },
  // DEMO-ONLY
  demoHint: {
    color: T.brandAccent,
    fontSize: 13,
    fontWeight: "800",
    marginTop: -14,
    marginBottom: 18,
  },
  // END DEMO-ONLY
  form: {
    backgroundColor: T.surface,
    borderRadius: 28,
    padding: 24,
    ...SHADOW,
  },
  label: {
    color: T.textMuted,
    fontSize: 13,
    marginBottom: 8,
    marginTop: 14,
    fontWeight: "600",
  },
  labelHint: {
    fontWeight: "400",
    fontSize: 12,
    opacity: 0.7,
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
  },
  roleRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 4,
  },
  btnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  iconSpacing: {
    marginRight: 8,
  },
  roleBtn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: T.border,
    alignItems: "center",
    backgroundColor: T.surfaceAlt,
  },
  roleBtnActive: {
    backgroundColor: T.brandAccent,
    borderColor: T.brandAccent,
  },
  roleText: {
    color: T.textMuted,
    fontWeight: "700",
  },
  roleTextActive: {
    color: "#0D1117",
  },
  button: {
    backgroundColor: T.brandAccent,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 26,
  },
  buttonText: {
    color: "#0D1117",
    fontWeight: "800",
    fontSize: 15,
  },
  codeButton: {
    minHeight: 50,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(37,211,102,0.5)",
    backgroundColor: "rgba(37,211,102,0.1)",
  },
  codeButtonText: {
    color: "#25D366",
    fontWeight: "800",
    fontSize: 13,
  },
  otpBlock: {
    marginTop: 2,
  },
  otpInput: {
    minHeight: 52,
    textAlign: "center",
    fontSize: 18,
    fontWeight: "700",
  },
  verificationMessage: {
    color: T.textMuted,
    fontSize: 12,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 10,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  verifyButton: {
    minHeight: 48,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 10,
    borderRadius: 14,
    backgroundColor: T.brandAccent,
  },
  verifyButtonText: {
    color: "#0D1117",
    fontWeight: "800",
    fontSize: 13,
  },
  link: {
    color: T.brandAccent,
    textAlign: "center",
    marginTop: 18,
    fontSize: 13,
  },
});
