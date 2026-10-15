// ─────────────────────────────────────────────
//  HELP GUARD SCREEN
//  FAQ & guide for gardiens only
//  Accessible from DrawerMenuScreen (role = guard)
//  Dark/light aware
// ─────────────────────────────────────────────

import React, { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  LayoutAnimation,
  UIManager,
  Platform,
  Linking,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SHADOW, useTheme } from "../config/theme";
import { ParkiTutorialLauncher } from "../components/ParkiTutorial";

// Enable LayoutAnimation on Android
if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// ─── FAQ DATA ────────────────────────────────────────────────────────────────

const GUARD_TOPICS = [
  {
    category: "Gestion du lot",
    icon: "car-outline",
    items: [
      {
        q: "Comment mettre à jour le nombre de places disponibles ?",
        a: "Depuis votre tableau de bord, appuyez sur « + Place » ou « - Place ». La mise à jour est instantanée pour tous les conducteurs qui cherchent.",
      },
      {
        q: "Comment ouvrir ou fermer ma session ?",
        a: "Utilisez le bouton « Démarrer la session » en début de journée et « Terminer » à la fermeture. En dehors des sessions, votre lot n'apparaît pas sur la carte.",
      },
      {
        q: "Puis-je modifier mon tarif ?",
        a: "Oui, depuis Profil → Mon lot → Modifier le tarif. Le nouveau tarif s'applique aux nouvelles réservations seulement.",
      },
      {
        q: "Comment configurer mon profil de lot pour la première fois ?",
        a: "Lors de votre première connexion, un écran de configuration s'affiche automatiquement. Renseignez le nom du lot, l'adresse, le tarif et le nombre de places total.",
      },
    ],
  },
  {
    category: "Conducteurs & Réservations",
    icon: "people-outline",
    items: [
      {
        q: "Comment voir les conducteurs qui ont réservé ?",
        a: "Les réservations actives apparaissent dans votre tableau de bord en temps réel. Chaque carte affiche le nom du conducteur et l'heure d'arrivée estimée.",
      },
      {
        q: "Que faire si un conducteur ne se présente pas ?",
        a: "Attendez 10 minutes après l'heure estimée, puis libérez la place depuis le tableau de bord. La réservation s'annulera automatiquement.",
      },
      {
        q: "Puis-je refuser une réservation ?",
        a: "Pas encore disponible. Si votre lot est plein, mettez les places disponibles à 0 pour que votre spot n'apparaisse plus comme disponible.",
      },
      {
        q: "Comment scanner le QR code d'un conducteur ?",
        a: "Appuyez sur l'icône scanner en haut de votre tableau de bord. Pointez la caméra sur le ticket QR du conducteur pour valider son arrivée automatiquement.",
      },
    ],
  },
  {
    category: "Paiements & Rapports",
    icon: "bar-chart-outline",
    items: [
      {
        q: "Comment générer un rapport de shift ?",
        a: "En fin de session, appuyez sur « Terminer et générer rapport ». L'IA Parkiti résume votre journée : places occupées, revenus estimés, heures de pointe.",
      },
      {
        q: "Comment fonctionne le paiement des conducteurs ?",
        a: "Le paiement est collecté directement par vous en espèces. Parkiti ne prélève pas de commission pour l'instant.",
      },
      {
        q: "Comment signaler un problème avec un conducteur ?",
        a: "Depuis la carte de réservation du conducteur concerné, appuyez sur « Signaler ». Notre équipe examinera le signalement sous 24h.",
      },
    ],
  },
  {
    category: "Compte & Sécurité",
    icon: "lock-closed-outline",
    items: [
      {
        q: "Comment changer mon mot de passe ?",
        a: "Menu → Paramètres → Sécurité → Changer le mot de passe. Un email de confirmation vous sera envoyé.",
      },
      {
        q: "Mon compte peut-il être suspendu ?",
        a: "Oui, en cas de signalements répétés ou d'informations incorrectes. Vous serez notifié par email avec les raisons et la procédure de réactivation.",
      },
      {
        q: "Comment modifier les infos de mon parking ?",
        a: "Menu → Paramètres → Mon lot. Vous pouvez y modifier le nom, la zone, les horaires et la capacité totale à tout moment.",
      },
    ],
  },
];

// ─── COMPONENTS ──────────────────────────────────────────────────────────────

function FAQItem({ item, styles, theme }) {
  const [open, setOpen] = useState(false);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setOpen((v) => !v);
  };

  return (
    <TouchableOpacity style={styles.faqItem} onPress={toggle} activeOpacity={0.75}>
      <View style={styles.faqHeader}>
        <Text style={styles.faqQ}>{item.q}</Text>
        <Ionicons name={open ? "remove" : "add"} size={18} color={theme.brandAccent} />
      </View>
      {open && <Text style={styles.faqA}>{item.a}</Text>}
    </TouchableOpacity>
  );
}

function TopicSection({ topic, styles, theme }) {
  const [expanded, setExpanded] = useState(false);

  const toggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded((v) => !v);
  };

  return (
    <View style={styles.topicBlock}>
      <TouchableOpacity style={styles.topicHeader} onPress={toggle} activeOpacity={0.8}>
        <Ionicons name={topic.icon} size={20} color={theme.brandAccent} />
        <Text style={styles.topicTitle}>{topic.category}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={theme.brandAccent} />
      </TouchableOpacity>
      {expanded && (
        <View style={styles.topicBody}>
          {topic.items.map((item, i) => (
            <FAQItem key={i} item={item} styles={styles} theme={theme} />
          ))}
        </View>
      )}
    </View>
  );
}

