// FORTNITE VERİSİ
// - Mağaza ve kozmetik bilgileri: fortnite-api.com (ücretsiz, anahtar istemez, Türkçe isimler)
// - Mağaza geçmişi (en son ne zaman geldi): aynı sitenin kozmetik araması (responseFlags=4)
// - V-Papel paket fiyatları (TL): Epic Games Store'un kendi verisi, zam gelince kendiliğinden değişir
const { get, log, pool } = require('./util');
const { load, save } = require('./store');

const API = 'https://fortnite-api.com';

// ---- Mağaza ----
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
    renders: ((e.newDisplayAsset && e.newDisplayAsset.renderImages) || []).map(r => r.image).filter(Boolean),   // her stil için büyük (2048px) mağaza görseli
    items
  };
}

async function fetchShop() {
  const j = await get(`${API}/v2/shop?language=tr`);
  const d = j.data;
  const entries = (d.entries || []).map(shapeEntry).filter(e => e.items.length && e.price > 0);
  return { hash: d.hash, date: d.date, at: Date.now(), entries };
}

// ---- Mağaza geçmişi ----
// Kozmetik başına tarih listesi döner; 40'arlı gruplar halinde sorulur
async function fetchHistory(ids) {
  const db = load();
  const need = ids.filter(id => !db.history[id] || db.history[id].at < Date.now() - 12 * 3600e3);
  const groups = []; for (let i = 0; i < need.length; i += 40) groups.push(need.slice(i, i + 40));
  await pool(groups, 3, async g => {
    const q = g.map(id => 'id=' + encodeURIComponent(id)).join('&');
    const j = await get(`${API}/v2/cosmetics/br/search/ids?${q}&responseFlags=4&language=tr`);
    for (const c of j.data || []) db.history[c.id] = { at: Date.now(), dates: (c.shopHistory || []).map(s => s.slice(0, 10)) };
    for (const id of g) if (!db.history[id]) db.history[id] = { at: Date.now(), dates: [] };   // geçmişi olmayanlar da hatırlansın
  });
  save();
  return db.history;
}

// Şu anki mağazaya gelmeden önceki son görülme günü ve kaç kez geldiği
function lastSeen(dates, inDate) {
  if (!dates || !dates.length) return { prev: null, times: 0 };
  const start = (inDate || '').slice(0, 10);
  const before = dates.filter(d => d < start);
  // Ardışık günler tek "geliş" sayılır
  let times = 0, last = null;
  for (const d of dates) { if (!last || (new Date(d) - new Date(last)) > 86400e3 * 1.5) times++; last = d; }
  return { prev: before.length ? before[before.length - 1] : null, times };
}

// ---- Kozmetik arama (takip listesine mağazada olmayan bir şey eklemek için) ----
async function searchCosmetics(q) {
  const j = await get(`${API}/v2/cosmetics/br/search/all?name=${encodeURIComponent(q)}&matchMethod=contains&language=tr&searchLanguage=tr`).catch(() => ({ data: [] }));
  return (j.data || []).slice(0, 60).map(x => ({
    id: x.id, name: x.name, type: x.type && x.type.displayValue, rarity: x.rarity && x.rarity.displayValue,
    img: x.images && (x.images.icon || x.images.smallIcon || x.images.featured)
  }));
}

