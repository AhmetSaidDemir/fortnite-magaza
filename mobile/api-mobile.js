// TELEFON SÜRÜMÜ: bilgisayardaki ana sürecin (main.js + src/shop.js) yaptığı işleri burada yapar.
// Arayüz (app.js) bilgisayardakiyle aynı; window.api'yi bu dosya sağlar.
// İnternet istekleri Capacitor'ın yerel HTTP'si üzerinden gider (tarayıcı kısıtlamaları olmaz).
window.IS_MOBILE = true;
(function () {
const API = 'https://fortnite-api.com';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const APP_VERSION = '2.7', APP_CODE = 18;   // her yeni APK'da ikisi de artar (APP_CODE = android versionCode)
const UPDATE_URL = 'https://raw.githubusercontent.com/AhmetSaidDemir/fortnite-magaza/main/update/version.json';
// GitHub'ın normal adresi ~5 dk önbellekli; API adresi anında güncel. Önce API, olmazsa normal adres.
async function updJson() {
  try { return await get('https://api.github.com/repos/AhmetSaidDemir/fortnite-magaza/contents/update/version.json?ref=main&t=' + Date.now(), { headers: { Accept: 'application/vnd.github.raw+json' } }); }
  catch (e) { return get(UPDATE_URL + '?t=' + Date.now()); }
}
const errors = [];   // son hatalar ("Claude ile kontrol et" raporu için)
function logErr(...a) { errors.push(new Date().toLocaleString('tr-TR') + ' ' + a.join(' ')); if (errors.length > 20) errors.shift(); }
async function get(url, opts = {}) {
  const r = await fetch(url, { method: opts.method || 'GET', headers: opts.headers || {}, body: opts.body });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { await fn(items[k]); } catch (e) {} } }));
}

// ---- Kayıtlar (telefonda kalır) ----
const KEY = 'fnmagaza';
const defaults = { cart: [], watch: [], balance: 0, rewardPct: 20, buyFrom: 'epic', exact: { rate: null, margin: null }, packs: null, psPacks: null, shop: null, history: {} };
let db = null;
function load() {
  if (db) return db;
  try { db = Object.assign(JSON.parse(JSON.stringify(defaults)), JSON.parse(localStorage.getItem(KEY) || '{}')); }
  catch (e) { db = JSON.parse(JSON.stringify(defaults)); }
  return db;
}
let st = null;
function save() { clearTimeout(st); st = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }, 800); }

function shapeEntry(e) {
  const br = e.brItems || [], tracks = e.tracks || [], ins = e.instruments || [], cars = e.cars || [], lego = e.legoKits || [];
  const items = [
    ...br.map(x => ({ id: x.id, kind: 'br', name: x.name, desc: x.description, type: x.type && x.type.displayValue, typeKey: x.type && x.type.value,
      rarity: x.rarity && x.rarity.displayValue, rarityKey: x.rarity && x.rarity.value, set: x.set && x.set.text, setName: x.set && x.set.value, setKey: x.set && x.set.backendValue, intro: x.introduction && x.introduction.text,
      img: x.images && (x.images.featured || x.images.icon || x.images.smallIcon), icon: x.images && (x.images.icon || x.images.smallIcon),
      video: x.showcaseVideo || '', series: x.series && x.series.value, added: x.added,
      variants: (x.variants || []).map(v => ({ type: v.type || v.channel, options: (v.options || []).filter(o => o.image).map(o => ({ name: o.name, img: o.image })) })).filter(v => v.options.length > 1) })),
    ...tracks.map(x => ({ id: x.id, kind: 'track', name: x.title, desc: `${x.artist}${x.releaseYear ? ' · ' + x.releaseYear : ''}`, type: 'Jam Track', typeKey: 'track',
      img: x.albumArt, icon: x.albumArt, artist: x.artist, duration: x.duration, added: x.added })),
    ...ins.map(x => ({ id: x.id, kind: 'other', name: x.name, desc: x.description, type: x.type && x.type.displayValue, typeKey: 'instrument',
      rarity: x.rarity && x.rarity.displayValue, img: x.images && (x.images.large || x.images.small), icon: x.images && (x.images.small || x.images.large), added: x.added })),
    ...cars.map(x => ({ id: x.id, kind: 'other', name: x.name, desc: x.description, type: x.type && x.type.displayValue, typeKey: 'car',
      rarity: x.rarity && x.rarity.displayValue, img: x.images && (x.images.large || x.images.small), icon: x.images && (x.images.small || x.images.large), added: x.added })),
    ...lego.map(x => ({ id: x.id, kind: 'other', name: x.name, type: x.type && x.type.displayValue, typeKey: 'lego',
      img: x.images && (x.images.large || x.images.small), icon: x.images && (x.images.small || x.images.large), added: x.added }))
  ];
  const first = items[0] || {};
  const render = e.newDisplayAsset && e.newDisplayAsset.renderImages && e.newDisplayAsset.renderImages[0];
  return {
    offerId: e.offerId,
    name: (e.bundle && e.bundle.name) || first.name || e.devName,
    isBundle: !!e.bundle,
    type: e.bundle ? 'Paket' : (first.type || ''), typeKey: e.bundle ? 'bundle' : (first.typeKey || ''),
    img: (render && render.image) || (e.bundle && e.bundle.image) || first.img || '',
    price: e.finalPrice, regular: e.regularPrice,
    banner: e.banner && e.banner.value || '',
    inDate: e.inDate, outDate: e.outDate,
    section: e.layout ? e.layout.name : 'Diğer', sectionIndex: e.layout ? (e.layout.index ?? 999) : 999,
    sort: e.sortPriority || 0,
    colors: e.colors || null,
    giftable: !!e.giftable,
    renders: ((e.newDisplayAsset && e.newDisplayAsset.renderImages) || []).map(r => r.image).filter(Boolean),
    items
  };
}


