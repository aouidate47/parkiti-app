const crypto = require('node:crypto');
const { FieldValue, Timestamp } = require('firebase-admin/firestore');
const { reservationMessages } = require('./reservationMessages');
class ReservationError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
function fail(message, code = 'failed-precondition') { throw new ReservationError(code, message); }
function id(value) { return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value); }
function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) fail('Invalid monetary value.');
  const minor = Math.round(value * 100);
  if (!Number.isSafeInteger(minor)) fail('Invalid monetary value.');
  return minor;
}
function price(lot, minutes) {
  const p = lot.pricing || {};
  const hourly = p.pricePerHour ?? lot.pricePerHour ?? p.basePricePerHour ?? p['1h'] ?? lot.normalPrice;
  const cap = p.dayPrice ?? lot.dayPrice ?? p.dayCapPrice ?? 25;
  const fee = p.reservationFeePercent ?? 0.2;
  if (!(hourly > 0) || !(cap > 0) || typeof fee !== 'number' || fee < 0 || fee > 1) fail('Parking pricing is not configured.');
  const parking = Math.min(Math.round(Math.ceil(minutes / 30) * cents(hourly) / 2), cents(cap));
  const surcharge = Math.round(parking * fee);
  if (parking + surcharge <= 0) fail('Invalid parking price.');
  return { parkingCost: parking / 100, reservationFee: surcharge / 100, amount: (parking + surcharge) / 100 };
}
function counters(lot) {
  if (![lot.capacity, lot.available, lot.reserved, lot.occupied].every(n => Number.isInteger(n) && n >= 0)
      || lot.capacity < 1 || lot.available + lot.reserved + lot.occupied !== lot.capacity) fail('Parking counters require reconciliation.');
}
function inbox(db, tx, rid, before, after) {
  for (const m of reservationMessages(before, after)) tx.set(db.collection('notifications').doc(), {
    uid: m.uid, title: m.title, message: m.body, reservationId: rid, type: 'reservation', read: false, createdAt: FieldValue.serverTimestamp() });
}
function result(rid, r) {
  return { reservationId: rid, id: rid, ticketCode: r.ticketCode, amount: r.amount, parkingCost: r.parkingCost,
    reservationFee: r.reservationFee, time: r.time, status: r.status, driverId: r.driverId, guardId: r.guardId,
    lotId: r.lotId, lotName: r.lotName, driverName: r.driverName, durationMinutes: r.durationMinutes, paymentMethod: r.paymentMethod };
}
// Injected database: same implementation runs in production and emulator tests.
function createReservationService(db) {
  async function create(uid, input) {
    if (!uid) fail('Sign in first.', 'unauthenticated');
    const { lotId, durationMinutes, paymentMethod, requestId, expectedAmount } = input || {};
    if (!id(lotId) || !id(requestId) || !Number.isInteger(durationMinutes) || durationMinutes < 30
        || durationMinutes > 1440 || durationMinutes % 15 || !['wallet', 'especes'].includes(paymentMethod)) fail('Invalid reservation.', 'invalid-argument');
    const rid = crypto.createHash('sha256').update(`${uid}:${requestId}`).digest('hex'), ref = db.doc(`reservations/${rid}`);
    return db.runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (existing.exists) {
        const r = existing.data();
        if (r.driverId !== uid || r.lotId !== lotId || r.durationMinutes !== durationMinutes || r.paymentMethod !== paymentMethod) fail('Request ID already used.', 'already-exists');
        return result(rid, r);
      }
      const lotRef = db.doc(`parkingLots/${lotId}`), userRef = db.doc(`users/${uid}`), activeRef = db.doc(`activeReservations/${uid}`);
      const [lotSnap, userSnap, activeSnap] = await Promise.all([tx.get(lotRef), tx.get(userRef), tx.get(activeRef)]);
      if (!lotSnap.exists || !userSnap.exists) fail('Parking or profile not found.', 'not-found');
      const lot = lotSnap.data(), user = userSnap.data();
      if (user.role !== 'driver') fail('Driver account required.', 'permission-denied');
      if (activeSnap.exists) fail('Finish or cancel your current reservation first.');
      if (lot.isOnline !== true || !id(lot.ownerId)) fail('Parking is closed.');
      counters(lot);
      if (lot.available < 1) fail('No spots available.');
      const cost = price(lot, durationMinutes);
      if (typeof expectedAmount !== 'number' || cents(expectedAmount) !== cents(cost.amount)) fail('Price changed. Refresh the parking and try again.');
      const balance = cents(user.walletBalance ?? 0);
      if (paymentMethod === 'wallet' && balance < cents(cost.amount)) fail('Insufficient wallet balance.');
      const now = Date.now(), nav = input.routeDurationMinutes;
      const r = { lotId, driverId: uid, driverName: user.name || 'Conducteur', guardId: lot.ownerId,
        lotName: lot.name || 'Parking', ...cost, durationMinutes, duration: durationMinutes >= 1440 ? 'Journée' : `${durationMinutes}min`,
        paymentMethod, status: paymentMethod === 'wallet' ? 'paid' : 'pending', spotNumber: null,
        ticketCode: `PKT-${crypto.randomBytes(16).toString('hex').toUpperCase()}`,
        time: new Date(now).toLocaleString('fr-FR', { timeZone: 'Africa/Casablanca' }),
        estimatedArrival: Number.isFinite(nav) && nav >= 0 && nav <= 600 ? new Date(now + (nav + 20) * 60000).toISOString() : 'Inconnue',
        createdAt: Timestamp.fromMillis(now), expiresAt: Timestamp.fromMillis(now + 30 * 60000) };
      tx.create(ref, r); tx.set(activeRef, { reservationId: rid });
      for (const uid of [r.driverId, r.guardId]) tx.set(db.doc(`publicProfiles/${uid}`), { activityCount: FieldValue.increment(1) }, { merge: true });
      tx.update(lotRef, { available: lot.available - 1, reserved: lot.reserved + 1, lastReservationId: rid, lastUpdated: FieldValue.serverTimestamp() });
      if (paymentMethod === 'wallet') {
        tx.update(userRef, { walletBalance: (balance - cents(cost.amount)) / 100 });
        tx.create(db.doc(`walletTransactions/payment-${rid}`), { userId: uid, reservationId: rid, lotId, type: 'payment', method: 'wallet', amount: -cost.amount, createdAt: FieldValue.serverTimestamp() });
      }
      inbox(db, tx, rid, null, r);
      return result(rid, r);
    });
  }
  async function action(uid, input, system = false) {
    const { reservationId: rid, action: command } = input || {};
    if (!id(rid)) fail('Invalid reservation.', 'invalid-argument');
    return db.runTransaction(async tx => {
      const ref = db.doc(`reservations/${rid}`), snap = await tx.get(ref);
      if (!snap.exists) fail('Reservation not found.', 'not-found');
      const r = snap.data(), driver = uid === r.driverId, guard = uid === r.guardId;
      const operatorCommand = ['resolveDisputePaid', 'resolveDisputeCancelled', 'confirmCashRefund'].includes(command);
      const operator = operatorCommand && uid ? (await tx.get(db.doc(`users/${uid}`))).data()?.role === 'owner' : false;
      if (operatorCommand && !operator) fail('Owner account required.', 'permission-denied');
      if (!system && (!uid || (!driver && !guard && !operator))) fail('Not authorized.', 'permission-denied');
      const lotRef = db.doc(`parkingLots/${r.lotId}`), lotSnap = await tx.get(lotRef);
      if (!lotSnap.exists) fail('Parking not found.');
      const lot = lotSnap.data(); counters(lot);
      const updates = {}, lotUpdates = {}, expired = r.expiresAt?.toMillis() <= Date.now();
      let refund = false;
      switch (command) {
        case 'resolveDisputePaid': case 'resolveDisputeCancelled':
          if (!['disputed', 'awaiting_driver_confirmation'].includes(r.status) || r.paymentMethod !== 'especes') fail('No cash dispute to resolve.');
          if (typeof input.reason !== 'string' || input.reason.trim().length < 5 || input.reason.length > 1000) fail('An operator explanation is required.', 'invalid-argument');
          updates.resolution = { by: uid, reason: input.reason.trim(), at: Timestamp.now() };
          if (command === 'resolveDisputePaid') {
            updates.status = 'paid'; updates.expiresAt = Timestamp.fromMillis(Date.now() + 30 * 60000);
          } else {
            if (lot.reserved < 1 || typeof input.cashRefundRequired !== 'boolean') fail('Confirm whether a physical cash refund is required.');
            updates.status = 'cancelled'; updates.cashRefundRequired = input.cashRefundRequired;
            Object.assign(lotUpdates, { reserved: lot.reserved - 1, available: lot.available + 1 });
          }
          break;
        case 'confirmCashRefund':
          if (r.status !== 'cancelled' || r.paymentMethod !== 'especes' || !r.cashRefundRequired) fail('No outstanding cash refund.');
          if (typeof input.reason !== 'string' || input.reason.trim().length < 5 || input.reason.length > 1000) fail('Cash refund evidence is required.', 'invalid-argument');
          updates.cashRefundRequired = false;
          updates.cashRefundConfirmed = { by: uid, reason: input.reason.trim(), at: Timestamp.now() }; break;
        case 'requestCash':
          if (!guard || r.paymentMethod !== 'especes') fail('Not authorized.', 'permission-denied');
          if (r.status === 'awaiting_driver_confirmation') return result(rid, r);
          if (r.status !== 'pending' || expired) fail('Reservation is no longer pending.');
          updates.status = 'awaiting_driver_confirmation'; break;
        case 'confirmCash': case 'disputeCash':
          if (!driver || r.paymentMethod !== 'especes') fail('Not authorized.', 'permission-denied');
          updates.status = command === 'confirmCash' ? 'paid' : 'disputed';
          if (r.status === updates.status) return result(rid, r);
          if (r.status !== 'awaiting_driver_confirmation') fail('No payment awaiting confirmation.');
          break;
        case 'confirm':
          if (!guard) fail('Not authorized.', 'permission-denied');
          if (r.status === 'confirmed') return result(rid, r);
          if (r.status !== 'paid' || expired || lot.reserved < 1) fail('Payment or arrival deadline is invalid.');
          updates.status = 'confirmed'; Object.assign(lotUpdates, { reserved: lot.reserved - 1, occupied: lot.occupied + 1 }); break;
        case 'cancel': case 'expire':
          if (r.status === 'cancelled') return result(rid, r);
          if (!['pending', 'paid'].includes(r.status) || lot.reserved < 1) fail('Reservation cannot be cancelled.');
          if (command === 'expire' && (!system || !expired)) fail('Not expired.');
          updates.status = 'cancelled'; Object.assign(lotUpdates, { reserved: lot.reserved - 1, available: lot.available + 1 });
          if (r.paymentMethod === 'especes' && r.status === 'paid') updates.cashRefundRequired = true;
          refund = r.paymentMethod === 'wallet' && r.status === 'paid' && !r.refunded; break;
        case 'arrive':
          if (!driver || !['pending', 'paid', 'confirmed', 'awaiting_driver_confirmation'].includes(r.status)) fail('Arrival not allowed.');
          if (r.driverArrivedAt) return result(rid, r);
          updates.driverArrivedAt = Timestamp.now(); break;
        case 'complete':
          if (!guard) fail('Not authorized.', 'permission-denied');
          if (r.status === 'completed') return result(rid, r);
          if (r.status !== 'confirmed' || lot.occupied < 1) fail('Stay cannot be completed.');
          updates.status = 'completed'; Object.assign(lotUpdates, { occupied: lot.occupied - 1, available: lot.available + 1 }); break;
        default: fail('Unknown action.', 'invalid-argument');
      }
      const userRef = db.doc(`users/${r.driverId}`), userSnap = refund ? await tx.get(userRef) : null;
      const activeRef = db.doc(`activeReservations/${r.driverId}`), activeSnap = await tx.get(activeRef);
      if (refund) {
        if (!userSnap.exists) fail('Refund account missing.');
        const amount = cents(r.amount); if (amount <= 0) fail('Invalid refund.');
        tx.update(userRef, { walletBalance: (cents(userSnap.data().walletBalance ?? 0) + amount) / 100 });
        Object.assign(updates, { refunded: true, refundedAt: FieldValue.serverTimestamp() });
        tx.create(db.doc(`walletTransactions/refund-${rid}`), { userId: r.driverId, reservationId: rid, lotId: r.lotId, type: 'refund', method: 'wallet', amount: amount / 100, createdAt: FieldValue.serverTimestamp() });
      }
      updates.paymentLog = FieldValue.arrayUnion({ uid: uid || 'system', action: command, timestamp: Date.now() });
      if (['cancelled', 'completed'].includes(updates.status)) updates.expiresAt = FieldValue.delete();
      tx.update(ref, updates);
      if (Object.keys(lotUpdates).length) tx.update(lotRef, { ...lotUpdates, lastReservationId: rid, lastUpdated: FieldValue.serverTimestamp() });
      if (['cancelled', 'completed'].includes(updates.status) && activeSnap.data()?.reservationId === rid) tx.delete(activeRef);
      inbox(db, tx, rid, r, { ...r, ...updates });
      return result(rid, { ...r, ...updates });
    });
  }
  return { create, action };
}
module.exports = { createReservationService, ReservationError, price };
