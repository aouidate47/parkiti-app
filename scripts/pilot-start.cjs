const { spawn, spawnSync } = require('node:child_process');
const os = require('node:os'), path = require('node:path'), net = require('node:net');
const root = path.resolve(__dirname, '..');
const addresses = Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal);
const host = process.argv[2] || addresses.find(a => /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(a.address))?.address;
if (!host || net.isIP(host) !== 4) throw Error('Supply your computer Wi-Fi IPv4 address: npm run pilot -- 192.168.x.x');
const env = {...process.env, EXPO_NO_DOTENV:'1', EXPO_PUBLIC_PILOT_HOST:host};
const result = spawnSync(process.execPath, [path.join(__dirname, 'pilot-seed.cjs')], {cwd:root,env,stdio:'inherit'});
if (result.status !== 0) process.exit(result.status || 1);
console.log(`Phone connection check: http://${host}:3001/health`);
console.log('Use a trusted private Wi-Fi network. Local emulator accounts are not production accounts.');
const api = spawn(process.execPath, ['parking-api/pilot.cjs'], {cwd:root,env,stdio:'inherit'});
const expo = spawn(process.execPath, ['node_modules/expo/bin/cli','start','--go','--lan','--port','8081'], {
  cwd:root, env:{...env,REACT_NATIVE_PACKAGER_HOSTNAME:host}, stdio:'inherit',
});
function stop() { api.kill(); expo.kill(); }
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
api.on('exit', () => expo.kill());
expo.on('exit', () => api.kill());
