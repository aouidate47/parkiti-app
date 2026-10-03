// Canonical digits: Moroccan numbers always become 212XXXXXXXXX.
export const normalizePhoneDigits = (phone) => {
  let d = String(phone).replace(/[^0-9]/g, "");
  if (d.startsWith("00")) d = d.slice(2);                 // 00212...
  if (d.startsWith("212")) return d;                      // +212612345678
  if (/^0[5-7]\d{8}$/.test(d)) return "212" + d.slice(1); // 0612345678
  if (/^[5-7]\d{8}$/.test(d)) return "212" + d;           // 612345678
  return d;                                               // other countries unchanged
};

// Used at REGISTER: one canonical email per phone number.
export const pseudoEmailFromPhone = (phone) =>
  `${normalizePhoneDigits(phone)}@parkiti.app`;

// Used at LOGIN: canonical first, then the formats older accounts were created with.
export const pseudoEmailCandidates = (phone) => {
  const canon = normalizePhoneDigits(phone);
  const digits = [canon];
  if (canon.startsWith("212")) {
    const national = canon.slice(3);
    digits.push("0" + national, national);
  }
  digits.push(String(phone).replace(/[^0-9]/g, "")); 
  return [...new Set(digits)].map((d) => `${d}@parkiti.app`);
};


export const isValidPhone = (phone) => {
  const d = normalizePhoneDigits(phone);
  if (d.startsWith("212")) return /^212[5-7]\d{8}$/.test(d);
  return d.length >= 8 && d.length <= 15;
};