// ─── SCREEN ──────────────────────────────────────────────────────────────────

export default function HelpGuardScreen({ navigation }) {
  const theme = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  return (
    <View style={styles.container}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={20} color={theme.brandAccent} />
          <Text style={styles.backBtnText}>Retour</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Aide Gardien</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Intro card */}
        <View style={styles.introCard}>
          <Ionicons name="shield-outline" size={30} color={theme.brandAccent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.introTitle}>Guide du gardien Parkiti</Text>
            <Text style={styles.introSub}>
              Tout ce qu'il faut savoir pour gérer votre lot efficacement.
            </Text>
          </View>
        </View>

        <ParkiTutorialLauncher style={{ marginBottom: 18 }} />

        {/* Topics */}
        {GUARD_TOPICS.map((topic, i) => (
          <TopicSection key={i} topic={topic} styles={styles} theme={theme} />
        ))}

        {/* Contact footer */}
        <View style={styles.contactCard}>
          <Text style={styles.contactTitle}>Vous n'avez pas trouvé votre réponse ?</Text>
          <Text style={styles.contactSub}>
            Contactez notre support via WhatsApp ou email. Réponse sous 24h.
          </Text>
          <View style={styles.contactBtns}>
            <TouchableOpacity
              style={styles.contactBtnGreen}
              onPress={() => Linking.openURL("https://wa.me/212600000000")}
            >
              <Ionicons name="logo-whatsapp" size={16} color="#0d1117" />
              <Text style={styles.contactBtnTextDark}>WhatsApp</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.contactBtnOutline}
              onPress={() => Linking.openURL("mailto:support@Parkiti.ma")}
            >
              <Ionicons name="mail-outline" size={16} color={theme.brandAccent} />
              <Text style={styles.contactBtnTextLight}>Email</Text>
            </TouchableOpacity>
          </View>
        </View>

        <Text style={styles.version}>© 2026 Parkiti · v1.0.0 | Maroc</Text>

      </ScrollView>
    </View>
  );
}

// ─── STYLES ──────────────────────────────────────────────────────────────────

const makeStyles = (T) => StyleSheet.create({
  container: { flex: 1, backgroundColor: T.bg },
  scroll:    { padding: 20, paddingBottom: 20 },

  // Header
  header: {
    flexDirection: "row", alignItems: "center", gap: 4,
    padding: 20, paddingTop: 52,
    backgroundColor: T.bg,
  },
  backBtn:     { flexDirection: "row", alignItems: "center", borderRadius: 12, paddingVertical: 8, paddingHorizontal: 6, marginRight: 6 },
  backBtnText: { color: T.brandAccent, fontWeight: "700" },
  headerTitle: { color: T.text, fontSize: 20, fontWeight: "900" },

  // Intro card
  introCard: {
    flexDirection: "row", alignItems: "center", gap: 14,
    backgroundColor: T.surface, borderRadius: 16,
    padding: 20, marginBottom: 20,
    borderLeftWidth: 3, borderLeftColor: T.brandAccent,
  },
  introTitle: { color: T.text, fontSize: 16, fontWeight: "800", marginBottom: 4 },
  introSub:   { color: T.textMuted, fontSize: 13, lineHeight: 18 },

  // Topic block
  topicBlock: {
    backgroundColor: T.surface, borderRadius: 16,
    marginBottom: 12, overflow: "hidden",
    ...SHADOW,
  },
  topicHeader: {
    flexDirection: "row", alignItems: "center", gap: 12,
    padding: 16,
  },
  topicTitle:   { flex: 1, color: T.text, fontSize: 15, fontWeight: "800" },
  topicBody: {
    borderTopWidth: 1, borderTopColor: T.border,
    paddingHorizontal: 16, paddingBottom: 8,
  },

  // FAQ item
  faqItem:   { paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: T.border },
  faqHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 10 },
  faqQ:      { flex: 1, color: T.text, fontSize: 13, fontWeight: "600", lineHeight: 19 },
  faqA:      { color: T.textMuted, fontSize: 13, lineHeight: 20, marginTop: 10 },

  // Contact footer
  contactCard: {
    backgroundColor: T.surface, borderRadius: 16,
    padding: 20, marginTop: 8, marginBottom: 20, alignItems: "center",
  },
  contactTitle:        { color: T.text, fontSize: 14, fontWeight: "800", marginBottom: 6, textAlign: "center" },
  contactSub:          { color: T.textMuted, fontSize: 12, textAlign: "center", marginBottom: 16, lineHeight: 18 },
  contactBtns:         { flexDirection: "row", gap: 12, width: "100%" },
  contactBtnGreen:     { flex: 1, flexDirection: "row", gap: 6, backgroundColor: T.brandAccent, borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  contactBtnOutline:   { flex: 1, flexDirection: "row", gap: 6, borderWidth: 1.5, borderColor: T.brandAccent, borderRadius: 12, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  contactBtnTextDark:  { color: "#0d1117", fontWeight: "800", fontSize: 13 },
  contactBtnTextLight: { color: T.brandAccent, fontWeight: "800", fontSize: 13 },

  // Version
  version: { color: T.textMuted, fontSize: 11, textAlign: "center", paddingTop: 8 },
});