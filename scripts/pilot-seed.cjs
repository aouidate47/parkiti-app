// Creates fictional accounts only in local emulators. No .env or service keys.
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8188';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
const admin = require('../parking-api/node_modules/firebase-admin');
const app = admin.initializeApp({ projectId: 'demo-parkiti-pilot' }, 'pilot-seed');
const db = app.firestore();
async function seed() {
  for (const [role, phone] of [['driver', '0600000001'], ['guard', '0600000002']]) {
    const uid = 'pilot-' + role, email = '212' + phone.slice(1) + '@parkiti.app';
    try { await app.auth().getUser(uid); }
    catch (error) {
      if (error.code !== 'auth/user-not-found') throw error;
      await app.auth().createUser({ uid, email, password: 'Pilot-Only-2026!', displayName: 'Pilot ' + role });
    }
    const ref = db.doc('users/' + uid);
    if (!(await ref.get()).exists) {
      await ref.create({ name: 'Pilot ' + role, email, phone: '+212' + phone.slice(1), role,
        phoneVerified: false, walletBalance: 0, lotId: null, avatarId: '1',
        createdAt: new Date().toISOString() });
      await db.doc('publicProfiles/' + uid).set({name:'Pilot ' + role,role,avatar:null,ratingSum:0,ratingCount:0});
    }
  }
  console.log('Test driver: 0600000001 | Test guard: 0600000002 | Password: Pilot-Only-2026!');
  console.log('Use existing-account sign-in. The guard creates a test parking through the normal setup screen.');
}
seed().catch(error => {console.error('Pilot seed failed:', error.code || error.message);process.exitCode=1;})
  .finally(() => app.delete());
