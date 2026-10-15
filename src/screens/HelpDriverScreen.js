// ─────────────────────────────────────────────
//  HELP DRIVER SCREEN
//  FAQ & guide for conducteurs only
//  Accessible from DrawerMenuScreen (role = driver)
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

const DRIVER_TOPICS = [
  {
    category: "Avant la réservation",
    icon: "search-outline",
    items: [
      {
        q: "Comment trouver un parking proche de moi ?",
        a: "Ouvrez la carte depuis l'accueil. Les spots disponibles apparaissent en vert. Appuyez sur un marqueur pour voir les détails : tarif, distance, nombre de places.",
      },
      {
        q: "Comment fonctionne la recherche AI ?",
        a: "Tapez en français, arabe ou darija ce que vous cherchez (ex: « parking près de Jemaa el-Fna pas cher »). L'IA analyse votre demande et filtre les résultats en temps réel.",
      },
      {
        q: "Les informations des gardiens sont-elles fiables ?",
        a: "Chaque gardien renseigne manuellement le nombre de places et le tarif. Les données sont mises à jour en temps réel. Vérifiez toujours la note et les avis du spot.",
      },
      {
        q: "Que signifient les couleurs des marqueurs ?",
        a: "Vert = places disponibles · Jaune = presque plein · Rouge = complet. Un marqueur grisé = gardien hors ligne.",
      },
    ],
  },
  {
    category: "Après la réservation",
    icon: "pricetag-outline",
    items: [
      {
        q: "Où voir mon ticket de réservation ?",
        a: "Le ticket s'affiche automatiquement sur votre carte après confirmation. Vous pouvez le retrouver dans Accueil → Activité récente.",
      },
      {
        q: "Puis-je annuler une réservation ?",
        a: "Oui, tant que vous n'êtes pas encore garé. Appuyez sur votre ticket actif et choisissez « Annuler ». Après 5 minutes, le spot est libéré automatiquement.",
      },
      {
        q: "Que faire si le parking est plein à mon arrivée ?",
        a: "Contactez directement le gardien via le bouton « Appeler » sur le ticket. Si le problème persiste, signalez-le pour que nos équipes interviennent.",
      },
      {
        q: "Comment savoir quand partir ?",
        a: "Le gardien peut vous envoyer une notification de fin de session. Vous pouvez aussi mettre fin à la session vous-même depuis le ticket actif.",
      },
    ],
  },
  {
    category: "Paiements",
    icon: "card-outline",
    items: [
      {
        q: "Comment se passe le paiement ?",
        a: "Le paiement se fait directement au gardien en espèces à la sortie, selon le tarif affiché sur la carte. Parkiti ne prélève rien pour l'instant.",
      },
      {
        q: "Le tarif peut-il changer après réservation ?",
        a: "Non. Le tarif affiché au moment de la réservation est fixé. En cas de litige, utilisez le bouton « Signaler un problème » sur votre ticket.",
      },
      {
        q: "Y a-t-il des frais cachés ?",
        a: "Non. Parkiti est gratuit pour les conducteurs. Le seul montant à payer est le tarif parking indiqué par le gardien.",
      },
    ],
  },
  {
    category: "Questions sur les gardiens",
    icon: "shield-outline",
    items: [
      {
        q: "Qui sont les gardiens Parkiti ?",
        a: "Ce sont des gardiens de parking indépendants basés à Marrakech, vérifiés et enregistrés sur Parkiti. Chacun gère son propre lot et fixe son tarif.",
      },
      {
        q: "Que fait le gardien exactement ?",
        a: "Il ouvre et ferme les sessions, met à jour le nombre de places disponibles en temps réel, et accueille les conducteurs à leur arrivée.",
      },
      {
        q: "Comment contacter le gardien de mon spot ?",
        a: "Après réservation, un bouton « Appeler le gardien » apparaît sur votre ticket. Vous pouvez aussi lui envoyer un message via le chat intégré.",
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

export default function HelpDriverScreen({ navigation }) {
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
        <Text style={styles.headerTitle}>Aide Conducteur</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

        {/* Intro card */}
        <View style={styles.introCard}>
          <Ionicons name="car-outline" size={30} color={theme.brandAccent} />
          <View style={{ flex: 1 }}>
            <Text style={styles.introTitle}>Comment pouvons-nous vous aider ?</Text>
            <Text style={styles.introSub}>
              Trouvez rapidement une réponse à vos questions.
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", justifyContent: "center", marginBottom: 18 }}>
          <ParkiTutorialLauncher tour="login" label="Login tour" />
          <ParkiTutorialLauncher tour="driver" label="Map tour" />
        </View>

        {/* Topics */}
        {DRIVER_TOPICS.map((topic, i) => (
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
              onPress={() => Linking.openURL("https://wa.me/212645297934")}
            >
              <Ionicons name="logo-whatsapp" size={16} color="#0d1117" />
              <Text style={styles.contactBtnTextDark}>WhatsApp</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.contactBtnOutline}
              onPress={() => Linking.openURL("mailto:support@Parkiti.app")}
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
  topicTitle: { flex: 1, color: T.text, fontSize: 15, fontWeight: "800" },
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