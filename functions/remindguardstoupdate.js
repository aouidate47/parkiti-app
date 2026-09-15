const { onSchedule } = require('firebase-functions/v2/scheduler');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp();
}

const db = admin.firestore();

const REMINDER_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/**
 * Scheduled every 10 minutes.
 *
 * Finds guards who are on shift AND haven't touched
 * `lastSpotUpdateAt` within the last 10 minutes, then:
 *   1. Sends them an Expo push notification (if they have a token).
 *   2. Writes a doc to `notifications` so it shows up in the
 *      in-app inbox (NotificationScreen.js), even without push.
 *
 * Guards who updated within the window simply won't match the
 * query, so they're skipped -- no extra "already reminded" flag
 * is needed. If they stay stale across multiple runs, they'll be
 * reminded again each run, which matches "every 10-min check".
 *
 * NOTE: requires a Firestore composite index on
 * guards(isOnShift ASC, lastSpotUpdateAt ASC). Firestore will
 * give you a direct console link to create it the first time
 * this function runs, if it doesn't exist yet.
 */
exports.remindGuardsToUpdate = onSchedule('every 10 minutes', async (event) => {
  const now = admin.firestore.Timestamp.now();
  const cutoff = admin.firestore.Timestamp.fromMillis(
    now.toMillis() - REMINDER_WINDOW_MS
  );

  let guardsSnap;
  try {
    guardsSnap = await db
      .collection('guards')
      .where('isOnShift', '==', true)
      // ^ Remove this line temporarily if `isOnShift` doesn't exist
      // yet in your schema -- see the "Open item" note in the setup
      // doc. Removing it will notify ALL guards regardless of shift.
      .where('lastSpotUpdateAt', '<=', cutoff)
      .get();
  } catch (err) {
    logger.error('remindGuardsToUpdate: query failed', err);
    return;
  }

  if (guardsSnap.empty) {
    logger.info('remindGuardsToUpdate: no stale guards found');
    return;
  }

  const results = await Promise.allSettled(
    guardsSnap.docs.map((doc) => remindOneGuard(doc, now))
  );

  const failures = results.filter((r) => r.status === 'rejected');
  if (failures.length) {
    logger.error(
      `remindGuardsToUpdate: ${failures.length}/${results.length} reminders failed`,
      failures.map((f) => f.reason)
    );
  }

  logger.info(
    `remindGuardsToUpdate: processed ${guardsSnap.size} stale guard(s)`
  );
});

async function remindOneGuard(guardDoc, now) {
  const guardId = guardDoc.id;
  const guard = guardDoc.data();
  const pushToken = guard.expoPushToken;

  // Always log an in-app notification, even if there's no push token yet.
  const notificationRef = db.collection('notifications').doc();
  const writes = [
    notificationRef.set({
      guardId,
      type: 'spot_update_reminder',
      title: 'Update your spot availability',
      body: "It's been 10+ minutes since your last update. Tap to update now.",
      createdAt: now,
      read: false,
    }),
  ];

  if (pushToken && isValidExpoPushToken(pushToken)) {
    writes.push(sendExpoPush(pushToken, guardId));
  } else if (!pushToken) {
    logger.warn(`remindOneGuard: guard ${guardId} has no expoPushToken`);
  } else {
    logger.warn(`remindOneGuard: guard ${guardId} has an invalid push token`);
  }

  await Promise.all(writes);
}

function isValidExpoPushToken(token) {
  return (
    typeof token === 'string' &&
    (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['))
  );
}

async function sendExpoPush(pushToken, guardId) {
  const message = {
    to: pushToken,
    sound: 'default',
    title: 'Update your spot availability',
    body: "It's been 10+ minutes since your last update. Tap to update now.",
    data: { type: 'spot_update_reminder', guardId },
  };

  // Requires Node 18+ runtime for global fetch (set "engines": { "node": "18" }
  // in functions/package.json). Otherwise swap in node-fetch.
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
  });

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      `Expo push failed for guard ${guardId}: ${response.status} ${JSON.stringify(
        result
      )}`
    );
  }

  const ticket = result && result.data;
  if (ticket && ticket.status === 'error') {
    throw new Error(
      `Expo push ticket error for guard ${guardId}: ${ticket.message} (${
        ticket.details && ticket.details.error
      })`
    );
  }

  return ticket;
}