// ANA SÜREÇ: pencere ve mağaza verisi
// Pencere kapatılınca uygulama tamamen kapanır (bildirim yok, arkada çalışmaz).
const { app, BrowserWindow, ipcMain, shell, session, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const shop = require('./src/shop');
const { load, save, saveNow } = require('./src/store');
const { log } = require('./src/util');

let win = null;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => showWin());
app.setAppUserModelId('FNMagaza');

function showWin() {
  if (!win) createWin();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
function createWin() {
  win = new BrowserWindow({
    width: 1340, height: 900, minWidth: 900, minHeight: 600, show: false, backgroundColor: '#0f0c1d',
    title: 'Fortnite Mağaza', icon: path.join(__dirname, 'assets', 'icon.ico'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: false, webviewTag: true }
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());
  const ext = (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } };
  win.webContents.on('will-navigate', ext);
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}
// YouTube gömülü videoları file:// sayfasında "yapılandırma hatası" verir (Referer istemiyor);
// video isteklerine bir Referer ekleyerek bunu çözeriz
function fixYoutube() {
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['*://*.youtube-nocookie.com/*', '*://*.youtube.com/*'] },
    (d, cb) => { if (!d.requestHeaders.Referer) d.requestHeaders.Referer = 'https://www.youtube-nocookie.com/'; cb({ requestHeaders: d.requestHeaders }); }
  );
}

// ---- Mağaza verisi ----
// Mağaza her gün 03:00'te (TR) yenilenir. Önbellek: 30 dk ya da içindekilerin süresi dolana kadar.
let running = null, lastError = null;
async function getData(force) {
  const db = load();
  // Uygulama güncellendiyse eski kayıt yeni alanları (ör. stiller) içermez: yeniden alınır
  const fresh = db.shop && db.shop.ver === require('./package.json').version && Date.now() - db.shop.at < 30 * 60e3 && !db.shop.entries.some(e => new Date(e.outDate) < Date.now());
  if (!force && fresh) return annotate();
  if (!running) running = (async () => {
    let s;
    try { s = await shop.fetchShop(); }
    catch (e) {
      // Kaynak site çalışmıyorsa son kaydedilen mağazayı göster (boş ekran yerine)
      log('mağaza alınamadı, kayıttaki gösteriliyor', e.message);
      if (db.shop) { lastError = e.message; return; }
      throw e;
    }
    lastError = null; s.ver = require('./package.json').version;
    const changed = !db.shop || db.shop.hash !== s.hash;
    db.shop = s; save();
    log('mağaza alındı', s.entries.length, changed ? '(yeni)' : '');
    const ids = [...new Set(s.entries.flatMap(e => e.items.filter(i => i.kind === 'br').map(i => i.id)))];
    await shop.fetchHistory(ids).catch(e => log('geçmiş hatası', e.message));
    if (win) win.webContents.send('updated');
  })().finally(() => { running = null; });
  await running;
  return annotate();
}

// Dünkü mağazada olmayıp bugün gelen mi? (mağaza günü 03:00'te değişir; tarih Epic'in UTC günü)
function notYesterday(e, h, day) {
  if (!day) return false;
  const yest = new Date(Date.parse(day) - 86400e3).toISOString().slice(0, 10);
  if ((e.inDate || '').slice(0, 10) < day) return false;          // teklif daha önceki bir gün başlamış
  return !(h && h.dates && h.dates.includes(yest));                // dün de mağazadaydıysa sayma
}
// Her girişe "en son ne zaman geldi" bilgisini ekler (paketlerde ilk kozmetiğe göre)
function annotate() {
  const db = load(); const s = db.shop;
  if (!s) return null;
  const entries = s.entries.map(e => {
    const main = e.items.find(i => i.kind === 'br');
    const h = main && db.history[main.id];
    const ls = h ? shop.lastSeen(h.dates, e.inDate) : { prev: null, times: 0, unknown: true };
    if (!main) ls.unknown = true;
    return Object.assign({}, e, { prev: ls.prev, times: ls.times, unknownHistory: !!ls.unknown, notYesterday: notYesterday(e, h, (s.date || '').slice(0, 10)) });
  });
  return { hash: s.hash, at: s.at, entries, stale: lastError };
}

