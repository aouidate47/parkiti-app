const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), babel = require('@babel/core');
function load(file, env, dev, dependencies) {
  const code = babel.transformSync(fs.readFileSync(path.join(__dirname, '../src/config', file), 'utf8'), {
    babelrc:false, configFile:false, plugins:['@babel/plugin-transform-modules-commonjs'],
  }).code;
  const exports = {};
  new Function('exports','require','process','__DEV__',code)(exports, name => dependencies[name], {env}, dev);
  return exports;
}
test('pilot uses local API and cannot be enabled in a release build', () => {
  const env = {EXPO_PUBLIC_PILOT_HOST:'192.168.1.20',EXPO_PUBLIC_API_BASE_URL:'https://example.invalid'};
  assert.equal(load('api.js',env,true,{}).API_BASE_URL,'http://192.168.1.20:3001');
  assert.throws(() => load('api.js',env,false,{}),/development/);
  assert.equal(load('api.js',{EXPO_PUBLIC_API_BASE_URL:'https://example.invalid/'},false,{}).API_BASE_URL,'https://example.invalid');
});
test('pilot Firebase ignores production configuration and connects both emulators', () => {
  const pilotConfig = JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase.pilot.json'), 'utf8'));
  assert.equal(pilotConfig.storage.rules, 'storage.rules');
  const calls = [];
  const dependencies = {
    'firebase/app': {initializeApp:(config,name)=>{calls.push([config.projectId,name]);return {};}},
    'firebase/firestore': {getFirestore:()=>({}),connectFirestoreEmulator:(_,host,port)=>calls.push([host,port])},
    'firebase/storage': {getStorage:()=>({}),connectStorageEmulator:(_,host,port)=>calls.push([host,port])},
    'firebase/auth': {initializeAuth:()=>({}),getReactNativePersistence:()=>({}),connectAuthEmulator:(_,url)=>calls.push([url])},
    '@react-native-async-storage/async-storage': {},
  };
  const env = {EXPO_PUBLIC_PILOT_HOST:'192.168.1.20',EXPO_PUBLIC_FIREBASE_PROJECT_ID:'production-must-not-be-used'};
  load('firebase.js',env,true,dependencies);
  assert.deepEqual(calls,[['demo-parkiti-pilot','parkiti-local-pilot'],['http://192.168.1.20:9099'],['192.168.1.20',8188],['192.168.1.20',9198]]);
  assert.throws(()=>load('firebase.js',env,false,dependencies),/development/);
});
