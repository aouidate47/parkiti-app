const { onSchedule } = require('firebase-functions/v2/scheduler');
const admin = require('firebase-admin');
if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();
const WINDOW_MS = 5 * 60 * 1000;
// Use the actual app schema: parkingLots.lastUpdated and users.expoPushToken.
exports.remindGuardsToUpdate = onSchedule('every 5 minutes', async () => {
  const now = Date.now(), lots = await db.collection('parkingLots').where('isOnline', '==', true).get();
  for (const lotSnap of lots.docs) {
    const lot = lotSnap.data();
    const lastUpdate = lot.lastUpdated?.toMillis?.() || Date.parse(lot.createdAt || '') || 0;
    if (lastUpdate > now - WINDOW_MS || !lot.ownerId) continue;
    const uid = lot.ownerId, user = (await db.doc('users/' + uid).get()).data();
    if (!user || user.role !== 'guard') continue;
    const notification = db.doc('notifications/reminder-' + lotSnap.id + '-' + Math.floor(now / WINDOW_MS));
    const created = await db.runTransaction(async tx => {
      if ((await tx.get(notification)).exists) return false;
      tx.create(notification, { uid, type:'spot_update_reminder', title:'Actualisez les places disponibles',
        message:'Vérifiez la disponibilité de votre parking.', read:false, createdAt:admin.firestore.FieldValue.serverTimestamp() });
      return true;
    });
    if (!created || user.notifPush === false || !/^(ExponentPushToken|ExpoPushToken)\[[^\]]+\]$/.test(user.expoPushToken || '')) continue;
    // At most one send attempt per reminder window. Inbox remains available if
    // Expo fails; the next reminder window retries. No provider secrets are logged.
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(15000),
        body:JSON.stringify({to:user.expoPushToken,title:'Actualisez les places disponibles',body:'Vérifiez la disponibilité de votre parking.',sound:'default',channelId:'default'}),
      });
      if (!response.ok) console.error('Reminder push failed', response.status);
    } catch (e) { console.error('Reminder push unavailable', e.name); }
  }
});