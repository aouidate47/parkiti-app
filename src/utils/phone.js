// ─────────────────────────────────────────────
//  PHONE UTILS — shared by RegisterScreen & LoginScreen
//  Keep this as the single source of truth so signup and
//  login never generate mismatched Firebase identifiers.
// ─────────────────────────────────────────────

// Numéro de téléphone : validation basique
export const isValidPhone = (v) => /^\+?[0-9]{8,15}$/.test(v.replace(/\s/g, ""));

// Construit un identifiant "email" stable à partir du numéro de téléphone.
// Nécessaire uniquement parce que Firebase Auth (email/password) attend
// un email. Ce n'est PAS une adresse réelle — ne jamais l'afficher à
// l'utilisateur ni l'utiliser pour un envoi de mail (ex: reset password).
export const pseudoEmailFromPhone = (phone) =>
  `${phone.replace(/[^0-9]/g, "")}@parkiti.app`;