async function fetchShop() {
  const j = await get(`${API}/v2/shop?language=tr`);
  const d = j.data;
  return { hash: d.hash, date: d.date, at: Date.now(), entries: (d.entries || []).map(shapeEntry).filter(e => e.items.length && e.price > 0) };
}
async function fetchHistory(ids) {
  load();
  const need = ids.filter(id => !db.history[id] || db.history[id].at < Date.now() - 12 * 3600e3);
  const groups = []; for (let i = 0; i < need.length; i += 40) groups.push(need.slice(i, i + 40));
  await pool(groups, 3, async g => {
    const j = await get(`${API}/v2/cosmetics/br/search/ids?${g.map(id => 'id=' + encodeURIComponent(id)).join('&')}&responseFlags=4&language=tr`);
    for (const c of j.data || []) db.history[c.id] = { at: Date.now(), dates: (c.shopHistory || []).map(s => s.slice(0, 10)) };
    for (const id of g) if (!db.history[id]) db.history[id] = { at: Date.now(), dates: [] };
  });
  save();
  return db.history;
}
function lastSeen(dates, inDate) {
  if (!dates || !dates.length) return { prev: null, times: 0 };
  const start = (inDate || '').slice(0, 10);
  const before = dates.filter(d => d < start);
  // Ardışık günler tek "geliş" sayılır
  let times = 0, last = null;
  for (const d of dates) { if (!last || (new Date(d) - new Date(last)) > 86400e3 * 1.5) times++; last = d; }
  return { prev: before.length ? before[before.length - 1] : null, times };
}


async function searchCosmetics(q) {
  const j = await get(`${API}/v2/cosmetics/br/search/all?name=${encodeURIComponent(q)}&matchMethod=contains&language=tr&searchLanguage=tr`).catch(() => ({ data: [] }));
  return (j.data || []).slice(0, 60).map(x => ({ id: x.id, name: x.name, type: x.type && x.type.displayValue, rarity: x.rarity && x.rarity.displayValue, img: x.images && (x.images.icon || x.images.smallIcon || x.images.featured) }));
}
const PACK_Q = `query searchStoreQuery($keywords:String,$country:String!,$locale:String,$count:Int,$namespace:String){Catalog{searchStore(keywords:$keywords,country:$country,locale:$locale,count:$count,namespace:$namespace){elements{title offerType price(country:$country){totalPrice{discountPrice originalPrice currencyCode}}}}}}`;

