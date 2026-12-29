// BAŞLANGIÇ: uygulama önce burayı çalıştırır.
// İnternetten indirilmiş daha yeni bir sürüm varsa (kullanıcı klasöründe "guncelleme"), onu çalıştırır;
// yoksa kurulumla gelen sürümü. Böylece güncelleme için kurulum dosyası gerekmez.
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const newer = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let root = __dirname;
try {
  const dir = path.join(app.getPath('userData'), 'guncelleme');
  const cur = JSON.parse(fs.readFileSync(path.join(dir, 'current.json'), 'utf8'));
  const p = path.join(dir, cur.version);
  if (newer(cur.version, require('./package.json').version) && fs.existsSync(path.join(p, 'main.js'))) root = p;
} catch (e) {}
require(path.join(root, 'main.js'));
