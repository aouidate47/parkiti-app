const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const babel=require('@babel/core');
const {reservationMessages}=require('../functions/reservationMessages');
const code=babel.transformSync(fs.readFileSync(path.join(__dirname,'../src/services/locationTracking.js'),'utf8'),{babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs']}).code;
const moduleExports={};new Function('exports',code)(moduleExports);
const {createLocationTracker}=moduleExports;
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}
test('stop removes a GPS watcher that finishes starting after cancellation',async()=>{
 const pending=deferred();let removed=0;const tracker=createLocationTracker({watchPositionAsync:()=>pending.promise});const start=tracker.start('nav',{},()=>{});tracker.stop('nav');pending.resolve({remove(){removed++}});assert.equal(await start,null);assert.equal(removed,1);
});
test('switching watchers ignores old GPS events',async()=>{
 const callbacks=[];let updates=0,removed=0;const tracker=createLocationTracker({async watchPositionAsync(opts,cb){callbacks.push(cb);return {remove(){removed++}}}});
 await tracker.start('nav',{},()=>updates++);await tracker.start('nav',{},()=>updates++);callbacks[0]({});callbacks[1]({});assert.equal(updates,1);assert.equal(removed,1);tracker.dispose();callbacks[1]({});assert.equal(updates,1);assert.equal(removed,2);
});
test('unmount suppresses GPS events and releases all tracking subscriptions',async()=>{
 let removed=0;const tracker=createLocationTracker({async watchPositionAsync(){return {remove(){removed++}}}});await tracker.start('heading',{},()=>{});await tracker.start('navigation',{},()=>{});tracker.dispose();assert.equal(removed,2);assert.equal(await tracker.start('navigation',{},()=>{}),null);
});
test('GPS setup failure is surfaced, and a retry can succeed',async()=>{
 let fail=true;const tracker=createLocationTracker({async watchPositionAsync(){if(fail)throw Error('permission denied');return {remove(){}}}});await assert.rejects(()=>tracker.start('nav',{},()=>{}),/permission denied/);fail=false;assert.ok(await tracker.start('nav',{},()=>{}));tracker.dispose();
});
const r={driverId:'driver',guardId:'guard',status:'pending'};
test('new booking targets both roles; cash request targets only its driver',()=>{
 assert.deepEqual(reservationMessages(null,r).map(x=>x.uid),['driver','guard']);assert.deepEqual(reservationMessages(r,{...r,status:'awaiting_driver_confirmation'}).map(x=>x.uid),['driver']);
});
test('payment, arrival, dispute and cancellation target the correct people',()=>{
 for(const [status,uids] of [['paid',['guard']],['confirmed',['driver']],['disputed',['guard']],['cancelled',['driver','guard']]])assert.deepEqual(reservationMessages(r,{...r,status}).map(x=>x.uid),uids);
});
test('arrival targets the guard once; unrelated writes and deletion do not notify',()=>{
 assert.deepEqual(reservationMessages(r,{...r,driverArrivedAt:123}).map(m=>m.uid),['guard']);
 assert.deepEqual(reservationMessages({...r,driverArrivedAt:123},{...r,driverArrivedAt:123}),[]);
 assert.deepEqual(reservationMessages(r,{...r,unrelated:true}),[]);assert.deepEqual(reservationMessages(r,null),[]);
});