async function fetchPacks() {
  const j = await get('https://store.epicgames.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://store.epicgames.com', Referer: 'https://store.epicgames.com/' },
    body: JSON.stringify({ query: PACK_Q, variables: { keywords: 'V-Bucks', country: 'TR', locale: 'tr', count: 40, namespace: 'fn' } }) });
  const els = (((j.data || {}).Catalog || {}).searchStore || {}).elements || [];
  const packs = [];
  for (const e of els) {
    const m = (e.title || '').match(/^([\d.,]+)\s*V-(Papel|Bucks)$/i); const tp = e.price && e.price.totalPrice;
    if (!m || !tp || !tp.discountPrice || tp.currencyCode !== 'TRY') continue;
    packs.push({ vp: Number(m[1].replace(/[.,]/g, '')), price: tp.discountPrice / 100, regular: tp.originalPrice / 100 });
  }
  packs.sort((a, b) => a.vp - b.vp);
  if (!packs.length) throw new Error('VP paketleri bulunamadı');
  load(); const old = db.packs;
  const changed = old && JSON.stringify(old.items.map(p => [p.vp, p.price])) !== JSON.stringify(packs.map(p => [p.vp, p.price]));
  db.packs = { at: Date.now(), items: packs, prev: changed ? old.items : (old && old.prev) || null, changedAt: changed ? Date.now() : (old && old.changedAt) || null };
  save(); return db.packs;
}
function shapeCos(x) {
  return { id: x.id, name: x.name, desc: x.description, type: x.type && x.type.displayValue, typeKey: x.type && x.type.value,
    rarity: x.rarity && x.rarity.displayValue, rarityKey: x.rarity && x.rarity.value, series: x.series && x.series.value,
    set: x.set && x.set.text, setName: x.set && x.set.value, setKey: x.set && x.set.backendValue, intro: x.introduction && x.introduction.text,
    icon: x.images && (x.images.icon || x.images.smallIcon), img: x.images && (x.images.featured || x.images.icon || x.images.smallIcon),
    video: x.showcaseVideo || '', added: x.added,
    variants: (x.variants || []).map(v => ({ type: v.type || v.channel, options: (v.options || []).filter(o => o.image).map(o => ({ name: o.name, img: o.image })) })).filter(v => v.options.length > 1) };
}

