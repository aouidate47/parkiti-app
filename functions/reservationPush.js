const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const admin = require("firebase-admin");
const { createHash } = require("node:crypto");
const { reservationMessages } = require("./reservationMessages");
if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

exports.onReservationWritten = onDocumentWritten({document:"reservations/{reservationId}",retry:true}, async event => {
  const before=event.data?.before?.data();
  const after=event.data?.after?.data();
  for (const message of reservationMessages(before,after)) {
    const user=(await db.doc(`users/${message.uid}`).get()).data();
    if (user?.notifPush === false) continue;
    const token=user?.expoPushToken;
    if (typeof token !== "string" || !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(token)) continue;
    const key=createHash("sha256").update(`${event.id}:${message.uid}`).digest("hex");
    const delivery=db.doc(`pushDeliveries/${key}`);
    const claimed=await db.runTransaction(async tx => {
      const snap=await tx.get(delivery);const data=snap.data();
      if (data?.status === "sent" || data?.status === "failed") return false;
      if (data?.leaseUntil > Date.now()) throw new Error("Push delivery is already in progress");
      tx.set(delivery,{status:"sending",leaseUntil:Date.now()+60000,reservationId:event.params.reservationId,uid:message.uid});
      return true;
    });
    if (!claimed) continue;
    try {
      const response=await fetch("https://exp.host/--/api/v2/push/send",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({to:token,title:message.title,body:message.body,sound:"default",channelId:"default",data:{reservationId:event.params.reservationId,type:"reservation"}}),
        signal:AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`Expo HTTP ${response.status}`);
      const result=await response.json();const ticket=result.data;
      if (ticket?.status === "error") {
        if (["DeviceNotRegistered","MessageTooBig","InvalidCredentials"].includes(ticket.details?.error)) {
          await delivery.update({status:"failed",error:ticket.details.error});
          continue;
        }
        throw new Error(ticket.details?.error || "Expo push rejected");
      }
      if (ticket?.status !== "ok") throw new Error("Unexpected Expo response");
      await delivery.update({status:"sent",ticketId:ticket.id || null,sentAt:admin.firestore.FieldValue.serverTimestamp()});
    } catch (error) {
      await delivery.update({status:"retry",leaseUntil:0});
      throw error;
    }
  }
});
