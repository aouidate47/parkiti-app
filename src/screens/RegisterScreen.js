// ─────────────────────────────────────────────
//  REGISTER SCREEN  –  Parkiti — dark/light aware
//  • Numéro de téléphone : OBLIGATOIRE (identifiant unique + OTP au submit si OTP_ENABLED)
//  • Guard : Full Name + CIN + Phone + MDP
//  • Driver: Full Name + Phone + MDP  (pas de CIN)
//
//  NOTE: Firebase Auth (email/password) a besoin d'un "email". Comme on
//  n'a plus de Gmail, on construit un pseudo-email à partir du numéro :
//  ex "+212612345678" -> "212612345678@parkiti.app". Voir utils/phone.js
//  (partagé avec LoginScreen). Si votre backend gère l'auth par téléphone
//  nativement, remplacez `registerUser` par votre flux d'auth téléphone
//  et supprimez `pseudoEmailFromPhone`.
// ─────────────────────────────────────────────

import React, { useState, useRef, useMemo } from "react";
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
  Modal,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { registerUser } from "../services/auth";
import { SHADOW, useTheme } from "../config/theme";
import { isValidPhone, pseudoEmailFromPhone } from "../utils/phone";

const API_BASE = "https://your-ngrok-or-domain.example.com";
const OTP_ENABLED = false;

const isValidCIN = (v) => /^[A-Za-z]{1,2}[0-9]{4,8}$/.test(v.trim());

async function requestOTP(phone, channel) {
  const res = await fetch(`${API_BASE}/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, channel }),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Réponse invalide du serveur.");
  }
  if (!data.success) {
    throw new Error(data.message || "Impossible d'envoyer le code.");
  }
  return true;
}

async function checkOTP(phone, code) {
  const res = await fetch(`${API_BASE}/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, code }),
  });
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("Réponse invalide du serveur.");
  }
  return !!data.success;
}