// ---- V-Papel paket fiyatları (TL) ----
const PACK_Q = `query searchStoreQuery($keywords:String,$country:String!,$locale:String,$count:Int,$namespace:String){Catalog{searchStore(keywords:$keywords,country:$country,locale:$locale,count:$count,namespace:$namespace){elements{title offerType price(country:$country){totalPrice{discountPrice originalPrice currencyCode}}}}}}`;
async function fetchPacks() {
  const j = await get('https://store.epicgames.com/graphql', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://store.epicgames.com', Referer: 'https://store.epicgames.com/' },
    body: JSON.stringify({ query: PACK_Q, variables: { keywords: 'V-Bucks', country: 'TR', locale: 'tr', count: 40, namespace: 'fn' } })
  });
  const els = (((j.data || {}).Catalog || {}).searchStore || {}).elements || [];
  const packs = [];
  for (const e of els) {
    const m = (e.title || '').match(/^([\d.,]+)\s*V-(Papel|Bucks)$/i);
    const tp = e.price && e.price.totalPrice;
    if (!m || !tp || !tp.discountPrice || tp.currencyCode !== 'TRY') continue;
    packs.push({ vp: Number(m[1].replace(/[.,]/g, '')), price: tp.discountPrice / 100, regular: tp.originalPrice / 100 });
  }
  packs.sort((a, b) => a.vp - b.vp);
  if (!packs.length) throw new Error('VP paketleri bulunamadı');
  const db = load();
  const old = db.packs;
  const changed = old && JSON.stringify(old.items.map(p => [p.vp, p.price])) !== JSON.stringify(packs.map(p => [p.vp, p.price]));
  db.packs = { at: Date.now(), items: packs, prev: changed ? old.items : (old && old.prev) || null, changedAt: changed ? Date.now() : (old && old.changedAt) || null };
  save();
  if (changed) log('VP fiyatları değişti', JSON.stringify(old.items), '→', JSON.stringify(packs));
  return db.packs;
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
    try { return parsePsPack(await get('https://store.playstation.com/tr-tr/product/EP1464-PPSA01923_00-' + id, { text: true })); }
    catch (e) { log('PS5 fiyatı alınamadı', id, e.message); return null; }
  }));
  const db = load();
  if (got.every(Boolean)) { db.psPacks = { at: Date.now(), items: got.sort((a, b) => a.vp - b.vp) }; save(); }
  else log('PS5 fiyatları eksik okundu', got.filter(Boolean).length + '/' + PS_IDS.length);
  return db.psPacks || PS_KNOWN;
}

// ---- Bütün kozmetikler ve son güncellemeyle eklenenler (sızıntılar) ----
// Büyük liste (17 bin+), ayrı bir dosyada saklanır, günde bir yenilenir
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const cosFile = () => path.join(app.getPath('userData'), 'kozmetikler.json');
function shapeCos(x) {
  return { id: x.id, name: x.name, desc: x.description, type: x.type && x.type.displayValue, typeKey: x.type && x.type.value,
    rarity: x.rarity && x.rarity.displayValue, rarityKey: x.rarity && x.rarity.value, series: x.series && x.series.value,
    set: x.set && x.set.text, setName: x.set && x.set.value, setKey: x.set && x.set.backendValue, intro: x.introduction && x.introduction.text,
    icon: x.images && (x.images.icon || x.images.smallIcon), img: x.images && (x.images.featured || x.images.icon || x.images.smallIcon),
    video: x.showcaseVideo || '', added: x.added,
    variants: (x.variants || []).map(v => ({ type: v.type || v.channel, options: (v.options || []).filter(o => o.image).map(o => ({ name: o.name, img: o.image })) })).filter(v => v.options.length > 1) };
}
let cosCache = null;
// Liste ne zaman yenilenir: oyuna yeni güncelleme gelince (son eklenenlerin sürümü değişince) ya da 6 saatte bir
async function allCosmetics(force, build) {
  if (!cosCache) { try { cosCache = JSON.parse(fs.readFileSync(cosFile(), 'utf8')); } catch (e) {} }
  const ver = require('../package.json').version;   // uygulama güncellenince liste de yenilenir (yeni alanlar için)
  const stale = !cosCache || cosCache.ver !== ver || Date.now() - cosCache.at > 6 * 3600e3 || (build && cosCache.build !== build);
  if (!force && !stale) return cosCache;
  try {
    const j = await get(`${API}/v2/cosmetics/br?language=tr`);
    cosCache = { at: Date.now(), ver, build: build || (cosCache && cosCache.build) || null, items: (j.data || []).map(shapeCos) };
    fs.writeFileSync(cosFile(), JSON.stringify(cosCache));
    log('kozmetikler alındı', cosCache.items.length, build || '');
  } catch (e) { log('kozmetik hatası', e.message); if (!cosCache) throw e; }
  return cosCache;
}
async function newCosmetics() {
  const j = await get(`${API}/v2/cosmetics/new?language=tr`);
  const d = j.data || {};
  const items = ((d.items && d.items.br) || []).map(shapeCos);
  return { date: d.date, build: d.build, previousBuild: d.previousBuild, items };
}

module.exports = { shapeCos, fetchShop, fetchHistory, lastSeen, searchCosmetics, fetchPacks, fetchPsPacks, PS_KNOWN, parsePsPack, allCosmetics, newCosmetics };