// ---- Arayüz istekleri ----
const wrap = fn => async (e, ...a) => {
  try { return { ok: true, data: await fn(...a) }; }
  catch (err) { log('hata', err.message); return { ok: false, error: err.message }; }
};
const lists = () => { const db = load(); return { cart: db.cart, watch: db.watch, balance: db.balance, exact: db.exact || { rate: null, margin: null }, rewardPct: db.rewardPct ?? 20, buyFrom: db.buyFrom || 'epic' }; };

ipcMain.handle('shop', wrap(force => getData(force)));
ipcMain.handle('packs', wrap(async force => {
  const db = load();
  if (!force && db.packs && Date.now() - db.packs.at < 6 * 3600e3) return db.packs;
  try { return await shop.fetchPacks(); }
  catch (e) { if (db.packs) return db.packs; throw e; }   // internet yoksa son bilinen fiyatlar
}));
ipcMain.handle('psPacks', wrap(async force => {   // PS5 fiyatları; Sony'ye ulaşılamazsa son bilinenler döner
  const db = load();
  if (!force && db.psPacks && Date.now() - db.psPacks.at < 6 * 3600e3) return db.psPacks;
  return shop.fetchPsPacks();
}));
ipcMain.handle('lists', wrap(lists));
ipcMain.handle('cartAdd', wrap(item => { const db = load(); if (!db.cart.some(c => c.offerId === item.offerId)) db.cart.push(item); save(); return lists(); }));
ipcMain.handle('cartRemove', wrap(id => { const db = load(); db.cart = db.cart.filter(c => c.offerId !== id); save(); return lists(); }));
ipcMain.handle('cartClear', wrap(() => { const db = load(); db.cart = []; save(); return lists(); }));
ipcMain.handle('balance', wrap(v => { const db = load(); db.balance = Math.max(0, Math.round(Number(v) || 0)); save(); return lists(); }));
ipcMain.handle('exact', wrap(v => { const db = load(); const n = x => (x === '' || x == null || isNaN(Number(x)) || Number(x) <= 0) ? null : Number(x); db.exact = { rate: n(v.rate), margin: n(v.margin) }; save(); return lists(); }));
ipcMain.handle('reward', wrap(v => { const db = load(); const n = Number(v); db.rewardPct = isNaN(n) ? 20 : Math.min(100, Math.max(0, n)); save(); return lists(); }));
ipcMain.handle('buyFrom', wrap(v => { const db = load(); db.buyFrom = v === 'ps' ? 'ps' : 'epic'; save(); return lists(); }));   // VP nereden alınıyor
ipcMain.handle('watchAdd', wrap(item => { const db = load(); if (!db.watch.some(w => w.id === item.id)) db.watch.push(item); save(); return lists(); }));
ipcMain.handle('watchRemove', wrap(id => { const db = load(); db.watch = db.watch.filter(w => w.id !== id); save(); return lists(); }));
ipcMain.handle('search', wrap(q => shop.searchCosmetics(q)));
ipcMain.handle('history', wrap(async id => { await shop.fetchHistory([id]); return load().history[id]; }));
ipcMain.handle('cosmetics', wrap(async force => {
  const n = await shop.newCosmetics().catch(() => null);          // son güncellemenin sürümü
  const c = await shop.allCosmetics(force, n && n.build);
  return { at: c.at, items: c.items, newIds: n ? n.items.map(i => i.id) : [], build: n && n.build };
}));
ipcMain.handle('leaks', wrap(async () => {
  const n = await shop.newCosmetics();
  const hist = await shop.fetchHistory(n.items.map(i => i.id)).catch(() => ({}));
  for (const i of n.items) { const h = hist[i.id]; i.seen = h ? h.dates.length > 0 : null; i.last = h && h.dates.length ? h.dates[h.dates.length - 1] : null; }
  return n;
}));