// ── OTP Modal ───────────────────────────────
function OTPModal({ visible, phone, channel, onVerify, onCancel, verifying, theme }) {
  const otp = useMemo(() => makeOtpStyles(theme), [theme]);
  const [digits, setDigits] = useState(["", "", "", "", "", ""]);
  const inputs = useRef([]);

  const handleChange = (text, idx) => {
    const d = [...digits];
    d[idx] = text.replace(/[^0-9]/g, "").slice(-1);
    setDigits(d);
    if (text && idx < 5) {
      inputs.current[idx + 1]?.focus();
    } else if (text && idx === 5) {
      Keyboard.dismiss();
    }
  };

  const handleKeyPress = ({ nativeEvent }, idx) => {
    if (nativeEvent.key === "Backspace" && !digits[idx] && idx > 0) {
      inputs.current[idx - 1]?.focus();
    }
  };

  const submit = () => {
    const code = digits.join("");
    if (code.length < 6) {
      Alert.alert("Erreur", "Veuillez saisir les 6 chiffres.");
      return;
    }
    Keyboard.dismiss();
    onVerify(code);
  };

  React.useEffect(() => {
    if (visible) setDigits(["", "", "", "", "", ""]);
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade">
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={otp.overlay}>
          <TouchableWithoutFeedback onPress={() => {}}>
            <View style={otp.box}>
              <Ionicons
                name={channel === "whatsapp" ? "logo-whatsapp" : "phone-portrait-outline"}
                size={36}
                color={theme.brandAccent}
                style={{ marginBottom: 12 }}
              />
              <Text style={otp.title}>Vérification du numéro</Text>
              <Text style={otp.sub}>
                Un code à 6 chiffres a été envoyé via{" "}
                {channel === "whatsapp" ? "WhatsApp" : "SMS"} au{"\n"}
                <Text style={otp.phone}>{phone}</Text>
              </Text>
              <View style={otp.row}>
                {digits.map((d, i) => (
                  <TextInput
                    key={i}
                    ref={(r) => (inputs.current[i] = r)}
                    style={otp.cell}
                    value={d}
                    onChangeText={(t) => handleChange(t, i)}
                    onKeyPress={(e) => handleKeyPress(e, i)}
                    keyboardType="number-pad"
                    maxLength={1}
                    textAlign="center"
                    selectionColor={theme.brandAccent}
                    returnKeyType={i === 5 ? "done" : "next"}
                    editable={!verifying}
                  />
                ))}
              </View>
              <TouchableOpacity style={otp.btn} onPress={submit} disabled={verifying}>
                {verifying ? (
                  <ActivityIndicator color="#000" />
                ) : (
                  <Text style={otp.btnText}>CONFIRMER</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
                  onCancel();
                }}
                style={otp.cancelRow}
                disabled={verifying}
              >
                <Ionicons name="close-circle-outline" size={16} color="#888" />
                <Text style={otp.cancel}>  Annuler</Text>
              </TouchableOpacity>
            </View>
          </TouchableWithoutFeedback>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

// ── Main Screen ─────────────────────────────
export default function RegisterScreen({ navigation }) {
  const [name,     setName]     = useState("");
  const [cin,      setCin]      = useState("");
  const [phone,    setPhone]    = useState(""); // obligatoire — identifiant principal
  const [password, setPassword] = useState("");
  const [role,     setRole]     = useState("driver");
  const [channel,  setChannel]  = useState("sms");
  const [loading,  setLoading]  = useState(false);

  const [otpVisible,  setOtpVisible]  = useState(false);
  const [otpLoading,  setOtpLoading]  = useState(false);
  const [verifying,   setVerifying]   = useState(false);
  const pendingRef = useRef(null);

  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  const isDriver = role === "driver";

  const handleRegister = async () => {
    if (!name.trim()) {
      Alert.alert("Erreur", "Veuillez saisir votre nom complet.");
      return;
    }
    if (!isDriver && !isValidCIN(cin)) {
      Alert.alert("Erreur", "CIN invalide (ex : AB123456).");
      return;
    }
    if (!isValidPhone(phone)) {
      Alert.alert("Erreur", "Numéro de téléphone invalide (ex : +212612345678).");
      return;
    }
    if (password.length < 6) {
      Alert.alert("Erreur", "Le mot de passe doit contenir au moins 6 caractères.");
      return;
    }

    pendingRef.current = { name, cin, phone, password, role };

    if (!OTP_ENABLED) {
      await finalizeRegistration();
      return;
    }

    setOtpLoading(true);
    try {
      await requestOTP(phone, channel);
      setOtpVisible(true);
    } catch (err) {
      Alert.alert("Erreur", err.message || "Impossible d'envoyer le code. Réessayez.");
    } finally {
      setOtpLoading(false);
    }
  };

  const finalizeRegistration = async () => {
    setLoading(true);
    const { name, cin, phone: ph, password, role } = pendingRef.current;
    try {
      // `extra` ne contient que les champs propres au rôle ; `phone` est
      // déjà passé directement à registerUser, pas besoin de le dupliquer ici.
      const extra = role === "guard" ? { cin } : {};
      // Le téléphone est désormais l'identifiant unique ; on dérive un
      // pseudo-email pour l'auth Firebase basée email/mot de passe.
      const firebaseEmail = pseudoEmailFromPhone(ph);
      const user = await registerUser(firebaseEmail, password, name, role, ph, extra);
      if (role === "guard") {
        navigation.replace("GuardSetup", { uid: user.uid, name, phone: ph, cin });
      } else {
        Alert.alert("Succès", "Compte créé ! Veuillez vous connecter.", [
          { text: "OK", onPress: () => navigation.navigate("Login") },
        ]);
      }
    } catch (err) {
      Alert.alert("Échec de l'inscription", err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (enteredCode) => {
    setVerifying(true);
    let isValid = false;
    try {
      isValid = await checkOTP(phone, enteredCode);
    } catch (err) {
      setVerifying(false);
      Alert.alert("Erreur", err.message || "Impossible de vérifier le code.");
      return;
    }
    setVerifying(false);

    if (!isValid) {
      Alert.alert("Code incorrect", "Le code ne correspond pas. Réessayez.");
      return;
    }

    setOtpVisible(false);
    await finalizeRegistration();
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.decorTop} />
      <View style={styles.decorBottom} />

      <OTPModal
        visible={otpVisible}
        phone={phone}
        channel={channel}
        verifying={verifying}
        onVerify={handleVerifyOTP}
        onCancel={() => setOtpVisible(false)}
        theme={theme}
      />

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.goBack}>{"< Retour"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.title}>Créer un compte</Text>
        <Text style={styles.subtitle}>Rejoignez Parkiti</Text>

        <View style={styles.form}>

          <Text style={styles.label}>Nom complet</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Ahmed El Mansouri"
            placeholderTextColor={theme.textMuted}
          />

          {!isDriver && (
            <>
              <Text style={styles.label}>
                Numéro CIN{" "}
                <Text style={styles.labelHint}>"ex : AB123456" (obligatoire)</Text>
              </Text>
              <TextInput
                style={styles.input}
                value={cin}
                onChangeText={setCin}
                placeholder="AB123456"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="characters"
                maxLength={10}
              />
            </>
          )}

          <Text style={styles.label}>
            Numéro de téléphone{" "}
            <Text style={styles.labelHint}>(obligatoire)</Text>
          </Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="+212612345678"
            placeholderTextColor={theme.textMuted}
            keyboardType="phone-pad"
          />

          {OTP_ENABLED && (
            <>
              <Text style={styles.label}>Recevoir le code par</Text>
              <View style={styles.roleRow}>
                <TouchableOpacity
                  style={[styles.roleBtn, channel === "sms" && styles.roleBtnActive]}
                  onPress={() => setChannel("sms")}
                >
                  <View style={styles.btnRow}>
                    <Ionicons
                      name="chatbubble-ellipses-outline"
                      size={18}
                      color={channel === "sms" ? "#0D1117" : theme.brandAccent}
                      style={styles.iconSpacing}
                    />
                    <Text style={[styles.roleText, channel === "sms" && styles.roleTextActive]}>
                      SMS
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleBtn, channel === "whatsapp" && styles.roleBtnActive]}
                  onPress={() => setChannel("whatsapp")}
                >
                  <View style={styles.btnRow}>
                    <Ionicons
                      name="logo-whatsapp"
                      size={18}
                      color={channel === "whatsapp" ? "#0D1117" : theme.brandAccent}
                      style={styles.iconSpacing}
                    />
                    <Text style={[styles.roleText, channel === "whatsapp" && styles.roleTextActive]}>
                      WhatsApp
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </>
          )}

          <Text style={styles.label}>
            Mot de passe{" "}
            <Text style={styles.labelHint}>(6 caractères minimum)</Text>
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
            disabled={loading || otpLoading}
          >
            {loading || otpLoading ? (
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

// ── OTP Modal styles ──
const makeOtpStyles = (T) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: T.overlay,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  box: {
    backgroundColor: T.surface,
    borderRadius: 24,
    padding: 28,
    width: "100%",
    alignItems: "center",
    ...SHADOW,
  },
  title: {
    color: T.text,
    fontSize: 20,
    fontWeight: "800",
    marginBottom: 8,
  },
  sub: {
    color: T.textMuted,
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 20,
  },
  phone: {
    color: T.brandAccent,
    fontWeight: "700",
  },
  row: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 28,
  },
  cell: {
    width: 44,
    height: 54,
    borderRadius: 12,
    backgroundColor: T.surfaceAlt,
    borderWidth: 1.5,
    borderColor: T.border,
    color: T.text,
    fontSize: 22,
    fontWeight: "700",
  },
  btn: {
    backgroundColor: T.brandAccent,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 48,
    alignItems: "center",
    marginBottom: 14,
    minWidth: 140,
  },
  btnText: {
    color: "#000",
    fontWeight: "800",
    fontSize: 15,
  },
  cancelRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  cancel: {
    color: "#888",
    fontSize: 13,
  },
});

// ── Screen styles ──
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
  link: {
    color: T.brandAccent,
    textAlign: "center",
    marginTop: 18,
    fontSize: 13,
  },
});