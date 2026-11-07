const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');
const { createReservationService, ReservationError } = require('./reservationCore');
if (!getApps().length) initializeApp();
const db = getFirestore();
const service = createReservationService(db);
function callable(operation, scope) {
  return onCall(async request => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.emailVerificationRequired === true && request.auth.token.email_verified !== true) throw new HttpsError('permission-denied', 'Verify your email first.');
    try {
      const token = (request.rawRequest.get('authorization') || '').replace(/^Bearer /, '');
      await getAuth().verifyIdToken(token, true);
    } catch { throw new HttpsError('unauthenticated', 'Sign in again.'); }
    try {
      const limitRef = db.doc(`functionLimits/${scope}-${request.auth.uid}`);
      await db.runTransaction(async tx => {
        const data = (await tx.get(limitRef)).data(), now = Date.now();
        const count = data?.resetAt > now ? data.count : 0;
        if (count >= 30) throw new HttpsError('resource-exhausted', 'Too many requests. Try again shortly.');
        tx.set(limitRef, { count: count + 1, resetAt: data?.resetAt > now ? data.resetAt : now + 60000 });
      });
      return await operation(request.auth.uid, request.data);
    }
    catch (e) {
      if (e instanceof HttpsError) throw e;
      if (e instanceof ReservationError) throw new HttpsError(e.code, e.message);
      console.error('Reservation operation failed', e.code || e.name);
      throw new HttpsError('internal', 'Reservation operation failed. Retry with the same request ID.');
    }
  });
}
exports.createReservation = callable(service.create, 'create');
exports.reservationAction = callable(service.action, 'action');
exports.expireReservations = onSchedule('every 5 minutes', async () => {
  const expired = await db.collection('reservations').where('status', 'in', ['pending', 'paid'])
    .where('expiresAt', '<=', Timestamp.now()).limit(200).get();
  for (const snap of expired.docs) {
    try { await service.action(null, { reservationId: snap.id, action: 'expire' }, true); }
    catch (e) { if (!(e instanceof ReservationError)) throw e; }
  }
});
