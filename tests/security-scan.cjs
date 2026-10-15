// Read-only credential scan. Reports categories and paths, never secret values.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const root = path.resolve(__dirname, '..');
const patterns = [
  ['Anthropic private key', /sk-ant-[A-Za-z0-9_-]{30,}/],
  ['Stripe private key', /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{20,}/],
  ['Webhook secret', /whsec_[A-Za-z0-9]{20,}/],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ['Service account private key', /"private_key"\s*:\s*"[^"\r\n]{30,}/],
  ['AWS access key', /(?:AKIA|ASIA)[A-Z0-9]{16}/],
  ['GitHub token', /(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['Literal bearer token', /Bearer [A-Za-z0-9_.-]{30,}/],
  ['Private environment credential', /^(?:ANTHROPIC_API_KEY|TWILIO_AUTH_TOKEN|CMI_STORE_KEY|CLOUDINARY_API_SECRET|STRIPE_SECRET_KEY|FIREBASE_PRIVATE_KEY|RAILWAY_TOKEN|DATABASE_PASSWORD|WEBHOOK_SECRET)[ \t]*=[ \t]*["']?[^\s"']{16,}/m],
  ['Database credential URL', /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@]+:[^\s@]{5,}@/],
  ['Credential assignment (review)', /(?:password|secret|auth_token|api_key|private_key|database_url|redis_url)\s*[=:]\s*["'](?!process\.|EXPO_PUBLIC_)[A-Za-z0-9+\/_:@.-]{24,}["']/i],
];
function matches(text) { return patterns.filter(([, re]) => re.test(text)).map(([name]) => name); }
const local = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules','.git','.expo','dist','.idea'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (fs.statSync(full).size < 2000000 && /\.(?:js|cjs|json|md|txt|log|ya?ml|env|example|pem|key)$|(?:^|[\\/])\.env(?:\.|$)/i.test(full)) {
      const categories = matches(fs.readFileSync(full, 'utf8'));
      if (categories.length) local.push({ path: path.relative(root, full), categories });
    }
  }
}
walk(root);
const bundleIndex = process.argv.indexOf('--bundle');
const bundleFindings = [];
if (bundleIndex >= 0) {
  function scanBundle(dir) {
    for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
      const full=path.join(dir,entry.name);
      if (entry.isDirectory()) scanBundle(full);
      else if (/\.(js|hbc|json|map)$/.test(full)) {
        const categories=matches(fs.readFileSync(full,'latin1'));
        if(categories.length) bundleFindings.push({path:full,categories});
      }
    }
  }
  scanBundle(path.resolve(process.argv[bundleIndex+1]));
}
const history = [];
if (process.argv.includes('--history')) for (const repo of [root, path.join(root, 'parking-api')]) {
  const git = args => cp.execFileSync('git', ['-C', repo, ...args], { maxBuffer: 100 * 1024 * 1024, encoding: 'utf8', stdio: ['pipe','pipe','pipe'] });
  const objects = git(['rev-list','--objects','--all']).trim().split('\n');
  const metadata = cp.execFileSync('git', ['-C',repo,'cat-file','--batch-check=%(objectname) %(objecttype) %(objectsize) %(rest)'], {
    input: objects.join('\n') + '\n', encoding:'utf8',maxBuffer:100*1024*1024 });
  for (const row of metadata.trim().split('\n')) {
    const m = /^(\w+) blob (\d+) (.+)$/.exec(row);
    if (!m || Number(m[2]) > 2000000 || /(?:^|\/)(?:node_modules)\//.test(m[3])) continue;
    const categories = matches(git(['cat-file','blob',m[1]]));
    if (categories.length) history.push({ repository: path.relative(root,repo) || '.', path:m[3], blob:m[1].slice(0,12), categories });
  }
}
console.log(JSON.stringify({ local, history, ...(bundleIndex>=0 ? {bundleFindings} : {}) }, null, 2));
// Findings require review; public Firebase keys and local ignored credentials are not automatically leaks.
