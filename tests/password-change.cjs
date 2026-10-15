const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), babel = require('@babel/core');
const code = babel.transformSync(fs.readFileSync('src/services/auth.js','utf8'), {
  babelrc:false,configFile:false,plugins:['@babel/plugin-transform-modules-commonjs'],
}).code;
function fixture(verify) {
  const calls = [], auth = {currentUser:{uid:'test-driver',email:'test@example.invalid',providerData:[{providerId:'password'}]}};
  const exports = {};
  new Function('exports','require',code)(exports,name => {
    if (name === '../config/firebase') return {auth};
    if (name === 'firebase/auth') return {
      EmailAuthProvider:{credential:(email,password)=>({email,password})},
      reauthenticateWithCredential:async(user,credential)=>{calls.push('verify');await verify?.(auth,user,credential);},
      updatePassword:async()=>{calls.push('update');},
    };
    return {};
  });
  return {change:exports.changeUserPassword,calls,auth};
}
test('password update happens only after current-password verification',async()=>{
  const f=fixture(async(_,user,credential)=>{assert.equal(credential.email,user.email);assert.equal(credential.password,'old-test-password');});
  await f.change('old-test-password','new-test-password');assert.deepEqual(f.calls,['verify','update']);
});
test('incorrect current password prevents any password update',async()=>{
  const f=fixture(async()=>{throw Object.assign(Error('incorrect'),{code:'auth/invalid-credential'});});
  await assert.rejects(()=>f.change('wrong','new-test-password'),{code:'auth/invalid-credential'});
  assert.deepEqual(f.calls,['verify']);
});
test('account switch during verification prevents the update',async()=>{
  const f=fixture(async auth=>{auth.currentUser={uid:'different'};});
  await assert.rejects(()=>f.change('old','new-test-password'),/Account changed/);
  assert.deepEqual(f.calls,['verify']);
});
test('signed-out and non-password accounts cannot use this flow',async()=>{
  const f=fixture();f.auth.currentUser=null;
  await assert.rejects(()=>f.change('old','new'),/Password sign-in/);
  f.auth.currentUser={email:'test@example.invalid',providerData:[{providerId:'phone'}]};
  await assert.rejects(()=>f.change('old','new'),/Password sign-in/);
  assert.deepEqual(f.calls,[]);
});
