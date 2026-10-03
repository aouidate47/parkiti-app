// Run against a local Firestore emulator only. Never uses the production project.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, deleteApp } = require('firebase/app');
const f = require('firebase/firestore');
const babel = require('@babel/core');
const admin = require('../functions/node_modules/firebase-admin');
const PROJECT = 'demo-parkiti-workflow';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8189';
process.env.GCLOUD_PROJECT = PROJECT;
const adminApp = admin.initializeApp({ projectId: PROJECT });
const seed = adminApp.firestore();
const clients=[];
function client(uid) {
  const app=initializeApp({projectId:PROJECT,apiKey:'local-only',appId:uid},uid);
  const db=f.getFirestore(app);
  f.connectFirestoreEmulator(db,'127.0.0.1',8189,{mockUserToken:{sub:uid,user_id:uid}});
  const auth={currentUser:{uid}};
  const code=babel.transformSync(fs.readFileSync(path.join(__dirname,'../src/services/firestore.js'),'utf8'),{babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs']}).code;
  const exports={};new Function('exports','require',code)(exports,(name)=>{if(name==='firebase/firestore')return f;if(name==='../config/firebase')return {db,auth};throw Error(name)});
  clients.push({app,db});return {db,api:exports};
}
const driver=client('driver'),guard=client('guard'),other=client('other');
const base={lotId:'lot',driverId:'driver',driverName:'Test driver',lotName:'Test lot',amount:12,estimatedArrival:'test',paymentMethod:'especes',guardId:'guard',duration:'1h',durationMinutes:60,ticketCode:'TEST-TICKET'};
async function reset(){
  await fetch(`http://127.0.0.1:8189/emulator/v1/projects/${PROJECT}/databases/(default)/documents`,{method:'DELETE'});
  await Promise.all([
    seed.doc('users/driver').set({role:'driver',walletBalance:100}),
    seed.doc('users/guard').set({role:'guard',lotId:'lot'}),
    seed.doc('users/other').set({role:'driver',walletBalance:100}),
    seed.doc('parkingLots/lot').set({ownerId:'guard',capacity:3,available:3,reserved:0,occupied:0,isOnline:true}),
  ]);
}
async function counts(a,r,o){const d=(await seed.doc('parkingLots/lot').get()).data();assert.deepEqual([d.available,d.reserved,d.occupied],[a,r,o]);assert.equal(d.available+d.reserved+d.occupied,d.capacity)}
async function status(id,value){assert.equal((await seed.doc('reservations/'+id).get()).data().status,value)}
let passed=0,failed=0;
async function test(name,fn){await reset();try{await fn();passed++;console.log('PASS '+name)}catch(e){failed++;console.error('FAIL '+name+': '+e.message)}}
(async()=>{
 await test('reservation creates matching driver and guard notifications',async()=>{
   const id=await driver.api.createReservation(base);await counts(2,1,0);await status(id,'pending');
   for(const c of [driver,guard]){const r=await f.getDocFromServer(f.doc(c.db,'reservations',id));assert.equal(r.data().lotId,'lot')}
   const ns=await seed.collection('notifications').get();assert.deepEqual(ns.docs.map(x=>x.data().uid).sort(),['driver','guard']);
 });
 await test('cash confirmation does not occupy a spot before guard check-in',async()=>{
   const id=await driver.api.createReservation(base);
   await guard.api.requestCashPaymentConfirmation(id);
   await driver.api.confirmCashPayment(id);await status(id,'paid');await counts(2,1,0);
   await guard.api.confirmReservation(id,{lotId:'lot',driverId:'driver',lotName:'Test lot'});await counts(2,0,1);
 });
 await test('repeated guard confirmation cannot count a car twice',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet',status:'paid'});
   await guard.api.confirmReservation(id,{lotId:'lot',driverId:'driver',lotName:'Test lot'});
   await guard.api.confirmReservation(id,{lotId:'lot',driverId:'driver',lotName:'Test lot'}).catch(()=>{});await counts(2,0,1);
 });
 await test('cash cancellation restores capacity and keeps history',async()=>{
   const id=await driver.api.createReservation(base);await driver.api.cancelReservation(id);await status(id,'cancelled');await counts(3,0,0);
 });
 await test('wallet cancellation refunds once, even when repeated',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet',status:'paid'});
   assert.equal((await seed.doc('users/driver').get()).data().walletBalance,88);
   await driver.api.cancelReservation(id);await driver.api.cancelReservation(id).catch(()=>{});
   assert.equal((await seed.doc('users/driver').get()).data().walletBalance,100);await counts(3,0,0);
 });
 await test('QR scan requires paid status and the correct guard',async()=>{
   const id=await driver.api.createReservation(base);assert.equal(await guard.api.validateTicketCode(base.ticketCode),null);await status(id,'pending');await counts(2,1,0);
 });
 await test('closed lot cannot receive reservations',async()=>{
   await seed.doc('parkingLots/lot').update({isOnline:false});await assert.rejects(()=>driver.api.createReservation(base));await counts(3,0,0);
 });
 await test('guard cancellation returns the space and notifies the driver',async()=>{
   const id=await driver.api.createReservation(base);await guard.api.cancelReservation(id);await status(id,'cancelled');await counts(3,0,0);
   const ns=await f.getDocs(f.query(f.collection(driver.db,'notifications'),f.where('uid','==','driver')));assert.equal(ns.size,2);
 });
 await test('paid QR validates once, and a second scan cannot duplicate occupancy',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet'});
   const result=await guard.api.validateTicketCode(base.ticketCode);assert.equal(result.id,id);await status(id,'confirmed');await counts(2,0,1);
   assert.equal(await guard.api.validateTicketCode(base.ticketCode),null);await counts(2,0,1);
 });
 await test('wrong guard cannot validate a ticket',async()=>{
   await driver.api.createReservation({...base,paymentMethod:'wallet'});assert.equal(await other.api.validateTicketCode(base.ticketCode),null);await counts(2,1,0);
 });
 await test('driver observes guard confirmation through a live subscription',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet'});let stop;
   const confirmed=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No live confirmation')),5000);stop=f.onSnapshot(f.doc(driver.db,'reservations',id),snap=>{if(snap.data()?.status==='confirmed'){clearTimeout(timer);resolve()}},reject)});
   try{await guard.api.confirmReservation(id);await confirmed}finally{stop?.()}
 });
 await test('cancellation racing confirmation preserves capacity and a single outcome',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet'});
   await Promise.allSettled([driver.api.cancelReservation(id),guard.api.confirmReservation(id)]);
   const r=(await seed.doc('reservations/'+id).get()).data();
   if(r.status==='cancelled'){await counts(3,0,0);assert.equal((await seed.doc('users/driver').get()).data().walletBalance,100)}else{assert.equal(r.status,'confirmed');await counts(2,0,1);assert.equal((await seed.doc('users/driver').get()).data().walletBalance,88)}
 });
 await test('spot adjustment cannot consume reserved spaces',async()=>{
   await driver.api.createReservation(base);await guard.api.updateSpotCount('lot',10);await counts(2,1,0);
 });
 await test('cash payment dispute blocks confirmation and preserves held capacity',async()=>{
   const id=await driver.api.createReservation(base);await guard.api.requestCashPaymentConfirmation(id);await driver.api.disputeCashPayment(id);
   await assert.rejects(()=>guard.api.confirmReservation(id));await counts(2,1,0);
 });
 await test('guard wallet cancellation is refunded once by the server trigger',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet'});
   const before=await seed.doc('reservations/'+id).get();await guard.api.cancelReservation(id);const after=await seed.doc('reservations/'+id).get();
   const handler=require('../functions/Functionswalletcancellation').onReservationCancelled;
   const event={data:{before,after},params:{reservationId:id}};
   await handler.run(event);await handler.run(event);
   assert.equal((await seed.doc('users/driver').get()).data().walletBalance,100);await counts(3,0,0);
 });
 await test('cash request and dispute write notifications for the other role',async()=>{
   const id=await driver.api.createReservation(base);await guard.api.requestCashPaymentConfirmation(id);await driver.api.disputeCashPayment(id);
   for(const uid of ['driver','guard']){const ns=await seed.collection('notifications').where('uid','==',uid).get();assert.equal(ns.size,2)}
 });
 await test('expired tickets cannot be validated and can still be cancelled',async()=>{
   const id=await driver.api.createReservation({...base,paymentMethod:'wallet'});await seed.doc('reservations/'+id).update({expiresAt:admin.firestore.Timestamp.fromMillis(1)});
   await assert.rejects(()=>guard.api.validateTicketCode(base.ticketCode));await driver.api.cancelReservation(id);await counts(3,0,0);
 });
 await test('only one reservation wins the final spot',async()=>{
   await seed.doc('parkingLots/lot').update({capacity:1,available:1});const rs=await Promise.allSettled([driver.api.createReservation(base),driver.api.createReservation(base)]);assert.equal(rs.filter(x=>x.status==='fulfilled').length,1);await counts(0,1,0);
 });
 await test('another driver cannot confirm or read someone else’s reservation',async()=>{
   const id=await driver.api.createReservation(base);await assert.rejects(()=>f.getDocFromServer(f.doc(other.db,'reservations',id)));await assert.rejects(()=>other.api.confirmReservation(id));await counts(2,1,0);
 });
 console.log(JSON.stringify({passed,failed}));
})().catch(e=>{console.error(e);failed++}).finally(async()=>{await Promise.all(clients.map(async c=>{await f.terminate(c.db);await deleteApp(c.app)}));await Promise.all(admin.apps.map(app=>app.delete()));process.exitCode=failed?1:0});
