// Runs only against the isolated local demo project; never loads .env.
const assert = require('node:assert/strict'), crypto = require('node:crypto');
const fs = require('node:fs'), path = require('node:path'), babel = require('@babel/core');
const { initializeApp, deleteApp } = require('firebase/app');
const f = require('firebase/firestore');
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8189';
process.env.GCLOUD_PROJECT = 'demo-parkiti-workflow';
const admin = require('../parking-api/node_modules/firebase-admin');
const adminApp = admin.initializeApp({ projectId: process.env.GCLOUD_PROJECT });
const db = adminApp.firestore();
const { createReservationService } = require('../parking-api/lib/reservationCore');
const service = createReservationService(db);
const { createApp } = require('../parking-api/app');
const { createExpirySweep } = require('../parking-api/lib/reservationExpiry');
let server, apiBase;
function mobileModule(file, dependencies) {
  const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/services/', file), 'utf8'), {
    babelrc: false, configFile: false, plugins: ['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const exports = {};
  new Function('exports', 'require', code)(exports, name => {
    if (!(name in dependencies)) throw Error(name);
    return dependencies[name];
  });
  return exports;
}
const { createPaymentService } = require('../parking-api/lib/payments');
const clients = [];
function client(uid, claims = {}) {
  const app = initializeApp({ projectId: process.env.GCLOUD_PROJECT, apiKey: 'local-only', appId: uid }, uid + JSON.stringify(claims));
  const database = f.getFirestore(app);
  f.connectFirestoreEmulator(database, '127.0.0.1', 8189, { mockUserToken: { sub: uid, user_id: uid, ...claims } });
  const code = babel.transformSync(fs.readFileSync(path.join(__dirname,'../src/services/firestore.js'),'utf8'), {
    babelrc:false, configFile:false, plugins:['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const exports = {};
  new Function('exports','require',code)(exports, name => {
    if (name === 'firebase/firestore') return f;
    if (name === 'expo-file-system/legacy') return {__esModule:true};
    if (name === '../config/firebase') return { db: database, auth: {currentUser:{uid}} };
    if (name === './reservations') return mobileModule('reservations.js', {
      './apiClient': mobileModule('apiClient.js', {
        '../config/firebase': { auth: { currentUser: { getIdToken: async () => uid } } },
        '../config/api': { get API_BASE_URL() { return apiBase; } },
      }),
    });
    throw Error(name);
  });
  const c = { app, db: database, api: exports }; clients.push(c); return c;
}
const driver = client('driver'), guard = client('guard'), other = client('other');
const base = { lotId:'lot',durationMinutes:60,paymentMethod:'especes',expectedAmount:12 };
const book = (c=driver, extra={}) => c.api.createReservation({...base,requestId:crypto.randomUUID(),...extra});
async function reset() {
  const response = await fetch('http://127.0.0.1:8189/emulator/v1/projects/demo-parkiti-workflow/databases/(default)/documents',{method:'DELETE'});
  assert.equal(response.ok,true);
  await Promise.all([
    db.doc('users/driver').set({role:'driver',name:'Driver',walletBalance:100}),
    db.doc('users/guard').set({role:'guard',name:'Guard',lotId:'lot'}),
    db.doc('users/other').set({role:'driver',name:'Other',walletBalance:100}),
    db.doc('users/owner').set({role:'owner',name:'Owner'}),
    db.doc('publicProfiles/driver').set({name:'Driver',role:'driver',ratingSum:0,ratingCount:0}),
    db.doc('publicProfiles/guard').set({name:'Guard',role:'guard',ratingSum:0,ratingCount:0}),
    db.doc('parkingLots/lot').set({ownerId:'guard',name:'Lot',capacity:3,available:3,reserved:0,occupied:0,isOnline:true,pricing:{pricePerHour:10,dayPrice:25}}),
  ]);
}
async function counts(a,r,o) { const d=(await db.doc('parkingLots/lot').get()).data();assert.deepEqual([d.available,d.reserved,d.occupied],[a,r,o]);assert.equal(a+r+o,d.capacity); }
const read = async p => (await db.doc(p).get()).data();
let passed=0,failed=0;
async function test(name,fn) { await reset();try {await fn();passed++;console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name, e.message);} }
(async()=>{
  // Only this local fixture accepts fake UID tokens. Production uses Firebase Admin.
  const app = createApp({ db, admin: { auth: () => ({ verifyIdToken: async (token, revoked) => {
    assert.equal(revoked, true);
    if (!['driver', 'guard', 'other', 'owner'].includes(token)) throw Error('Invalid test token');
    return { uid: token };
  } }) } });
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  apiBase = 'http://127.0.0.1:' + server.address().port;
  await test('email verification is required by Firestore rules, not only the UI', async () => {
    await db.doc('users/email-driver').set({role:'driver',name:'Email driver',walletBalance:0});
    const pending=client('email-driver',{emailVerificationRequired:true,email_verified:false});
    const verified=client('email-driver',{emailVerificationRequired:true,email_verified:true});
    await assert.rejects(()=>f.getDoc(f.doc(pending.db,'users/email-driver')));
    await assert.rejects(()=>f.getDocs(f.collection(pending.db,'parkingLots')));
    assert.equal((await f.getDoc(f.doc(verified.db,'users/email-driver'))).exists(),true);
  });
  await test('standalone API reservation core matches the retained Functions implementation', async () => {
    for (const name of ['reservationCore.js', 'reservationMessages.js']) {
      assert.equal(fs.readFileSync(path.join(__dirname, '../parking-api/lib/', name), 'utf8'),
        fs.readFileSync(path.join(__dirname, '../functions/', name), 'utf8'));
    }
  });
  await test('reservation HTTP endpoints reject unauthenticated requests and spoofed identities', async () => {
    for (const route of ['/api/reservations', '/api/reservations/action']) {
      const response = await fetch(apiBase + route, {method:'POST', headers:{'Content-Type':'application/json'}, body:'{}'});
      assert.equal(response.status, 401);
    }
    const r = await book(driver, {uid:'other',driverId:'other'});
    assert.equal(r.driverId, 'driver');
    await assert.rejects(() => other.api.cancelReservation(r.reservationId), /Not authorized/);
    const response = await fetch(apiBase + '/api/reservations/action', {method:'POST',
      headers:{'Content-Type':'application/json',Authorization:'Bearer driver'},
      body:JSON.stringify({reservationId:r.reservationId,action:'expire',system:true})});
    assert.equal(response.status, 409);
    await counts(2,1,0);
  });
  await test('API expiry worker releases overdue bookings once and preserves disputed cash', async () => {
    const r = await book(driver, {paymentMethod:'wallet'});
    const held = await book(other);
    await guard.api.requestCashPaymentConfirmation(held.reservationId);
    await other.api.disputeCashPayment(held.reservationId);
    for (const id of [r.reservationId, held.reservationId]) await db.doc('reservations/'+id).update({expiresAt:admin.firestore.Timestamp.fromMillis(1)});
    await Promise.all([createExpirySweep(db)(), createExpirySweep(db)()]);
    await createExpirySweep(db)();
    await counts(2,1,0);
    assert.equal((await read('users/driver')).walletBalance,100);
    assert.equal((await read('reservations/'+r.reservationId)).expiresAt,undefined);
    assert.equal((await read('reservations/'+held.reservationId)).status,'disputed');
  });
  await test('authoritative booking and inbox; wallet charged once on concurrent retries',async()=>{
    const input={...base,paymentMethod:'wallet',requestId:crypto.randomUUID()};
    const [a,b]=await Promise.all([driver.api.createReservation(input),driver.api.createReservation(input)]);
    assert.equal(a.reservationId,b.reservationId);assert.equal(a.amount,12);assert.ok(a.ticketCode.startsWith('PKT-'));
    assert.equal((await read('users/driver')).walletBalance,88);await counts(2,1,0);
    assert.equal((await db.collection('notifications').get()).size,2);
    assert.equal((await read('publicProfiles/driver')).activityCount,1);
    assert.equal((await read('publicProfiles/guard')).activityCount,1);
    await assert.rejects(()=>driver.api.createReservation({...input,durationMinutes:90}));
  });
  await test('tampered price, duration, non-driver, closed lot and insufficient funds fail',async()=>{
    await assert.rejects(()=>book(driver,{expectedAmount:1}));
    await assert.rejects(()=>book(driver,{durationMinutes:31}));
    await assert.rejects(()=>book(guard));
    await db.doc('parkingLots/lot').update({isOnline:false});await assert.rejects(()=>book());
    await db.doc('parkingLots/lot').update({isOnline:true});
    await db.doc('users/driver').update({walletBalance:0});await assert.rejects(()=>book(driver,{paymentMethod:'wallet'}));
    await counts(3,0,0);
  });
  await test('cash request, confirmation, QR and completion preserve capacity',async()=>{
    const r=await book();assert.equal(await guard.api.validateTicketCode(r.ticketCode),null);
    await guard.api.requestCashPaymentConfirmation(r.reservationId);
    await driver.api.confirmCashPayment(r.reservationId);await counts(2,1,0);
    assert.equal((await guard.api.validateTicketCode(r.ticketCode)).id,r.reservationId);await counts(2,0,1);
    assert.equal(await guard.api.validateTicketCode(r.ticketCode),null);
    await guard.api.completeReservation(r.reservationId);await guard.api.completeReservation(r.reservationId);await counts(3,0,0);
    assert.equal((await read('reservations/'+r.reservationId)).status,'completed');
  });
  await test('concurrent wallet cancellations and legacy trigger cannot double refund',async()=>{
    const r=await book(driver,{paymentMethod:'wallet'}),ref=db.doc('reservations/'+r.reservationId),before=await ref.get();
    await Promise.all([driver.api.cancelReservation(r.reservationId),guard.api.cancelReservation(r.reservationId)]);
    const after=await ref.get(),handler=require('../functions/Functionswalletcancellation').onReservationCancelled;
    // A real Function event carries references from its own Admin SDK installation.
    const legacyDB = require('../functions/node_modules/firebase-admin').firestore();
    const legacyAfter = { data: () => after.data(), ref: legacyDB.doc(ref.path) };
    await handler.run({data:{before,after:legacyAfter},params:{reservationId:r.reservationId}});
    await handler.run({data:{before,after:legacyAfter},params:{reservationId:r.reservationId}});
    assert.equal((await read('users/driver')).walletBalance,100);await counts(3,0,0);
    assert.equal((await db.collection('walletTransactions').where('type','==','refund').get()).size,1);
  });
  await test('last spot is won by one of two drivers',async()=>{
    await db.doc('parkingLots/lot').update({capacity:1,available:1});
    const results=await Promise.allSettled([book(),book(other)]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);await counts(0,1,0);
  });
  await test('confirmation racing cancellation has one valid outcome',async()=>{
    const r=await book(driver,{paymentMethod:'wallet'});
    await Promise.allSettled([driver.api.cancelReservation(r.reservationId),guard.api.confirmReservation(r.reservationId)]);
    const after=await read('reservations/'+r.reservationId);
    if(after.status==='cancelled'){await counts(3,0,0);assert.equal((await read('users/driver')).walletBalance,100);}
    else{assert.equal(after.status,'confirmed');await counts(2,0,1);assert.equal((await read('users/driver')).walletBalance,88);}
  });
  await test('expiry refunds wallet once; disputed cash remains held',async()=>{
    const r=await book(driver,{paymentMethod:'wallet'});
    await db.doc('reservations/'+r.reservationId).update({expiresAt:admin.firestore.Timestamp.fromMillis(1)});
    await assert.rejects(()=>guard.api.validateTicketCode(r.ticketCode));
    await service.action(null,{reservationId:r.reservationId,action:'expire'},true);
    await counts(3,0,0);assert.equal((await read('users/driver')).walletBalance,100);
    const cash=await book();await guard.api.requestCashPaymentConfirmation(cash.reservationId);
    await driver.api.disputeCashPayment(cash.reservationId);
    await assert.rejects(()=>guard.api.confirmReservation(cash.reservationId));await counts(2,1,0);
  });
  await test('arrival is authorized, server-stamped and notifies only once',async()=>{
    const r=await book();
    await assert.rejects(()=>other.api.markDriverArrived(r.reservationId));
    await driver.api.markDriverArrived(r.reservationId);await driver.api.markDriverArrived(r.reservationId);
    assert.ok((await read('reservations/'+r.reservationId)).driverArrivedAt);
    assert.equal((await db.collection('notifications').where('uid','==','guard').get()).size,2);
  });
  await test('only owner resolves cash disputes and records physical cash refund evidence',async()=>{
    const r=await book();await guard.api.requestCashPaymentConfirmation(r.reservationId);await driver.api.disputeCashPayment(r.reservationId);
    const input={reservationId:r.reservationId,action:'resolveDisputeCancelled',reason:'Cash must be returned',cashRefundRequired:true};
    await assert.rejects(()=>service.action('guard',input));
    await service.action('owner',input);await counts(3,0,0);
    assert.equal((await read('reservations/'+r.reservationId)).cashRefundRequired,true);
    await service.action('owner',{reservationId:r.reservationId,action:'confirmCashRefund',reason:'Receipt checked by operator'});
    assert.equal((await read('reservations/'+r.reservationId)).cashRefundRequired,false);
    assert.equal((await read('users/driver')).walletBalance,100);
  });
  await test('guard setup and settings writes remain allowed; drivers cannot create lots',async()=>{
    const lot={name:'New lot',occupied:0,reserved:0,capacity:2,available:2,zone:'A',openTime:'08:00',closeTime:'20:00',isOnline:true,ownerId:'guard',ownerName:'Guard',latitude:31,longitude:-8,pricing:{pricePerHour:10,dayPrice:25},createdAt:new Date().toISOString()};
    await f.setDoc(f.doc(guard.db,'parkingLots/lot-guard'),lot);
    await f.updateDoc(f.doc(guard.db,'users/guard'),{lotId:'lot-guard'});
    await guard.api.setPublicProfileLot('guard','lot-guard');
    await f.updateDoc(f.doc(driver.db,'users/driver'),{notifPush:false,notifEmail:false,lang:'fr'});
    await assert.rejects(()=>f.setDoc(f.doc(driver.db,'parkingLots/lot-driver'),{...lot,ownerId:'driver'}));
    await db.doc('parkingLots/lot-guard').delete();
    await f.setDoc(f.doc(guard.db,'parkingLots/lot-guard'),{...lot,pricing:{pricePerHour:10,dayPrice:null}});
  });
  await test('driver receives live server confirmation',async()=>{
    const r=await book(driver,{paymentMethod:'wallet'});let stop,timer;
    const observed=new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('No update')),8000);stop=f.onSnapshot(f.doc(driver.db,'reservations',r.reservationId),s=>{if(s.data()?.status==='confirmed')resolve();},reject);});
    try{await guard.api.confirmReservation(r.reservationId);await observed;}finally{clearTimeout(timer);stop?.();}
  });
  await test('unrelated users cannot read or act on another reservation',async()=>{
    const r=await book();
    await assert.rejects(()=>f.getDocFromServer(f.doc(other.db,'reservations',r.reservationId)));
    await assert.rejects(()=>other.api.confirmReservation(r.reservationId));
    await assert.rejects(()=>other.api.cancelReservation(r.reservationId));
  });
  await test('rules deny direct booking, wallet, price, ledger and status tampering',async()=>{
    const r=await book();
    for(const [p,data] of [['reservations/hacked',{driverId:'driver',amount:1}],['users/driver',{walletBalance:999}],['reservations/'+r.reservationId,{amount:1,status:'paid'}],['walletTransactions/fake',{userId:'driver',amount:100}]]) {
      await assert.rejects(()=>f.setDoc(f.doc(driver.db,p),data,{merge:true}));
    }
    await assert.rejects(()=>f.setDoc(f.doc(other.db,'users/other'),{role:'owner'},{merge:true}));
    await assert.rejects(()=>f.setDoc(f.doc(other.db,'users/new'),{role:'driver'}));
  });
  await test('guard adjusts walk-in occupancy without stealing reserved spaces',async()=>{
    await book();await guard.api.updateSpotCount('lot',10);await counts(2,1,0);
    await guard.api.updateSpotCount('lot',-1);await counts(1,1,1);
    await assert.rejects(()=>f.updateDoc(f.doc(guard.db,'parkingLots/lot'),{reserved:0,available:3}));
  });
  await test('location visible to destination guard and driver, denied to unrelated driver',async()=>{
    await f.setDoc(f.doc(driver.db,'driverLocations/driver'),{lat:31,lng:-8,heading:0,status:'navigating',reservationId:null,lotId:'lot',updatedAt:f.serverTimestamp()});
    assert.ok((await f.getDocFromServer(f.doc(guard.db,'driverLocations/driver'))).exists());
    assert.equal((await f.getDocs(f.query(f.collection(guard.db,'driverLocations'),f.where('lotId','==','lot')))).size,1);
    await assert.rejects(()=>f.getDocFromServer(f.doc(other.db,'driverLocations/driver')));
    await f.deleteDoc(f.doc(driver.db,'driverLocations/driver'));
  });
  await test('notifications cannot be forged or retargeted; recipient can mark read',async()=>{
    const r=await book();
    await assert.rejects(()=>f.addDoc(f.collection(driver.db,'notifications'),{uid:'guard',message:'fake'}));
    const ns=await f.getDocs(f.query(f.collection(driver.db,'notifications'),f.where('uid','==','driver')));
    await driver.api.markNotificationRead(ns.docs[0].id);
    await assert.rejects(()=>f.updateDoc(ns.docs[0].ref,{uid:'other'}));
    assert.ok(r.reservationId);
  });
  await test('ratings enforce counterpart, unique ID, integer stars and protected aggregates',async()=>{
    const r=await book(driver,{paymentMethod:'wallet'});
    const data={reservationId:r.reservationId,raterId:'driver',raterRole:'driver',raterName:'Driver',ratedUserId:'guard',stars:5,comment:null,createdAt:f.serverTimestamp()};
    const ref=f.doc(driver.db,'ratings',r.reservationId+'_driver');
    await assert.rejects(()=>f.setDoc(ref,{...data,ratedUserId:'other'}));
    await assert.rejects(()=>f.setDoc(ref,{...data,stars:4.5}));
    await assert.rejects(()=>f.setDoc(f.doc(driver.db,'ratings','random'),data));
    await f.setDoc(ref,data);await assert.rejects(()=>f.setDoc(ref,data));
    await guard.api.submitRating({reservationId:r.reservationId,raterId:'guard',raterRole:'guard',raterName:'Stale name',ratedUserId:'driver',stars:4});
    assert.equal((await read('ratings/'+r.reservationId+'_guard')).raterName,'Guard');
    await assert.rejects(()=>f.updateDoc(f.doc(driver.db,'publicProfiles/driver'),{ratingSum:999}));
    await assert.rejects(()=>f.setDoc(f.doc(other.db,'publicProfiles/other'),{name:'Other',ratingSum:999}));
    await driver.api.updatePublicProfile('driver',{name:'Updated'});
  });
  await test('CMI callback verifies before credit, matches order and credits once under concurrency',async()=>{
    let event; const adapter={assertConfigured(){},async createSession(){return {gatewayUrl:'https://example.invalid',fields:{}};},async verifyCallback(){return event;}};
    const payments=createPaymentService(db,adapter);
    const order=await payments.create('driver',{amount:25,requestId:crypto.randomUUID()});
    event={orderId:order.orderId,amountMinor:1,currency:'MAD',status:'approved',transactionId:'provider-test'};
    await assert.rejects(()=>payments.callback({}));assert.equal((await read('users/driver')).walletBalance,100);
    event.amountMinor=2500;
    await Promise.all([payments.callback({}),payments.callback({}),payments.callback({})]);
    assert.equal((await read('users/driver')).walletBalance,125);
    const second=await payments.create('other',{amount:25,requestId:crypto.randomUUID()});
    event.orderId=second.orderId;await assert.rejects(()=>payments.callback({}));
    assert.equal((await read('users/other')).walletBalance,100);
    const blocked=createPaymentService(db,require('../parking-api/lib/cmiAdapter'));
    await assert.rejects(()=>blocked.create('driver',{amount:25,requestId:crypto.randomUUID()}),/awaiting provider/);
    await assert.rejects(()=>blocked.callback({}),/awaiting provider/);
  });
  console.log(JSON.stringify({passed,failed}));
})().catch(e=>{console.error(e.message);failed++;}).finally(async()=>{
  if (server) await new Promise(resolve => server.close(resolve));
  await Promise.all(clients.map(async c=>{await f.terminate(c.db);await deleteApp(c.app);}));
  await adminApp.delete();
  await Promise.all(require('../functions/node_modules/firebase-admin').apps.map(app => app.delete()));
  process.exitCode=failed?1:0;
});