// ---- Sezon sekmesi: Epic'in kendi sayfalarından sezon bitişi, Savaş Bileti ve Tayfa bilgileri + oyun içi haberler ----
const TR_MONTHS = { ocak: 0, şubat: 1, mart: 2, nisan: 3, mayıs: 4, haziran: 5, temmuz: 6, ağustos: 7, eylül: 8, ekim: 9, kasım: 10, aralık: 11 };
const pageText = html => String(html).replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
function parseSeason(bpHtml, crewHtml, news) {
  const bt = pageText(bpHtml), ct = pageText(crewHtml), out = { news: [] };
  const t = (String(bpHtml).match(/<title>([^<]*)/) || [])[1] || '';
  out.passName = t.replace(/^Fortnite Battle Royale\s*-\s*/i, '').trim();               // örn. "Sonsuz Savaş Bileti"
  const m = bt.match(/(\d{1,2}) (Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık) (\d{4})'?(?:de|da|te|ta)? sona eriyor/i);
  if (m) { out.endText = `${m[1]} ${m[2]} ${m[3]}`; out.end = Date.UTC(+m[3], TR_MONTHS[m[2].toLocaleLowerCase('tr')], +m[1], 7, 0); } // ABD doğu saatiyle gece ≈ TSİ sabah
  const p = bt.match(/(\d[\d.]*) V-Papel karşılığında/); if (p) out.bpVP = Number(p[1].replace(/\./g, ''));
  const back = bt.match(/toplamda (\d[\d.]*) V-Papel kazan/i); if (back) out.bpBack = Number(back[1].replace(/\./g, ''));
  const cp = ct.match(/aylık sadece ₺\s?([\d.]+,\d{2}|[\d.]+)/i); if (cp) out.crewTL = Number(cp[1].replace(/\./g, '').replace(',', '.'));
  const inc = ct.match(/karşılığında (.{5,120}?)(?:'a|'e|'ya|'ye) tamamen erişebiliyor/); if (inc) out.crewIncludes = inc[1].trim();
  out.crewTiers = [...ct.matchAll(/(Temel|Bronz|Gümüş|Altın) \| ([\d+\-]+ Ay): ([\d.]+) V-Papel/g)].map(x => ({ tier: x[1], months: x[2], vp: Number(x[3].replace(/\./g, '')) }));
  const ki = ct.search(/\s(Kıyafet|KIYAFET) \((Fortnite|FORTNİTE)/);   // "N.E.K.O. Kıyafet (Fortnite Tarzı)": adın kelimeleri büyük harfle başlar
  if (ki > 0) { const words = ct.slice(Math.max(0, ki - 60), ki).trim().split(' '), name = [];
    while (words.length && name.length < 4 && /^[A-ZÇĞİÖŞÜ0-9]/.test(words[words.length - 1])) name.unshift(words.pop());
    if (name.length) out.crewSkin = name.join(' '); }
  for (const n of ((news && news.data && news.data.motds) || [])) {
    if (!n.title || n.title === '-' || n.hidden) continue;
    out.news.push({ title: n.title, body: n.body || '', img: n.tileImage || n.image || '' });
  }
  out.newsImg = news && news.data && news.data.image || '';
  return out;
}

const slideNames = html => [...String(html).matchAll(/data-fnui-part="carousel-slide"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g)]
  .map(m => m[1].replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').trim()).filter(n => n.length <= 32 && !/[,!?]/.test(n) && !/V-Papel|Kıyafetler|Takviye|Ayında/i.test(n));
async function findCosmetics(names, getJson) {
  const base = 'https://fortnite-api.com/v2/cosmetics/br/search?name=';
  const one = async (n, tr) => { try { const j = await getJson(base + encodeURIComponent(n) + (tr ? '&language=tr&searchLanguage=tr' : '&language=tr')); return j && j.data; } catch (e) { return null; } };
  const found = [], misses = [];
  for (const n of [...new Set(names)]) { const c = (await one(n, true)) || (await one(n, false)); if (c) found.push(c); else misses.push(n); }
  const season = Math.max(0, ...found.map(c => (c.introduction && c.introduction.backendValue) || 0));
  for (const n of misses) {                        // "She Wolf Shakira" → "Shakira"; eski sezondan çıkarsa (ör. eski Thor) bu bir tarzdır, atla
    const w = n.split(' ');
    for (let k = 1; k < w.length; k++) { const c = (await one(w.slice(k).join(' '), true)) || (await one(w.slice(k).join(' '), false));
      if (c && (!season || ((c.introduction && c.introduction.backendValue) || 0) >= season)) { found.push(c); break; } }
  }
  const seen = new Set(); return found.filter(c => !seen.has(c.id) && seen.add(c.id));
}
let seasonCache = null;
ipcMain.handle('season', wrap(async force => {
  if (!force && seasonCache && Date.now() - seasonCache.at < 3 * 3600e3) return seasonCache;
  const f = (u, json) => require('electron').net.fetch(u, { headers: { 'User-Agent': CHROME_UA, 'Accept-Language': 'tr-TR,tr;q=0.9' } }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + u); return json ? r.json() : r.text(); });
  const [bp, crew, news] = await Promise.all([
    f('https://www.fortnite.com/battle-pass?lang=tr').catch(e => { log('sezon', e.message); return ''; }),
    f('https://www.fortnite.com/fortnite-crew-subscription?lang=tr').catch(e => { log('tayfa', e.message); return ''; }),
    f('https://fortnite-api.com/v2/news/br?language=tr', true).catch(e => { log('haberler', e.message); return null; })
  ]);
  const getJson = u => require('electron').net.fetch(u).then(r => r.ok ? r.json() : null);
  const [bpItems, crewItems] = await Promise.all([findCosmetics(slideNames(bp), getJson), findCosmetics(slideNames(crew), getJson)]);
  seasonCache = Object.assign(parseSeason(bp, crew, news), { at: Date.now(), bpItems: bpItems.map(shop.shapeCos), crewItems: crewItems.map(shop.shapeCos) });
  return seasonCache;
}));
// Uygulama içindeki fortnite.gg sayfası (Bedava sekmesi): başka sitelere giden linkler tarayıcıda açılsın
app.on('web-contents-created', (e, wc) => {
  if (wc.getType() !== 'webview') return;
  wc.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  wc.on('will-navigate', (ev, url) => { if (!/^https:\/\/([a-z0-9-]+\.)?fortnite\.(gg|com)\//.test(url)) { ev.preventDefault(); shell.openExternal(url); } });
});
// ---- "Claude ile kontrol et" butonu ----
// Uygulamanın durumunu toplar (sürüm, veri kaynakları, son hatalar), Claude'da hazır mesajla yeni sohbet açar.
// Kullanıcı sadece gönder'e basar; Claude kaynak koduna bilgisayardaki uygulama klasöründen ulaşır.
async function probe(url, opts) {
  try { const r = await require('electron').net.fetch(url, Object.assign({ headers: { 'User-Agent': 'Mozilla/5.0' } }, opts || {})); return r.ok ? 'çalışıyor' : 'HTTP ' + r.status; }
  catch (e) { return 'bağlanamadı (' + e.message.slice(0, 60) + ')'; }
}
ipcMain.handle('diagnose', wrap(async () => {
  const db = load();
  const [shopS, cosS, ggS, epicS] = await Promise.all([
    probe('https://fortnite-api.com/v2/shop?language=tr'), probe('https://fortnite-api.com/v2/cosmetics/new'),
    probe('https://fortnite.gg/free-cosmetics'), probe('https://store.epicgames.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{__typename}"}' })
  ]);
  let logTail = '';
  try { logTail = fs.readFileSync(path.join(app.getPath('userData'), 'log.txt'), 'utf8').trim().split('\n').filter(l => /hata|alınamadı|error|fail/i.test(l)).slice(-12).join('\n'); } catch (e) {}
  const appDir = __dirname;
  const report = [
    `Sürüm: ${require('./package.json').version} (Windows), ${new Date().toLocaleString('tr-TR')}`,
    `Kaynaklar: mağaza ${shopS}; kozmetik ${cosS}; Epic VP fiyatları ${epicS}; fortnite.gg ${ggS}`,
    `Son mağaza kaydı: ${db.shop ? new Date(db.shop.at).toLocaleString('tr-TR') + ', ' + db.shop.entries.length + ' ürün' : 'yok'}; VP fiyatları: ${db.packs ? new Date(db.packs.at).toLocaleString('tr-TR') : 'yok'}; PS5 fiyatları: ${db.psPacks ? new Date(db.psPacks.at).toLocaleString('tr-TR') : 'hiç alınamadı'}`,
    `Son hatalar:\n${logTail || '(yok)'}`
  ].join('\n');
  const prompt = `Fortnite Mağaza uygulamamda "Claude ile kontrol et" butonuna bastım. Uygulamayı tara, hata varsa bul ve düzelt, sonra ne yaptığını kısaca söyle.\n` +
    `Uygulama Windows'ta kurulu, çalışan kodu: ${appDir}. Kodun asıl hali ve güncelleme yayınlama notları GitHub'da: github.com/AhmetSaidDemir/fortnite-magaza (düzeltmeyi oraya yeni sürüm olarak yayınla ki herkese gitsin). Kayıt dosyası: ${path.join(app.getPath('userData'), 'log.txt')}\n\nDurum raporu:\n${report}`;
  clipboard.writeText(prompt);   // yeni sohbet açılmazsa yapıştırılabilsin
  // Önce Claude bilgisayar uygulaması (uygulama klasörüyle birlikte, Claude onay sorar), olmazsa tarayıcı
  const q = encodeURIComponent(prompt.slice(0, 12000));
  const links = [`claude://cowork/new?q=${q}&folder=${encodeURIComponent(appDir)}`, `claude://claude.ai/new?q=${q}`, `https://claude.ai/new?q=${encodeURIComponent(prompt.slice(0, 3500))}`];
  for (const l of links) { try { await shell.openExternal(l); break; } catch (e) { log('claude bağlantısı açılamadı', l.slice(0, 30)); } }
  return { report };
}));
// ---- Otomatik güncelleme ----
// Yeni sürümler GitHub'daki depoda durur. Uygulama açılışta update/version.json'a bakar; daha yeni sürüm varsa
// arayüzde "Güncelle" şeridi çıkar. Basınca uygulama dosyaları tek paket olarak iner, doğrulanır,
// kullanıcı klasörüne yazılır ve uygulama yeniden başlar (bootstrap.js yeni sürümü çalıştırır).
const UPDATE_URL = 'https://raw.githubusercontent.com/AhmetSaidDemir/fortnite-magaza/main/update/version.json';
// GitHub'ın normal dosya adresi ~5 dk önbellekte tutuyor; API adresi anında güncel. Önce API, olmazsa normal adres.
const GH_API = 'https://api.github.com/repos/AhmetSaidDemir/fortnite-magaza/contents/';
async function ghText(rawUrl) {
  const rel = rawUrl.split('/main/')[1];
  if (rel) {
    try { const r = await require('electron').net.fetch(GH_API + rel + '?ref=main', { headers: { Accept: 'application/vnd.github.raw+json' }, cache: 'no-store' }); if (r.ok) return r.text(); } catch (e) {}
  }
  const r = await require('electron').net.fetch(rawUrl + '?t=' + Date.now());
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
const newerV = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
const myVersion = () => require('./package.json').version;
async function updateInfo() {
  const j = JSON.parse(await ghText(UPDATE_URL));
  return j.pc && newerV(j.pc.version, myVersion()) ? j.pc : null;
}
ipcMain.handle('updateCheck', wrap(async () => { const u = await updateInfo(); return u ? { version: u.version, notes: u.notes || [] } : null; }));
ipcMain.handle('updateInstall', wrap(async () => {
  const u = await updateInfo(); if (!u) return false;
  const text = await ghText(u.bundle).catch(e => { throw new Error('İndirilemedi (' + e.message + ')'); });
  const hash = require('crypto').createHash('sha256').update(text).digest('hex');
  if (u.sha256 && hash !== u.sha256) throw new Error('İndirilen dosya bozuk, tekrar dene');
  const b = JSON.parse(text);
  const dir = path.join(app.getPath('userData'), 'guncelleme'), dest = path.join(dir, b.version);
  fs.rmSync(dest, { recursive: true, force: true });
  for (const [rel, b64] of Object.entries(b.files)) {
    const f = path.join(dest, rel); if (!f.startsWith(dest)) continue;     // paket dışına yazma
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(b64, 'base64'));
  }
  fs.writeFileSync(path.join(dir, 'current.json'), JSON.stringify({ version: b.version, at: Date.now() }));
  log('güncellendi', b.version);
  saveNow(); setTimeout(() => { app.relaunch(); app.exit(0); }, 600);
  return true;
}));
ipcMain.handle('version', wrap(() => myVersion()));

// ---- fortnite.gg "360° gör" eşleştirmesi ----
// fortnite.gg kendi ürün numaralarını kullanıyor. Mağaza sayfasını görünmez gerçek bir tarayıcı penceresinde açıp
// İngilizce isim → numara listesini çıkarıyoruz (çıplak istekle site eksik sayfa verebiliyor). Bizim ürünün İngilizce adıyla eşleşir.
const CHROME_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
let ggCache = null, ggLoading = null;
const ggNorm = n => String(n || '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
async function ggNamesFromWindow() {
  const { BrowserWindow } = require('electron');
  const w = new BrowserWindow({ show: false, webPreferences: { partition: 'persist:fngg', sandbox: true, images: false } });
  try {
    await Promise.race([w.loadURL('https://fortnite.gg/shop', { userAgent: CHROME_UA }), new Promise((_, r) => setTimeout(() => r(new Error('fortnite.gg zaman aşımı')), 30000))]);
    return await w.webContents.executeJavaScript(`[...document.querySelectorAll('a.fn-item-wrap[data-id]')].map(a => [a.dataset.id, (a.querySelector('.fn-item-name') || {}).textContent || ''])`);
  } finally { w.destroy(); }
}
async function ggNamesFromFetch() {
  const html = await (await require('electron').net.fetch('https://fortnite.gg/shop', { headers: { 'User-Agent': CHROME_UA, 'Accept': 'text/html', 'Accept-Language': 'en-US,en;q=0.9' } })).text();
  const out = [], re = /data-id=["'](\d+)["'][^>]*class=["'][^"']*fn-item-wrap[\s\S]*?class=["']fn-item-name["']>([^<]+)</g; let m;
  while ((m = re.exec(html))) out.push([m[1], m[2]]);
  return out;
}
async function ggMap(force) {
  if (!force && ggCache && Date.now() - ggCache.at < 3 * 3600e3) return ggCache;
  if (ggLoading) return ggLoading;
  ggLoading = (async () => {
    let pairs = [];
    try { pairs = await ggNamesFromWindow(); } catch (e) { log('fortnite.gg penceresi', e.message); }
    if (pairs.length < 50) { try { const p2 = await ggNamesFromFetch(); if (p2.length > pairs.length) pairs = p2; } catch (e) { log('fortnite.gg isteği', e.message); } }
    const en = await (await require('electron').net.fetch('https://fortnite-api.com/v2/shop?language=en')).json();
    const byName = {}; for (const [id, n] of pairs) byName[ggNorm(n)] = id;
    const enName = {}, enType = {};
    for (const e of (en.data && en.data.entries) || []) {
      if (e.bundle) enName[e.offerId] = e.bundle.name;
      for (const x of e.brItems || []) { enName[x.id] = x.name; enType[x.id] = x.type && x.type.value; }
      for (const x of e.tracks || []) enName[x.id] = x.title;
      for (const x of [...(e.instruments || []), ...(e.cars || []), ...(e.legoKits || [])]) enName[x.id] = x.name;
    }
    log('fortnite.gg eşleştirme', pairs.length, 'ürün');
    ggCache = { at: Date.now(), byName, enName, enType };
    return ggCache;
  })().finally(() => { ggLoading = null; });
  return ggLoading;
}

// fortnite.gg'nin genel eşya listesi (sitenin kendi arama sayfası bunu kullanıyor): sadece doğru sayfayı bulmak için isim → numara
let ggAll = null, ggAllLoading = null;
async function ggAllMap(getText) {
  if (ggAll && Date.now() - ggAll.at < 12 * 3600e3) return ggAll;
  if (ggAllLoading) return ggAllLoading;
  ggAllLoading = (async () => {
    const j = JSON.parse(await getText('https://fortnite.gg/data/items/all.en.json'));
    let id = 0; const ids = j[1].map(d => (id += d)), names = j[15], types = j[2], byName = {}, typeOf = {};
    ids.forEach((x, i) => { const k = ggNorm(names[i]); (byName[k] = byName[k] || []).push(x); typeOf[x] = types[i]; });
    ggAll = { at: Date.now(), byName, typeOf };
    return ggAll;
  })().finally(() => { ggAllLoading = null; });
  return ggAllLoading;
}
// fortnite.gg tür numarası ↔ Epic türü: mağazada eşleşen ürünlerden öğrenilir (outfit=1 baştan bilinir)
const ggTypeLearn = { 1: 'outfit' };
async function ggFindAny(ids, getText, getJson) {
  let g = await ggMap();
  const look = () => { for (const id of ids) { const n = g.enName[id]; if (n && g.byName[ggNorm(n)]) return g.byName[ggNorm(n)]; } return null; };
  let hit = look();
  if (!hit && Date.now() - g.at > 10 * 60e3) { g = await ggMap(true); hit = look(); }
  let all = null; try { all = await ggAllMap(getText); } catch (e) {}
  if (all) for (const id of ids) { const ggid = (g.enName[id] && g.byName[ggNorm(g.enName[id])]); if (ggid && g.enType && g.enType[id]) ggTypeLearn[all.typeOf[ggid]] = g.enType[id]; }
  if (hit) return { id: hit };
  // mağazada değil: Epic'ten İngilizce adını ve türünü al, genel listede ara
  let en = null;
  try { const j = await getJson('https://fortnite-api.com/v2/cosmetics/br/search/ids?' + ids.map(i => 'id=' + encodeURIComponent(i)).join('&') + '&language=en'); en = (j && j.data || [])[0]; } catch (e) {}
  const name = (en && en.name) || ids.map(id => g.enName[id]).find(Boolean) || '';
  if (all && name) {
    const cands = all.byName[ggNorm(name)] || [];
    if (cands.length === 1) return { id: cands[0] };
    if (cands.length > 1 && en) { const want = en.type && en.type.value;
      const m = cands.filter(c => ggTypeLearn[all.typeOf[c]] === want); if (m.length === 1) return { id: m[0] };
      if (want === 'outfit') { const o = cands.filter(c => all.typeOf[c] === 1); if (o.length) return { id: o[o.length - 1] }; } }
  }
  return { search: name };
}
async function ggFind(ids) {
  const getText = async u => { const r = await require('electron').net.fetch(u, { headers: { 'User-Agent': CHROME_UA, 'Referer': 'https://fortnite.gg/cosmetics' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  const getJson = u => require('electron').net.fetch(u).then(r => r.ok ? r.json() : null);
  return ggFindAny(ids, getText, getJson);
}
ipcMain.handle('ggFind', wrap(ids => ggFind(ids)));
ipcMain.handle('open', wrap(url => { if (/^https:\/\//.test(url)) shell.openExternal(url); }));

app.whenReady().then(() => {
  fixYoutube(); createWin();
});
app.on('window-all-closed', () => { saveNow(); app.quit(); });
