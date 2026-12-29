// Bilgisayar sürümü için güncelleme paketi üretir: app/ klasöründeki bütün dosyalar tek JSON'da (base64).
// Kullanım: node tools/build-bundle.js   → update/pc-bundle.json yazar, version.json'daki pc bölümünü günceller.
// Notları önceden update/version.json → pc.notes içine yaz.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), appDir = path.join(root, 'app');
const version = require(path.join(appDir, 'package.json')).version;
const files = {};
(function walk(d) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n); if (fs.statSync(p).isDirectory()) walk(p); else files[path.relative(appDir, p).split(path.sep).join('/')] = fs.readFileSync(p).toString('base64'); } })(appDir);
const text = JSON.stringify({ version, files });
fs.writeFileSync(path.join(root, 'update', 'pc-bundle.json'), text);
const vf = path.join(root, 'update', 'version.json');
const v = fs.existsSync(vf) ? JSON.parse(fs.readFileSync(vf, 'utf8')) : {};
v.pc = Object.assign(v.pc || {}, { version, bundle: 'https://raw.githubusercontent.com/AhmetSaidDemir/fortnite-magaza/main/update/pc-bundle.json', sha256: crypto.createHash('sha256').update(text).digest('hex') });
fs.writeFileSync(vf, JSON.stringify(v, null, 2));
console.log('PC paketi:', version, Object.keys(files).length, 'dosya', (text.length / 1e6).toFixed(2), 'MB');
