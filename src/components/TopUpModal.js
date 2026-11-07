import React, {useState,useRef,useMemo,useEffect} from 'react';
import {View,Text,TouchableOpacity,StyleSheet,ActivityIndicator,Alert,TextInput,Animated,Modal,Platform,Keyboard,KeyboardAvoidingView,TouchableWithoutFeedback} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {WebView} from 'react-native-webview';
import {doc,collection,onSnapshot} from 'firebase/firestore';
import {auth,db} from '../config/firebase';
import {API_BASE_URL} from '../config/api';
import {useTheme} from '../config/theme';
import {useT} from '../config/i18n';
const LIME='#C5F135', CONFIRM_TIMEOUT_MS=90000;
export default function TopUpModal({ visible, onClose, onSuccess, initialAmount = "" }) {
  const theme = useTheme();
  const t = useT();
  const sheetStyles = useMemo(() => makeSheetStyles(theme), [theme]);

  const [amount, setAmount] = useState(initialAmount);
  const [loading, setLoading] = useState(false);
  const [session, setSession] = useState(null);     // { gatewayUrl, fields, orderId }
  const [confirming, setConfirming] = useState(false); // true once we're waiting on the server
  const [txnStatus, setTxnStatus] = useState(null);    // "pending" | "completed" | "failed"

  // session is cleared once the WebView hits a callback URL, so the order id
  // is kept in its own state for the confirmation listener.
  const [pendingOrderId, setPendingOrderId] = useState(null);

  const topupRequest = useRef(null);
  const startPayment = async () => {
    if (loading) return;
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { Alert.alert(t.error, t.invalidAmount); return; }
    setLoading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("not-signed-in");
      const token = await user.getIdToken();
      if (topupRequest.current?.amount !== amt) topupRequest.current = { amount: amt, id: doc(collection(db, 'walletTransactions')).id };
      const res = await fetch(`${API_BASE_URL}/payments/cmi/create-session`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ amount: amt, requestId: topupRequest.current.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t.serverError);
      setPendingOrderId(data.orderId);
      setSession(data);
    } catch (err) {
      Alert.alert(t.error, err.message || t.paymentStartError);
    } finally { setLoading(false); }
  };

  // Once the WebView hits either callback URL, stop trusting the URL itself —
  // just switch to "confirming" and let the Firestore listener decide the outcome.
  const handleNavChange = (navState) => {
    const target = navState.url.split(/[?#]/)[0];
    if (target === `${API_BASE_URL}/payments/cmi/success` || target === `${API_BASE_URL}/payments/cmi/fail`) {
      setSession(null);
      setConfirming(true);
    }
  };

  useEffect(() => {
    if (session?.orderId) setPendingOrderId(session.orderId);
  }, [session]);

  // While confirming, listen for the server (CMI callback route) to update
  // this transaction's status. Nothing here ever writes walletBalance itself.
  useEffect(() => {
    if (!confirming || !pendingOrderId) return;
    const unsub = onSnapshot(doc(db, "walletTransactions", pendingOrderId), (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      setTxnStatus(data.status);
      if (data.status === "completed") {
        onSuccess(data.amount); // just tells the parent to re-read walletBalance / show a toast
        setConfirming(false);
        setPendingOrderId(null);
        setAmount("");
        onClose();
      } else if (data.status === "failed") {
        Alert.alert(t.paymentDeclinedTitle, t.paymentDeclinedMsg);
        setConfirming(false);
        setPendingOrderId(null);
      }
    });
    return unsub;
  }, [confirming, pendingOrderId]);

  // Safety net: if the server never answers, don't leave the user stuck on the
  // "please wait" screen forever.
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => {
      setConfirming(false);
      setPendingOrderId(null);
      Alert.alert(
        t.error,
        t.confirmationTimeout ?? "Confirmation non reçue. Vérifiez votre solde dans quelques minutes."
      );
    }, CONFIRM_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [confirming]);

  if (!visible) return null;

  // ── Confirming step: waiting on the server, not trusting the WebView URL ──
  if (confirming) {
    return (
      <Modal visible transparent={false} animationType="slide">
        <SafeAreaView style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color={LIME} />
          <Text style={{ color: theme.text, marginTop: 16, fontWeight: "700" }}>
            {t.confirmingPayment}
          </Text>
          <Text style={{ color: theme.textSub, marginTop: 6, fontSize: 12 }}>
            {t.pleaseWaitDontClose}
          </Text>
        </SafeAreaView>
      </Modal>
    );
  }

  // ── WebView step: CMI's own hosted page (unchanged) ──
  if (session) {
    const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
    const formHtml = `
      <html><body onload="document.forms[0].submit()">
        <form method="POST" action="${escapeHtml(session.gatewayUrl)}">
          ${Object.entries(session.fields).map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}" />`).join("")}
        </form>
      </body></html>
    `;
    return (
      <Modal visible transparent={false} animationType="slide" onRequestClose={() => setSession(null)}>
        <SafeAreaView style={{ flex: 1 }}>
          <TouchableOpacity onPress={() => setSession(null)} style={{ padding: 16 }}>
            <Ionicons name="close" size={24} color={theme.text} />
          </TouchableOpacity>
          <WebView
            source={{ html: formHtml }}
            onNavigationStateChange={handleNavChange}
            startInLoadingState
            renderLoading={() => <ActivityIndicator style={{ flex: 1 }} color={LIME} />}
          />
        </SafeAreaView>
      </Modal>
    );
  }

  // ── Amount entry step (unchanged) ──
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
        <TouchableWithoutFeedback onPress={() => { Keyboard.dismiss(); onClose(); }}>
          <View style={sheetStyles.overlay}>
            <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
              <Animated.View style={sheetStyles.sheet}>
                <View style={sheetStyles.handle} />
                <Text style={sheetStyles.title}>{t.rechargeWalletTitle}</Text>
                <View style={sheetStyles.amtRow}>
                  {[100, 150, 200].map((a) => (
                    <TouchableOpacity key={a}
                      style={[sheetStyles.amtBtn, amount === String(a) && sheetStyles.amtBtnActive]}
                      onPress={() => setAmount(String(a))}>
                      <Text style={[sheetStyles.amtBtnText, amount === String(a) && { color: "#000" }]}>{a} DH</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <View style={sheetStyles.inputRow}>
                  <Text style={sheetStyles.prefix}>DH</Text>
                  <TextInput style={sheetStyles.input} value={amount} onChangeText={setAmount}
                    keyboardType="numeric" placeholder={t.otherAmountPlaceholder} placeholderTextColor={theme.textSub} />
                </View>
                <View style={sheetStyles.secureRow}>
                  <Ionicons name="shield-checkmark" size={13} color={LIME} />
                  <Text style={sheetStyles.secureText}>{t.securePaymentCmi}</Text>
                </View>
                <TouchableOpacity style={[sheetStyles.confirmBtn, loading && { opacity: 0.6 }]}
                  onPress={startPayment} disabled={loading} activeOpacity={0.85}>
                  {loading ? <ActivityIndicator color="#000" /> : (
                    <Text style={sheetStyles.confirmText}>{t.rechargeAmountBtn(amount)}</Text>
                  )}
                </TouchableOpacity>
              </Animated.View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeSheetStyles = (theme) => StyleSheet.create({
  overlay:    { flex: 1, backgroundColor: theme.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: theme.surface,
    borderTopLeftRadius: 30, borderTopRightRadius: 30,
    padding: 24, paddingBottom: Platform.OS === "ios" ? 44 : 32,
    borderTopWidth: 1, borderColor: theme.border,
  },
  handle:     { width: 40, height: 4, borderRadius: 2, backgroundColor: theme.borderMid, alignSelf: "center", marginBottom: 20 },
  title:      { color: theme.text, fontSize: 18, fontWeight: "800", marginBottom: 20 },
  amtRow:     { flexDirection: "row", gap: 10, marginBottom: 12 },
  amtBtn: {
    flex: 1, backgroundColor: theme.surfaceAlt, borderRadius: 12,
    paddingVertical: 12, alignItems: "center",
    borderWidth: 1, borderColor: theme.border,
  },
  amtBtnActive: { backgroundColor: LIME, borderColor: LIME },
  amtBtnText:   { color: theme.textMuted, fontWeight: "700", fontSize: 14 },
  inputRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: theme.surfaceAlt, borderRadius: 14,
    paddingHorizontal: 16, paddingVertical: 12,
    borderWidth: 1, borderColor: theme.border, marginBottom: 14,
  },
  prefix:     { color: LIME, fontWeight: "800", fontSize: 16, marginRight: 10 },
  input:      { flex: 1, color: theme.text, fontSize: 18, fontWeight: "700" },
  fieldRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: theme.surfaceAlt, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 13,
    borderWidth: 1, borderColor: theme.border, marginBottom: 10,
  },
  fieldInput: { flex: 1, color: theme.text, fontSize: 15, fontWeight: "600" },
  secureRow:  { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 20, marginTop: 4 },
  secureText: { color: theme.textSub, fontSize: 11 },
  confirmBtn: {
    backgroundColor: LIME, borderRadius: 18, paddingVertical: 17,
    alignItems: "center", justifyContent: "center",
  },
  confirmText: { color: "#000", fontWeight: "900", fontSize: 16 },
});