// Bütün kozmetikler büyük (17 bin+): telefonda IndexedDB'de saklanır (localStorage'a sığmaz)
let cosCache = null;
function idb() {
  return new Promise((res, rej) => { const r = indexedDB.open('fnmagaza', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
async function readCos() {
  try { const d = await idb(); return await new Promise(res => { const q = d.transaction('kv').objectStore('kv').get('cos'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; }
}
async function writeCos(obj) {
  try { const d = await idb(); d.transaction('kv', 'readwrite').objectStore('kv').put(obj, 'cos'); } catch (e) {}
}
async function allCosmetics(force, build) {
  if (!cosCache) cosCache = await readCos();
  const stale = !cosCache || cosCache.ver !== APP_VERSION || Date.now() - cosCache.at > 6 * 3600e3 || (build && cosCache.build !== build);
  if (!force && !stale) return cosCache;
  try {
    const j = await get(`${API}/v2/cosmetics/br?language=tr`);
    cosCache = { at: Date.now(), ver: APP_VERSION, build: build || (cosCache && cosCache.build) || null, items: (j.data || []).map(shapeCos) };
    writeCos(cosCache);
  } catch (e) { if (!cosCache) throw e; }
  return cosCache;
}
async function newCosmetics() {
  const j = await get(`${API}/v2/cosmetics/new?language=tr`); const d = j.data || {};
  return { date: d.date, build: d.build, previousBuild: d.previousBuild, items: ((d.items && d.items.br) || []).map(shapeCos) };
}

// ---- Mağaza (önbellek + "en son ne zaman geldi") ----
let running = null, lastError = null; const updatedFns = [];
async function getData(force) {
  load();
  const fresh = db.shop && db.shop.ver === APP_VERSION && Date.now() - db.shop.at < 30 * 60e3 && !db.shop.entries.some(e => new Date(e.outDate) < Date.now());
  if (!force && fresh) return annotate();
  if (!running) running = (async () => {
    let s;
    try { s = await fetchShop(); lastError = null; s.ver = APP_VERSION; }
    catch (e) { logErr('mağaza alınamadı', e.message); if (db.shop) { lastError = e.message; return; } throw e; }   // site çalışmıyorsa kayıttaki mağaza
    db.shop = s; save();
    const ids = [...new Set(s.entries.flatMap(e => e.items.filter(i => i.kind === 'br').map(i => i.id)))];
    await fetchHistory(ids).catch(() => {});
    updatedFns.forEach(f => f());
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
function annotate() {
  const s = db.shop; if (!s) return null;
  return { hash: s.hash, at: s.at, entries: s.entries.map(e => {
    const main = e.items.find(i => i.kind === 'br'); const h = main && db.history[main.id];
    const ls = h ? lastSeen(h.dates, e.inDate) : { prev: null, times: 0, unknown: true }; if (!main) ls.unknown = true;
    return Object.assign({}, e, { prev: ls.prev, times: ls.times, unknownHistory: !!ls.unknown, notYesterday: notYesterday(e, h, (s.date || '').slice(0, 10)) });
  }), stale: lastError };
}


// ---- fortnite.gg "360° gör" eşleştirmesi ----
// fortnite.gg kendi ürün numaralarını kullanıyor: mağaza sayfasındaki İngilizce isim → numara listesiyle eşleştiriyoruz.
const GG_UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
let ggCache = null, ggLoading = null;
const ggNorm = n => String(n || '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
async function ggMap(force) {
  if (!force && ggCache && Date.now() - ggCache.at < 3 * 3600e3) return ggCache;
  if (ggLoading) return ggLoading;
  ggLoading = (async () => {
    const [html, en] = await Promise.all([
      fetch('https://fortnite.gg/shop', { headers: { 'User-Agent': GG_UA, 'Accept': 'text/html', 'Accept-Language': 'en-US,en;q=0.9' } }).then(r => r.text()).catch(() => ''),
      get('https://fortnite-api.com/v2/shop?language=en')
    ]);
    const byName = {}, re = /data-id=["'](\d+)["'][^>]*class=["'][^"']*fn-item-wrap[\s\S]*?class=["']fn-item-name["']>([^<]+)</g; let m;
    while ((m = re.exec(html))) byName[ggNorm(m[2])] = m[1];
    const enName = {}, enType = {};
    for (const e of (en.data && en.data.entries) || []) {
      if (e.bundle) enName[e.offerId] = e.bundle.name;
      for (const x of e.brItems || []) { enName[x.id] = x.name; enType[x.id] = x.type && x.type.value; }
      for (const x of e.tracks || []) enName[x.id] = x.title;
      for (const x of [...(e.instruments || []), ...(e.cars || []), ...(e.legoKits || [])]) enName[x.id] = x.name;
    }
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
  const getText = async u => { const r = await fetch(u, { headers: { 'User-Agent': GG_UA, 'Referer': 'https://fortnite.gg/cosmetics' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); };
  return ggFindAny(ids, getText, u => get(u).catch(() => null));
}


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
// ---- PS5 VP paket fiyatları (TL): Sony'nin Türkiye mağazasındaki ürün sayfalarından okunur ----
const PS_IDS = ['MTAB800000000000', 'MTAB2K0000000000', 'MTAB4K0000000000', 'MTA12K0000000000'];   // 800, 2.400, 4.500, 12.500
// Sony'ye hiç ulaşılamazsa kullanılan son bilinen fiyatlar (31.12.2026'da mağazadan okundu)
const PS_KNOWN = { at: Date.UTC(2026, 11, 30, 23), items: [{ vp: 800, price: 230 }, { vp: 2400, price: 587 }, { vp: 4500, price: 944 }, { vp: 12500, price: 2298 }] };
// Sayfanın içindeki ürün bilgisinden (ld+json) VP miktarı ve TL fiyatı; okunamazsa null
function parsePsPack(html) {
  const m = String(html).match(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/); if (!m) return null;
  let j; try { j = JSON.parse(m[1]); } catch (e) { return null; }
  const n = String(j.name || '').match(/([\d.,]+)\s*V-(?:Papel|Bucks)/i), o = Array.isArray(j.offers) ? j.offers[0] : j.offers;
  if (!n || !o || o.priceCurrency !== 'TRY' || !(Number(o.price) > 0)) return null;
  return { vp: Number(n[1].replace(/[.,]/g, '')), price: Number(o.price) };
}
// Dördü de okunursa kaydedilir; biri bile okunamazsa eski fiyatlar ve eski tarih kalır (yarım liste yanlış hesap yaptırır)
async function fetchPsPacks() {
  const got = await Promise.all(PS_IDS.map(async id => {
    try { return parsePsPack(await fetch('https://store.playstation.com/tr-tr/product/EP1464-PPSA01923_00-' + id, { headers: { 'User-Agent': GG_UA, 'Accept-Language': 'tr-TR,tr;q=0.9' } }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })); }
    catch (e) { logErr('PS5 fiyatı alınamadı', id, e.message); return null; }
  }));
  load();
  if (got.every(Boolean)) { db.psPacks = { at: Date.now(), items: got.sort((a, b) => a.vp - b.vp) }; save(); }
  else logErr('PS5 fiyatları eksik okundu', got.filter(Boolean).length + '/' + PS_IDS.length);
  return db.psPacks || PS_KNOWN;
}

let seasonCache = null;
async function season(force) {
  if (!force && seasonCache && Date.now() - seasonCache.at < 3 * 3600e3) return seasonCache;
  const H = { 'User-Agent': GG_UA, 'Accept-Language': 'tr-TR,tr;q=0.9' };
  const [bp, crew, news] = await Promise.all([
    fetch('https://www.fortnite.com/battle-pass?lang=tr', { headers: H }).then(r => r.text()).catch(e => { logErr('sezon', e.message); return ''; }),
    fetch('https://www.fortnite.com/fortnite-crew-subscription?lang=tr', { headers: H }).then(r => r.text()).catch(e => { logErr('tayfa', e.message); return ''; }),
    get('https://fortnite-api.com/v2/news/br?language=tr').catch(e => { logErr('haberler', e.message); return null; })
  ]);
  const getJson = u => get(u).catch(() => null);
  const [bpItems, crewItems] = await Promise.all([findCosmetics(slideNames(bp), getJson), findCosmetics(slideNames(crew), getJson)]);
  seasonCache = Object.assign(parseSeason(bp, crew, news), { at: Date.now(), bpItems: bpItems.map(shapeCos), crewItems: crewItems.map(shapeCos) });
  return seasonCache;
}

// ---- Arayüzün kullandığı köprü (bilgisayardaki preload.js ile aynı isimler) ----
const wrap = fn => async (...a) => { try { return { ok: true, data: await fn(...a) }; } catch (e) { logErr('hata', e.message || String(e)); return { ok: false, error: e.message || String(e) }; } };
const lists = () => { load(); return { cart: db.cart, watch: db.watch, balance: db.balance, exact: db.exact || { rate: null, margin: null }, rewardPct: db.rewardPct ?? 20, buyFrom: db.buyFrom || 'epic' }; };
const num = x => (x === '' || x == null || isNaN(Number(x)) || Number(x) <= 0) ? null : Number(x);
window.api = {
  shop: wrap(force => getData(force)),
  packs: wrap(async force => { load(); if (!force && db.packs && Date.now() - db.packs.at < 6 * 3600e3) return db.packs; try { return await fetchPacks(); } catch (e) { if (db.packs) return db.packs; throw e; } }),
  psPacks: wrap(async force => { load(); if (!force && db.psPacks && Date.now() - db.psPacks.at < 6 * 3600e3) return db.psPacks; return fetchPsPacks(); }),
  lists: wrap(lists),
  cartAdd: wrap(item => { load(); if (!db.cart.some(c => c.offerId === item.offerId)) db.cart.push(item); save(); return lists(); }),
  cartRemove: wrap(id => { load(); db.cart = db.cart.filter(c => c.offerId !== id); save(); return lists(); }),
  cartClear: wrap(() => { load(); db.cart = []; save(); return lists(); }),
  balance: wrap(v => { load(); db.balance = Math.max(0, Math.round(Number(v) || 0)); save(); return lists(); }),
  exact: wrap(v => { load(); db.exact = { rate: num(v.rate), margin: num(v.margin) }; save(); return lists(); }),
  reward: wrap(v => { load(); const n = Number(v); db.rewardPct = isNaN(n) ? 20 : Math.min(100, Math.max(0, n)); save(); return lists(); }),
  buyFrom: wrap(v => { load(); db.buyFrom = v === 'ps' ? 'ps' : 'epic'; save(); return lists(); }),
  watchAdd: wrap(item => { load(); if (!db.watch.some(w => w.id === item.id)) db.watch.push(item); save(); return lists(); }),
  watchRemove: wrap(id => { load(); db.watch = db.watch.filter(w => w.id !== id); save(); return lists(); }),
  search: wrap(q => searchCosmetics(q)),
  history: wrap(async id => { await fetchHistory([id]); return db.history[id]; }),
  cosmetics: wrap(async force => { const n = await newCosmetics().catch(() => null); const c = await allCosmetics(force, n && n.build); return { at: c.at, items: c.items, newIds: n ? n.items.map(i => i.id) : [], build: n && n.build }; }),
  leaks: wrap(async () => { const n = await newCosmetics(); const hist = await fetchHistory(n.items.map(i => i.id)).catch(() => ({}));
    for (const i of n.items) { const h = hist[i.id]; i.seen = h ? h.dates.length > 0 : null; i.last = h && h.dates.length ? h.dates[h.dates.length - 1] : null; } return n; }),
  open: wrap(url => { if (/^https:\/\//.test(url)) window.open(url, '_blank'); }),   // telefonun tarayıcısında / YouTube uygulamasında açılır
  diagnose: wrap(async () => {
    const probe = async (url, opts) => { try { const r = await fetch(url, opts); return r.ok ? 'çalışıyor' : 'HTTP ' + r.status; } catch (e) { return 'bağlanamadı'; } };
    const [shopS, cosS, ggS, epicS] = await Promise.all([probe(`${API}/v2/shop?language=tr`), probe(`${API}/v2/cosmetics/new`), probe('https://fortnite.gg/free-cosmetics'),
      probe('https://store.epicgames.com/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"{__typename}"}' })]);
    load();
    const report = [`Sürüm: ${APP_VERSION} (Android telefon), ${new Date().toLocaleString('tr-TR')}`,
      `Kaynaklar: mağaza ${shopS}; kozmetik ${cosS}; Epic VP fiyatları ${epicS}; fortnite.gg ${ggS}`,
      `Son mağaza kaydı: ${db.shop ? new Date(db.shop.at).toLocaleString('tr-TR') + ', ' + db.shop.entries.length + ' ürün' : 'yok'}; VP fiyatları: ${db.packs ? new Date(db.packs.at).toLocaleString('tr-TR') : 'yok'}; PS5 fiyatları: ${db.psPacks ? new Date(db.psPacks.at).toLocaleString('tr-TR') : 'hiç alınamadı'}`,
      `Son hatalar:\n${errors.slice(-12).join('\n') || '(yok)'}`].join('\n');
    const prompt = `Fortnite Mağaza uygulamamın TELEFON sürümünde "Claude ile kontrol et" butonuna bastım. Uygulamayı tara, hata varsa bul, düzeltilmiş yeni APK'yı hazırlayıp gönder.\n` +
      `Kodun asıl hali, telefon sürümünün paketleme notları ve güncelleme yayınlama adımları GitHub'da: github.com/AhmetSaidDemir/fortnite-magaza (düzeltmeyi oraya yeni sürüm olarak yayınla ki herkesin telefonuna gitsin)\n\nDurum raporu:\n${report}`;
    try { await navigator.clipboard.writeText(prompt); } catch (e) {}
    window.open('https://claude.ai/new?q=' + encodeURIComponent(prompt.slice(0, 3500)), '_blank');
    return { report };
  }),
  // Otomatik güncelleme: GitHub'daki version.json'da daha yeni APK varsa şerit çıkar; Güncelle → APK iner, Android "yükle" sorar
  updateCheck: wrap(async () => { const j = await updJson(); const a = j.android; return a && a.code > APP_CODE ? { version: a.version, notes: a.notes || [], apk: a.apk } : null; }),
  updateInstall: wrap(async () => { const j = await updJson(); if (j.android && j.android.apk) window.open(j.android.apk, '_blank'); return 'mobile'; }),
  version: wrap(() => APP_VERSION),
  season: wrap(force => season(force)),
  ggFind: wrap(ids => ggFind(ids)),
  onUpdated: fn => updatedFns.push(fn)
};
})();
