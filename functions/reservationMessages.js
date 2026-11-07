// Fixed server-owned wording; no client-supplied notification body is pushed.
function reservationMessages(before, after) {
  if (!after || !after.driverId || !after.guardId) return [];
  if (!before) return [
    { uid: after.driverId, title: "Réservation créée", body: "Votre place est réservée. Retrouvez votre ticket dans PARKITI." },
    { uid: after.guardId, title: "Nouvelle réservation", body: "Un conducteur a réservé une place dans votre parking." },
  ];
  if (!before.driverArrivedAt && after.driverArrivedAt) return [{ uid: after.guardId, title: 'Conducteur arrivé', body: 'Le conducteur a indiqué son arrivée au parking.' }];
  if (before.status === after.status) return [];
  const messages = {
    awaiting_driver_confirmation: [after.driverId, "Confirmez le paiement", "Le gardien a indiqué avoir reçu le paiement. Confirmez ou signalez un problème dans PARKITI."],
    paid: [after.guardId, "Paiement confirmé", "Le conducteur a confirmé son paiement. Vous pouvez valider son arrivée."],
    confirmed: [after.driverId, "Arrivée confirmée", "Le gardien a validé votre arrivée au parking."],
    disputed: [after.guardId, "Paiement contesté", "Le conducteur a signalé un problème avec le paiement."],
  };
  if (after.status === "cancelled") return [after.driverId, after.guardId].map(uid => ({uid,title:"Réservation annulée",body:"La réservation a été annulée. Consultez son historique dans PARKITI."}));
  const message = messages[after.status];
  return message ? [{uid:message[0],title:message[1],body:message[2]}] : [];
}
module.exports = { reservationMessages };
