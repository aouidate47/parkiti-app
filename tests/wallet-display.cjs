const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),babel=require('@babel/core');
const code=babel.transformSync(fs.readFileSync('src/services/walletDisplay.js','utf8'),{babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs']}).code;
const moduleExports={};
new Function('exports','require',code)(moduleExports,()=>({}));
test('wallet display strips full card number, CVV and unrelated fields',()=>{
  assert.deepEqual(moduleExports.safeDisplay({lastFour:'1234',expiry:'12/29',cardNumber:'4111111111111111',cvv:'123',balance:999}),{lastFour:'1234',expiry:'12/29'});
  assert.deepEqual(moduleExports.safeDisplay({lastFour:'4111111111111111',expiry:'99/29'}),{lastFour:'',expiry:''});
});
test('new wallet display starts empty without a fabricated card',()=>{
  assert.deepEqual(moduleExports.safeDisplay(null),{lastFour:'',expiry:''});
});
