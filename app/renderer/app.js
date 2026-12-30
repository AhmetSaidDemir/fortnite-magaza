// ARAYÜZ: mağaza, ürün detayı (foto/video), sepet (VP + TL hesabı), takip listesi, VP fiyatları
// Son değişiklik (0.9.0): PS5 fiyatları Sony'nin mağazasından okunuyor (psPacks), VP fiyatları tablosunda Epic ile yan yana
// 0.8.0: sepette "VP'yi nereden alıyorsun" seçimi; PS5'te iade ve tam miktar yok
// 0.7.1: aynı ürün sepete iki kere giremez; paket ile içindeki ürün aynı anda sepette olamaz (cartClash), uyarı çıkar
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtVP = n => Number(n || 0).toLocaleString('tr-TR');
const fmtTL = n => '₺' + Number(n || 0).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = d => new Date(d).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const daysAgo = d => Math.round((Date.now() - new Date(d + 'T00:00:00Z')) / 86400e3);

let shop = null, lists = { cart: [], watch: [], balance: 0 }, packs = null, psPacks = null;   // packs: Epic, psPacks: PlayStation

function toast(msg, bad) {
  const t = $('toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.className = 'toast', bad ? 4000 : 1800);
}
function left(out) {             // mağazadan çıkmaya kalan süre
  const ms = new Date(out) - Date.now(); if (ms <= 0) return 'çıktı';
  const d = Math.floor(ms / 86400e3), h = Math.floor(ms % 86400e3 / 3600e3), m = Math.floor(ms % 3600e3 / 60e3);
  return d ? `${d}g ${h}s kaldı` : h ? `${h}s ${m}dk kaldı` : `${m}dk kaldı`;
}
function seenText(e) {
  if (e.unknownHistory) return { t: '', cls: '' };
  if (!e.prev) return { t: 'İlk kez mağazada!', cls: 'new' };
  const n = daysAgo(e.prev);
  return { t: `Son geliş: ${n} gün önce`, cls: '' };
}
const inCart = id => lists.cart.some(c => c.offerId === id);
const watched = id => lists.watch.some(w => w.id === id);
const mainItem = e => e.items.find(i => i.kind === 'br') || e.items[0];

// ---- Sekmeler ----
const VIEWS = { shop: 'vShop', cos: 'vCos', leaks: 'vLeaks', free: 'vFree', cart: 'vCart', watch: 'vWatch', packs: 'vPacks', season: 'vSeason' };
function go(v) {
  document.querySelector('.main').scrollTop = 0; window.scrollTo(0, 0);
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  for (const [k, id] of Object.entries(VIEWS)) $(id).classList.toggle('hidden', k !== v);
  if (v === 'cart') renderCart();
  if (v === 'watch') renderWatch();
  if (v === 'packs') renderPacks();
  if (v === 'cos') loadCos();
  if (v === 'leaks') { if (!$('leakGG').classList.contains('hidden')) loadGGLeaks(); else loadLeaks(); }
  if (v === 'free') loadFree();
  if (v === 'season') loadSeason();
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.view));

// ---- Mağaza ----
async function loadShop(force) {
  $('shopMsg').textContent = 'Mağaza yükleniyor…'; $('shopMsg').classList.remove('hidden');
  const r = await api.shop(force);
  if (!r.ok || !r.data) { $('shopMsg').textContent = 'Mağaza alınamadı: ' + (r.error || 'bilinmeyen hata') + ' (internetini kontrol edip ⟳ tuşuna bas)'; return; }
  shop = r.data;
  // Kaynak site çalışmıyorsa: son kaydedilen mağaza gösterilir, üstte uyarı çıkar, 5 dakikada bir tekrar denenir
  const sn = $('staleNote');
  if (shop.stale) {
    sn.innerHTML = `⚠️ Mağaza verisinin geldiği site (fortnite-api.com) şu an çalışmıyor. <b>${new Date(shop.at).toLocaleString('tr-TR')}</b> tarihli kayıt gösteriliyor, 5 dakikada bir tekrar deneniyor.`;
    sn.classList.remove('hidden');
    clearTimeout(loadShop.retry); loadShop.retry = setTimeout(() => loadShop(true), 5 * 60e3);
  } else sn.classList.add('hidden');
  const types = [...new Set(shop.entries.map(e => e.type).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const cur = $('typeSel').value;
  $('typeSel').innerHTML = '<option value="">Tüm türler</option>' + types.map(t => `<option ${t === cur ? 'selected' : ''}>${esc(t)}</option>`).join('');
  renderShop(); renderCounts();
}
api.onUpdated(() => loadShop(false));

function filtered() {
  const q = $('q').value.trim().toLocaleLowerCase('tr'), type = $('typeSel').value, onlyNew = $('newChk').checked, onlyToday = $('dayChk').checked;
  return shop.entries.filter(e => {
    if (type && e.type !== type) return false;
    if (onlyNew && (e.prev || e.unknownHistory)) return false;
    if (onlyToday && !e.notYesterday) return false;
    if (q && !(e.name + ' ' + e.items.map(i => i.name).join(' ')).toLocaleLowerCase('tr').includes(q)) return false;
    return true;
  });
}

function card(e) {
  const el = document.createElement('div'); el.className = 'card';
  if (e.colors) { el.style.setProperty('--c1', '#' + e.colors.color1.slice(0, 6)); el.style.setProperty('--c2', '#' + (e.colors.color3 || e.colors.color2).slice(0, 6)); }
  const s = seenText(e); const m = mainItem(e);
  el.innerHTML = `
    <div class="pic">${e.img ? `<img loading="lazy" src="${esc(e.img)}">` : ''}
      ${e.banner ? `<div class="banner">${esc(e.banner)}</div>` : ''}
      <div class="acts"><button class="c ${inCart(e.offerId) ? 'on' : ''}" title="Sepete ekle / çıkar">🛒</button>
        ${m && m.kind === 'br' ? `<button class="w ${watched(m.id) ? 'on' : ''}" title="Takip et">🔔</button>` : ''}</div>
      ${e.items.some(i => i.video) ? '<span class="vid">▶ video</span>' : ''}</div>
    <div class="info"><div class="name">${esc(e.name)}</div><div class="type">${esc(e.type)}${e.isBundle ? ` · ${e.items.length} parça` : ''}</div>
      <div class="row"><span class="price vp">${fmtVP(e.price)}${e.regular > e.price ? `<s>${fmtVP(e.regular)}</s>` : ''}</span><span class="left">${left(e.outDate)}</span></div>
      <div class="seen ${s.cls}">${esc(s.t)}</div></div>`;
  el.onclick = () => openDetail(e);
  el.querySelector('.c').onclick = ev => { ev.stopPropagation(); toggleCart(e).then(() => ev.target.classList.toggle('on', inCart(e.offerId))); };
  const w = el.querySelector('.w'); if (w) w.onclick = ev => { ev.stopPropagation(); toggleWatch(m).then(() => ev.target.classList.toggle('on', watched(m.id))); };
  return el;
}

function renderShop() {
  if (!shop) return;
  renderWatchHits();
  const list = filtered(); const box = $('shopList'); box.innerHTML = '';
  $('shopMsg').classList.toggle('hidden', !!list.length); $('shopMsg').textContent = 'Bu filtreyle ürün yok.';
  $('shopInfo').textContent = `${list.length} ürün`;
  const sort = $('sortSel').value;
  if (sort === 'vitrin') { renderVitrin(list, box); return; }
  if (sort !== 'shop') {
    const f = { newest: (a, b) => new Date(b.inDate) - new Date(a.inDate) || a.sectionIndex - b.sectionIndex || b.sort - a.sort,
      priceAsc: (a, b) => a.price - b.price, priceDesc: (a, b) => b.price - a.price,
      oldest: (a, b) => (a.prev || '9999').localeCompare(b.prev || '9999'), ending: (a, b) => new Date(a.outDate) - new Date(b.outDate) }[sort];
    const g = document.createElement('div'); g.className = 'grid'; list.slice().sort(f).forEach(e => g.appendChild(card(e))); box.appendChild(g);
    return;
  }
  // Mağaza sırası: Fortnite'taki bölümlere göre gruplu
  const secs = new Map();
  for (const e of list.slice().sort((a, b) => a.sectionIndex - b.sectionIndex || b.sort - a.sort)) {
    if (!secs.has(e.section)) secs.set(e.section, []); secs.get(e.section).push(e);
  }
  for (const [name, es] of secs) {
    const s = document.createElement('div'); s.className = 'section';
    s.innerHTML = `<h3>${esc(name)}</h3>`; const g = document.createElement('div'); g.className = 'grid';
    es.forEach(e => g.appendChild(card(e))); s.appendChild(g); box.appendChild(s);
  }
}
// ---- Takip kartı: takip listesindekilerden şu an mağazada olanlar, mağazanın en üstünde ----
function renderWatchHits() {
  const box = $('watchHits'); if (!box) return;
  const hits = shop ? lists.watch.map(w => ({ w, e: shop.entries.find(x => x.items.some(i => i.id === w.id)) })).filter(h => h.e) : [];
  box.classList.toggle('hidden', !hits.length); if (!hits.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="wh-title">🔔 Takip ettiğin ${hits.length} ürün şu an mağazada</div><div class="wh-row">${hits.map((h, k) =>
    `<button class="wh-it" data-k="${k}"><img src="${esc(h.w.img)}"><span><b>${esc(h.w.name)}</b><em><i class="vpi"></i>${fmtVP(h.e.price)} · ${esc(left(h.e.outDate))}</em></span></button>`).join('')}</div>`;
  box.querySelectorAll('.wh-it').forEach(b => b.onclick = () => openDetail(hits[+b.dataset.k].e));
}

// ---- Sezon sekmesi ----
let seasonData = null, seasonTimer = null;
async function loadSeason(force) {
  if (seasonData && !force) return renderSeason();
  $('seasonBox').innerHTML = '<div class="msg">Yükleniyor…</div>';
  const r = await api.season(!!force);
  if (!r.ok) { $('seasonBox').innerHTML = `<div class="msg">Sezon bilgisi alınamadı: ${esc(r.error)}</div>`; return; }
  seasonData = r.data; renderSeason();
}
$('seasonReload').onclick = () => loadSeason(true);
function tlFor(vp) { const c = typeof cheapest === 'function' && packs ? cheapest(vp) : null; return c && c.total ? fmtTL(c.total) : ''; }
const itemGrid = arr => arr && arr.length ? `<div class="sitems">${arr.map((c, k) => `<button class="sitem" data-k="${k}"><img loading="lazy" src="${esc(c.img || c.icon)}"><b>${esc(c.name)}</b><span>${esc(c.type || '')}</span></button>`).join('')}</div>` : '';
// Biletteki bir karakterin sayfası: aynı setten, aynı sezonda gelen eşyalar (kazma, sırt süsü, dans, kaplama...)
async function showBpPage(card, c, btn) {
  card.querySelectorAll('.sitems > .sitem').forEach(x => x.classList.toggle('on', x === btn));
  let pg = card.querySelector('.bppage'); if (!pg) { pg = document.createElement('div'); pg.className = 'bppage'; card.appendChild(pg); }
  pg.innerHTML = '<div class="muted">Sayfa yükleniyor…</div>';
  if (!cos) { const r = await api.cosmetics(false); if (r.ok) { cos = r.data.items; cosAt = r.data.at; cosNew = new Set(r.data.newIds || []); } }
  const order = { outfit: 0, backpack: 1, pickaxe: 2, glider: 3, contrail: 4, emote: 5, wrap: 6, spray: 7, emoji: 8, loadingscreen: 9, music: 10 };
  const items = (cos || []).filter(x => x.id === c.id || (c.setKey && x.setKey === c.setKey && x.intro === c.intro))
    .sort((a, b) => (order[a.typeKey] ?? 50) - (order[b.typeKey] ?? 50));
  if (!items.length) items.push(c);
  pg.innerHTML = `<h4>${esc(c.name)} sayfası · ${items.length} eşya</h4>${itemGrid(items)}`;
  pg.querySelectorAll('.sitem').forEach(b => b.onclick = () => openCos(items[+b.dataset.k]));
  pg.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
function renderSeason() {
  const d = seasonData, box = $('seasonBox'); clearInterval(seasonTimer);
  let h = '';
  if (d.end) h += `<div class="scard count"><div class="muted">${esc(d.passName || 'Bu sezon')} · ${esc(d.endText)} tarihinde bitiyor</div><div id="seasonLeft" class="bigcount"></div></div>`;
  h += `<div class="sgrid">`;
  h += `<div class="scard"><h3>Savaş Bileti</h3>
    ${d.bpVP ? `<div class="price"><i class="vpi"></i>${fmtVP(d.bpVP)} V-Papel${tlFor(d.bpVP) ? `<span class="muted"> · en ucuz ≈ ${tlFor(d.bpVP)}</span>` : ''}</div>` : ''}
    ${d.bpBack ? `<p>Seviye atladıkça toplam ${fmtVP(d.bpBack)} V-Papel geri veriyor, bir sonraki bileti bedavaya alırsın.</p>` : ''}
    <p class="muted">Tayfa üyeliğinde bilet zaten dahil.</p>
    ${d.bpItems && d.bpItems.length ? `<h4>Biletteki kostümler</h4>${itemGrid(d.bpItems)}` : ''}</div>`;
  h += `<div class="scard"><h3>Fortnite Tayfası</h3>
    ${d.crewTL ? `<div class="price">₺${d.crewTL.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} <span class="muted">/ ay</span></div>` : ''}
    ${d.crewIncludes ? `<p>Dahil: ${esc(d.crewIncludes)}</p>` : ''}
    ${d.crewTiers.length ? `<div class="tiers">${d.crewTiers.map(t => `<div><b>${esc(t.tier)}</b><span>${esc(t.months)}</span><em><i class="vpi"></i>${fmtVP(t.vp)}${tlFor(t.vp) ? ` <small class="muted">(paketle ≈ ${tlFor(t.vp)})</small>` : ''}</em></div>`).join('')}</div><p class="muted">Her ay verilen V-Papel, abonelik süresi uzadıkça artıyor.</p>` : ''}
    ${d.crewItems && d.crewItems.length ? `<h4>Bu ayın Tayfa paketi</h4>${itemGrid(d.crewItems)}` : d.crewSkin ? `<p>Bu ayın Tayfa kostümü: <b>${esc(d.crewSkin)}</b></p>` : ''}</div>`;
  h += `</div>`;
  if (d.news.length) h += `<h3 class="shead">Oyun içi haberler</h3><div class="newsgrid">${d.news.map(n => `<div class="news">${n.img ? `<img loading="lazy" src="${esc(n.img)}">` : ''}<b>${esc(n.title)}</b><p>${esc(n.body)}</p></div>`).join('')}</div>`;
  if (!d.end && !d.bpVP && !d.crewTL && !d.news.length) h = '<div class="msg">Epic\'in sayfalarından bilgi okunamadı. ⟳ ile tekrar dene.</div>';
  box.innerHTML = h;
  box.querySelectorAll('.scard').forEach(card => {
    const isCrew = card.querySelector('h3').textContent.includes('Tayfa'), arr = isCrew ? d.crewItems : d.bpItems;
    card.querySelectorAll('.sitems > .sitem').forEach(b => b.onclick = () => isCrew ? openCos(arr[+b.dataset.k]) : showBpPage(card, arr[+b.dataset.k], b));
  });
  const tick = () => { const el = $('seasonLeft'); if (!el) return clearInterval(seasonTimer); let ms = d.end - Date.now(); if (ms < 0) { el.textContent = 'Sezon bitti, yeni sezon bilgisi bekleniyor'; return; }
    const dd = Math.floor(ms / 864e5), hh = Math.floor(ms / 36e5) % 24, mm = Math.floor(ms / 6e4) % 60;
    el.innerHTML = `<b>${dd}</b><span>gün</span><b>${hh}</b><span>saat</span><b>${mm}</b><span>dakika</span>`; };
  if (d.end) { tick(); seasonTimer = setInterval(tick, 30e3); }
}

// ---- Vitrin sırası ----
// Ünlü anlaşmalar (yeni → eski), paketler (yeni → eski), diğer eşyalar, şarkılar, arabalar.
// "Paket" = içinde kostüm olan teklif (tek kostüm de sayılır). "Yeni" = ilk kez mağazaya gelen.
// Ünlü anlaşma: Epic'in serisi olanlar (Marvel, DC, Yıldızlar, Oyun Efsaneleri) ya da bilinen marka/dizi/anime adı geçenler
const COLLAB_WORDS = ['marvel', 'dc ', 'star wars', 'yıldız savaşları', 'naruto', 'dragon ball', 'my hero', 'jujutsu', 'demon slayer', 'iblis avcısı',
  'one piece', 'bleach', 'attack on titan', 'chainsaw', 'solo leveling', 'avatar', 'family guy', 'simpson', 'south park', 'futurama',
  'spongebob', 'sünger bob', 'rick and morty', 'smiling friends', 'murder drones', 'dune', 'jumanji', 'yüzüklerin efendisi', 'lord of the rings',
  'resident evil', 'street fighter', 'kingdom hearts', 'angry birds', 'tmnt', 'ninja kaplumbağa', 'godzilla', 'transformers', 'metal gear',
  'tomb raider', "assassin's creed", 'witcher', 'cyberpunk', 'sonic the', 'nike', 'crocs', 'mschf', 'adidas', 'kardashian', 'tfue',
  'harry potter', 'hogwarts', 'disney', 'pixar', 'muppet', 'stranger things', 'ghostbusters', 'terminator', 'john wick'];
const isCollab = e => e.items.some(i => i.series) ||
  COLLAB_WORDS.some(w => [e.section, e.name, ...e.items.map(i => i.setName || '')].join(' | ').toLocaleLowerCase('tr').includes(w));
const isFresh = e => !e.prev && !e.unknownHistory;
const VITRIN = [
  ['Yeni ünlü anlaşmalar', e => isCollab(e) && isFresh(e)],
  ['Ünlü anlaşmalar', e => isCollab(e)],
  ['Yeni paketler', e => e.items.some(i => i.typeKey === 'outfit') && isFresh(e)],
  ['Paketler', e => e.items.some(i => i.typeKey === 'outfit')],
  ['Diğer eşyalar', e => e.typeKey !== 'track' && e.typeKey !== 'car' && !e.items.every(i => i.typeKey === 'track' || i.typeKey === 'car')],
  ['Şarkılar', e => e.items.some(i => i.typeKey === 'track')],
  ['Arabalar', () => true]
];
function renderVitrin(list, box) {
  const groups = VITRIN.map(() => []);
  for (const e of list.slice().sort((a, b) => a.sectionIndex - b.sectionIndex || b.sort - a.sort)) {
    const k = VITRIN.findIndex(([, fn]) => fn(e)); groups[k].push(e);
  }
  groups.forEach((es, k) => {
    if (!es.length) return;
    const s = document.createElement('div'); s.className = 'section';
    s.innerHTML = `<h3>${esc(VITRIN[k][0])} <span class="muted">${es.length}</span></h3>`; const g = document.createElement('div'); g.className = 'grid';
    es.forEach(e => g.appendChild(card(e))); s.appendChild(g); box.appendChild(s);
  });
}
['q', 'typeSel', 'sortSel', 'newChk', 'dayChk'].forEach(id => $(id).addEventListener(id === 'q' ? 'input' : 'change', renderShop));
$('refreshBtn').onclick = () => { loadShop(true); loadPacks(true); };

// Bir sonraki mağaza yenilenmesi: her gün 00:00 UTC (TR 03:00)
function tickRotate() {
  const n = new Date(); const next = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() + 1);
  const ms = next - n; const h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60e3);
  $('rotate').textContent = `Yeni mağaza: ${h}s ${m}dk`;
  if (ms < 60e3) setTimeout(() => loadShop(true), 90e3);
}
setInterval(tickRotate, 30e3); tickRotate();
setInterval(() => { if (!$('vShop').classList.contains('hidden') && shop) renderShop(); }, 5 * 60e3);   // geri sayımlar tazelensin

// ---- Detaydaki medya alanı (bilgisayar ve telefon ortak) ----
// Varsa tanıtım videosu "Canlı" olarak sessiz ve sürekli döner (karakter dönüp hareket eder); "Sesli" ile baştan sesli oynar.
// Ürünün stilleri (renk/kıyafet değişimleri) altta resimleriyle listelenir, tıklanınca büyük görünür.
const ytSrc = (id, sound) => `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&modestbranding=1${sound ? '' : `&mute=1&loop=1&playlist=${encodeURIComponent(id)}&controls=0`}`;
function mediaHTML(rar) {
  return `<div class="mtabs" id="mtabs"></div><div class="media ${rar ? 'rar-' + esc(rar) : ''}" id="media"></div>
    <div class="mnote muted" id="mnote"></div><div class="styles" id="styles"></div>`;
}
// fortnite.gg'deki görünüm (dönen karakter, dans, kazma savurma, pet...) detay penceresinin içinde, ilk sekme olarak
async function add360(ids, title) {
  const media = $('media'), tabs = $('mtabs'); if (!media || !tabs) return;
  const r = await api.ggFind(ids).catch(() => null);
  if ($('media') !== media) return;                               // bu arada başka ürün açıldı
  const d = (r && r.ok && r.data) || { search: '' };
  const url = d.id ? 'https://fortnite.gg/cosmetics?id=' + encodeURIComponent(d.id) : 'https://fortnite.gg/cosmetics?search=' + encodeURIComponent(d.search || title);
  if (!tabs.children.length) tabs.innerHTML = `<button data-k="img">Görsel</button>`, tabs.firstChild.onclick = () => { media._touched = true; media._show('img'); };
  const b = document.createElement('button'); b.className = 'b360'; b.dataset.k = 'gg';
  b.textContent = d.id ? '🔄 Hareketli (fortnite.gg)' : '🔎 fortnite.gg\'de ara';
  b.onclick = () => { media._touched = true; media._show('gg', url); };
  tabs.prepend(b);
  if (d.id && !media._touched) media._show('gg', url);          // bulunduysa direkt onu göster
}
function openWeb(url, title, sub) {
  $('ggTitle').textContent = title; $('gg360').querySelector('.muted').textContent = sub || '';
  const box = $('ggBox'); box.innerHTML = '';
  const w = document.createElement(window.IS_MOBILE ? 'iframe' : 'webview');
  w.setAttribute('src', url); if (!window.IS_MOBILE) w.setAttribute('partition', 'persist:fngg');
  box.appendChild(w); $('gg360').classList.remove('hidden');
}
function open360(url, title, isSearch) {
  $('ggTitle').textContent = title + ' · 360°';
  $('gg360').querySelector('.muted').textContent = isSearch ? "fortnite.gg'de arandı · ürüne tıkla" : "fortnite.gg'nin kendi sayfası · karakterin üstüne basınca durur";
  const box = $('ggBox'); box.innerHTML = '';
  const w = document.createElement(window.IS_MOBILE ? 'iframe' : 'webview');
  w.setAttribute('src', url);
  if (!window.IS_MOBILE) w.setAttribute('partition', 'persist:fngg');
  box.appendChild(w); $('gg360').classList.remove('hidden');
}
$('ggClose').onclick = () => { $('gg360').classList.add('hidden'); $('ggBox').innerHTML = ''; };
function setupMedia(img, items, renders) {
  const media = $('media'), tabs = $('mtabs');
  const vids = items.filter(i => i.video);
  const show = (kind, arg) => {
    const key = kind === 'gg' ? 'gg' : kind + (arg ?? '');
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === key));
    if (kind === 'img') media.innerHTML = `<img src="${esc(arg || img)}">`;
    else if (kind === 'gg') { media.innerHTML = ''; const w = document.createElement(window.IS_MOBILE ? 'iframe' : 'webview'); w.className = 'ggview';
      w.setAttribute('src', arg); if (!window.IS_MOBILE) w.setAttribute('partition', 'persist:fngg'); media.appendChild(w); }
    else if (kind === 'small') media.innerHTML = `<div class="smallimg"><img src="${esc(arg)}"><span>Epic bu stil için sadece küçük resim veriyor</span></div>`;
    else media.innerHTML = `<iframe src="${ytSrc(vids[arg].video, kind === 'snd')}" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`;
    media.dataset.vid = vids.length && (kind === 'live' || kind === 'snd') ? vids[arg].video : (vids[0] ? vids[0].video : '');
  };
  media._show = show; media._touched = false;
  const btns = [];
  vids.forEach((v, i) => { btns.push(`<button data-k="live${i}" data-a="live" data-i="${i}">▶ Canlı${vids.length > 1 ? ' · ' + esc(v.name) : ''}</button>`); });
  if (vids.length) btns.push(`<button data-k="snd0" data-a="snd" data-i="0">🔊 Sesli</button>`);
  btns.push(`<button data-k="img" data-a="img">Görsel</button>`);
  tabs.innerHTML = btns.length > 1 ? btns.join('') : '';
  tabs.querySelectorAll('button').forEach(b => b.onclick = () => { media._touched = true; b.dataset.a === 'img' ? show('img') : show(b.dataset.a, Number(b.dataset.i)); });
  if (vids.length) { show('live', 0); $('mnote').innerHTML = 'Tanıtım videosu (Epic). Dansların müziği "Sesli"de. Açılmazsa <a href="#" id="ytOut">YouTube\'da aç</a>.'; $('ytOut').onclick = ev => { ev.preventDefault(); api.open('https://www.youtube.com/watch?v=' + (media.dataset.vid || vids[0].video)); }; }
  else show('img');
  // Stiller: mağazada her stilin büyük görseli varsa onlar, yoksa Epic'in küçük stil ikonları (büyütülmeden)
  const big = (renders || []).length > 1 ? renders : [];
  const withVar = items.filter(i => i.variants && i.variants.length);
  if (!big.length && !withVar.length) return;
  let html = '<h4>Stiller</h4>';
  if (big.length) html += `<div class="srow big">${big.map((u, k) => `<button class="sopt big" data-img="${esc(u)}"><img loading="lazy" src="${esc(u)}"><span>Görünüm ${k + 1}</span></button>`).join('')}</div>`;
  html += withVar.map(i => i.variants.map(v => `
    <div class="sgroup"><div class="muted">${withVar.length > 1 ? esc(i.name) + ' · ' : ''}${esc(v.type || 'Stil')} (${v.options.length})</div>
      <div class="srow">${v.options.map(o => `<button class="sopt" data-small="${esc(o.img)}" title="${esc(o.name)}"><img loading="lazy" src="${esc(o.img)}"><span>${esc(o.name)}</span></button>`).join('')}</div></div>`).join('')).join('');
  $('styles').innerHTML = html;
  $('styles').querySelectorAll('.sopt').forEach(b => b.onclick = () => { media._touched = true;
    if (b.dataset.img) show('img', b.dataset.img); else show('small', b.dataset.small);
    $('styles').querySelectorAll('.sopt').forEach(x => x.classList.toggle('on', x === b)); media.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

// ---- Aynı setten şu an mağazada olanlar (detayın yanında) ----
function setHTML(setKey, setName, skipOfferId) {
  if (!setKey || !shop) return '';
  const others = shop.entries.filter(x => x.offerId !== skipOfferId && x.items.some(i => i.setKey === setKey));
  if (!others.length) return '';
  return `<div class="setbox"><h4>${esc(setName || 'Bu set')} setinden mağazada (${others.length})</h4><div class="setrow">${others.map(x => `
    <button class="setit" data-o="${esc(x.offerId)}" title="${esc(x.name)}"><img loading="lazy" src="${esc(x.img)}"><span>${esc(x.name)}</span><em class="vp">${fmtVP(x.price)}</em></button>`).join('')}</div></div>`;
}
function bindSet() { document.querySelectorAll('.setit').forEach(b => b.onclick = () => { const x = shop.entries.find(e => e.offerId === b.dataset.o); if (x) openDetail(x); }); }

// ---- Detay ----
async function openDetail(e) {
  const m = mainItem(e); const s = seenText(e);
  const vids = e.items.filter(i => i.video);
  const body = $('mBody');
  body.innerHTML = `
    <div class="det">
      <div>
        ${mediaHTML()}
      </div>
      <div>
        <h2>${esc(e.name)}</h2>
        <div class="muted">${esc(e.type)}${m && m.rarity ? ' · ' + esc(m.rarity) : ''}${m && m.set ? ' · ' + esc(m.set) : ''}</div>
        ${m && m.desc && !e.isBundle ? `<div class="desc">${esc(m.desc)}</div>` : ''}
        <div class="kv">
          <b>Fiyat</b><span class="price vp">${fmtVP(e.price)} V-Papel${e.regular > e.price ? `<s>${fmtVP(e.regular)}</s>` : ''}</span>
          ${e.banner ? `<b>Etiket</b><span>${esc(e.banner)}</span>` : ''}
          <b>Mağazada</b><span>${fmtDate(e.inDate)} → ${fmtDate(e.outDate)} <span class="left">(${left(e.outDate)})</span></span>
          <b>Son geliş</b><span id="seenLine">${e.unknownHistory ? 'Bilinmiyor' : e.prev ? `${fmtDate(e.prev)} (${daysAgo(e.prev)} gün önce)` : '<span class="seen new">İlk kez mağazada!</span>'}</span>
          ${!e.unknownHistory ? `<b>Kaç kez geldi</b><span>${e.times || 1}</span>` : ''}
          ${m && m.intro ? `<b>Çıkış</b><span>${esc(m.intro)}</span>` : ''}
          ${m && m.added ? `<b>Oyuna eklendi</b><span>${fmtDate(m.added)}</span>` : ''}
          <b>Hediye edilebilir</b><span>${e.giftable ? 'Evet' : 'Hayır'}</span>
        </div>
        <div class="btns"><button id="mCart" class="primary">${inCart(e.offerId) ? '✓ Sepette (çıkar)' : '🛒 Sepete ekle'}</button>
          ${m && m.kind === 'br' && !e.isBundle ? `<button id="mWatch">${watched(m.id) ? '🔔 Takipte (bırak)' : '🔔 Takip et'}</button>` : ''}</div>
        ${(() => { const si = e.items.find(i => i.setKey); return si ? setHTML(si.setKey, si.setName, e.offerId) : ''; })()}
        ${e.items.length > 1 || e.isBundle ? `<div class="muted">İçindekiler</div><div class="items">${e.items.map((i, k) => `
          <div class="it"><img src="${esc(i.icon || i.img)}" data-k="${k}"><div class="t"><div>${esc(i.name)}</div><div>${esc(i.type || '')}${i.rarity ? ' · ' + esc(i.rarity) : ''}</div></div>
          ${i.kind === 'br' ? `<button data-w="${k}" class="${watched(i.id) ? 'on' : ''}">🔔</button>` : ''}</div>`).join('')}</div>` : ''}
      </div>
    </div>`;
  $('modal').classList.remove('hidden');
  const media = $('media');
  setupMedia(e.img, e.items, e.renders); bindSet(); add360([e.offerId, ...e.items.map(i => i.id)], e.name);
  $('mCart').onclick = async () => { await toggleCart(e); $('mCart').textContent = inCart(e.offerId) ? '✓ Sepette (çıkar)' : '🛒 Sepete ekle'; renderShop(); };
  const mw = $('mWatch'); if (mw) mw.onclick = async () => { await toggleWatch(m); mw.textContent = watched(m.id) ? '🔔 Takipte (bırak)' : '🔔 Takip et'; renderShop(); };
  body.querySelectorAll('[data-w]').forEach(b => b.onclick = async () => { const i = e.items[Number(b.dataset.w)]; await toggleWatch(i); b.classList.toggle('on', watched(i.id)); });
  body.querySelectorAll('.it img').forEach(img => img.onclick = () => { const i = e.items[Number(img.dataset.k)]; media.innerHTML = `<img src="${esc(i.img || i.icon)}">`; });
}
function closeModal() { $('modal').classList.add('hidden'); $('mBody').innerHTML = ''; }   // video da durur
$('mClose').onclick = closeModal;
$('modal').onclick = e => { if (e.target === $('modal')) closeModal(); };
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (!$('gg360').classList.contains('hidden')) $('ggClose').click(); else closeModal(); });

// ---- Sepet ve takip işlemleri ----
// Aynı ürüne iki kere para sayılmasın: aynı ürün mağazada iki ayrı teklif olarak durabilir (ayrı numarayla)
// ya da hem tek başına hem paketin içinde satılabilir. a ve b: { type, ids }. ids[0] = teklifin ana ürünü.
// Dönen: 'same' (aynı ürün), 'aInB' (a, b'nin içinde), 'bInA' (b, a'nın içinde), null (çakışma yok)
// Ortak parçası olan iki FARKLI paket serbest: ikisini birden almak mantıklı olabilir.
function overlap(a, b) {
  const A = a.ids || [], B = b.ids || []; if (!A.length || !B.length) return null;
  const aPack = a.type === 'Paket', bPack = b.type === 'Paket';
  const aIn = A.every(i => B.includes(i)) || (!aPack && B.includes(A[0]));
  const bIn = B.every(i => A.includes(i)) || (!bPack && A.includes(B[0]));
  if (aIn && bIn) return 'same';
  return aIn ? 'aInB' : bIn ? 'bInA' : null;
}
const cartLive = c => new Date(c.outDate) > Date.now() && !!shop && shop.entries.some(e => e.offerId === c.offerId);   // hâlâ mağazada mı
// Eklenmek istenen ürün sepettekilerle çakışıyorsa uyarı yazısı döner, çakışmıyorsa boş
function cartClash(item) {
  const hits = lists.cart.filter(cartLive).map(c => ({ c, o: overlap(item, c) })).filter(h => h.o);
  const same = hits.find(h => h.o === 'same'), pack = hits.find(h => h.o === 'aInB'), inside = hits.filter(h => h.o === 'bInA').map(h => h.c.name);
  if (same) return `⚠️ ${item.name} zaten sepette`;
  if (pack) return `⚠️ ${item.name}, sepetteki “${pack.c.name}” paketinin içinde zaten var. Ayrı almak istersen önce paketi çıkar.`;
  if (inside.length) return `⚠️ Bu paketin içindeki ${inside.join(', ')} zaten sepette. Paketi almak istersen önce ${inside.length > 1 ? 'onları' : 'onu'} çıkar.`;
  return '';
}
async function toggleCart(e) {
  if (!inCart(e.offerId)) {
    const item = { name: e.name, type: e.type, ids: e.items.map(i => i.id) };
    const clash = cartClash(item); if (clash) { toast(clash, true); return; }
    // Aynı ürünün mağazadan çıkmış eski kaydı sepette kaldıysa yenisi onun yerine geçer
    for (const c of lists.cart.filter(c => !cartLive(c) && overlap(item, c) === 'same')) await api.cartRemove(c.offerId);
  }
  const r = inCart(e.offerId) ? await api.cartRemove(e.offerId)
    : await api.cartAdd({ offerId: e.offerId, name: e.name, img: e.img, price: e.price, type: e.type, outDate: e.outDate, ids: e.items.map(i => i.id) });
  if (r.ok) { lists = r.data; renderCounts(); toast(inCart(e.offerId) ? `${e.name} sepete eklendi` : `${e.name} sepetten çıkarıldı`); }
}
async function toggleWatch(i) {
  const r = watched(i.id) ? await api.watchRemove(i.id) : await api.watchAdd({ id: i.id, name: i.name, img: i.icon || i.img, type: i.type });
  if (r.ok) { lists = r.data; renderCounts(); toast(watched(i.id) ? `${i.name} takibe alındı` : `${i.name} takipten çıkarıldı`); }
}
function renderCounts() {
  $('cartCount').textContent = lists.cart.length; const inShop = shop ? lists.watch.filter(w => shop.entries.some(e => e.items.some(i => i.id === w.id))).length : 0;
  $('watchCount').textContent = lists.watch.length;
  $('watchCount').style.background = inShop ? 'var(--green)' : ''; $('watchCount').style.color = inShop ? '#062a12' : '';
  $('watchCount').title = inShop ? `${inShop} tanesi şu an mağazada` : '';
  if (document.activeElement !== $('balanceTop')) $('balanceTop').value = lists.balance || 0;
}

// Mevcut VP: üst çubukta ve sepette aynı değer
async function setBalance(v) {
  const r = await api.balance(v); if (r.ok) { lists = r.data; renderCounts(); if (!$('vCart').classList.contains('hidden')) renderCart(true); }
}
$('balanceTop').addEventListener('change', () => setBalance($('balanceTop').value));

// ---- Sepet ----
// Oyun içi "tam miktar" (Exact Amount) teklifi: eksik VP'yi tam olarak alırsın.
// Mantık (Epic'in Mart 2026 kuralı): altında kalan en büyük paketin fiyatı + kalan VP için her 50 VP'ye sabit ücret;
// ama hiçbir zaman bir üst paketten (küçük bir indirimle) fazla değil. En fazla 4.500 VP.
// TL ücretleri oyunda ölçüldü (29.12.2026, 800 VP paketi ₺230 iken): 50 VP = ₺25,50, tavan indirimi = ₺13
// (200 VP = ₺102, 600 VP = ₺217 tavanlı, 900 VP = 800'lük paket + ₺51 = ₺281). Zam gelirse bu rakamlar
// 800'lük paketin yeni fiyatıyla aynı oranda büyütülür (kesin değil, tahmin). Ayarlardan elle de girilebilir.
const EXACT_MAX = 4500, MEASURED = { p800: 230, rate: 25.5, margin: 13 };
function exactRates() {
  const p800 = packs && packs.items.find(p => p.vp === 800);
  const k = p800 ? p800.price / MEASURED.p800 : 1;
  const ex = lists.exact || {};
  const round = x => Math.round(x * 100) / 100;
  return { rate: ex.rate || round(MEASURED.rate * k), margin: ex.margin != null ? ex.margin : round(MEASURED.margin * k),
    guessed: !ex.rate && Math.abs(k - 1) > 0.001 };   // fiyat ölçülenle aynıysa kesin, zam olduysa tahmini
}
function exactCost(n) {          // n: 50'nin katı, 1..4500
  const r = exactRates(); if (!r.rate || n <= 0 || n > EXACT_MAX) return null;
  const sorted = packs.items.slice().sort((a, b) => a.vp - b.vp);
  const under = sorted.filter(p => p.vp <= n).pop(), over = sorted.find(p => p.vp > n);
  if (under && under.vp === n) return { cost: under.price, base: under, rest: 0 };
  let cost = (under ? under.price : 0) + Math.ceil((n - (under ? under.vp : 0)) / 50) * r.rate, capped = false;
  if (over && over.price - r.margin < cost) { cost = over.price - r.margin; capped = true; }
  return { cost, base: under || null, rest: n - (under ? under.vp : 0), capped };
}
// Eksik VP için en ucuz yol: sadece paketler ya da paketler + tam miktar (aynı paketten birkaç tane dahil)
// packsOnly: PlayStation'da tam miktar teklifi yok, sadece paketlerle hesaplanır
function cheapest(need, packsOnly) {
  const src = packsOnly ? psPacks : packs;
  if (!src || !src.items.length || need <= 0) return null;
  const U = 50, N = Math.ceil(need / U), items = src.items.map(p => ({ u: Math.round(p.vp / U), p }));
  const maxU = N + Math.max(...items.map(i => i.u));
  const cost = new Array(maxU + 1).fill(Infinity), pick = new Array(maxU + 1).fill(-1); cost[0] = 0;
  for (let v = 1; v <= maxU; v++) items.forEach((it, k) => { if (it.u <= v && cost[v - it.u] + it.p.price < cost[v]) { cost[v] = cost[v - it.u] + it.p.price; pick[v] = k; } });
  const usedOf = v => { const u = {}; for (let x = v; x > 0; x -= items[pick[x]].u) { const vp = items[pick[x]].p.vp; u[vp] = (u[vp] || 0) + 1; } return u; };
  let best = null;
  for (let v = N; v <= maxU; v++) if (cost[v] < Infinity && (!best || cost[v] < best.total)) best = { total: cost[v], vp: v * U, packsVP: v };
  if (!packsOnly) for (let v = N - 1; v >= 0; v--) {   // v kadarını paketle, kalanını tam miktarla (eşitlikte büyük paket tercih edilir)
    if (cost[v] === Infinity) continue;
    const ex = exactCost((N - v) * U); if (!ex) continue;
    const t = cost[v] + ex.cost;
    if (!best || t < best.total - 0.001) best = { total: t, vp: N * U, packsVP: v, exact: ex, exactVP: (N - v) * U };
  }
  if (!best) return null;
  best.used = usedOf(best.packsVP);
  return best;
}
function renderCart(keepFocus) {
  const box = $('cartList'); const live = new Set(shop ? shop.entries.map(e => e.offerId) : []);
  box.innerHTML = lists.cart.length ? '' : '<div class="msg">Sepet boş. Mağazada beğendiklerinin üstündeki 🛒 tuşuna bas.</div>';
  for (const c of lists.cart) {
    const ok = live.has(c.offerId) && new Date(c.outDate) > Date.now();
    // Eski sürümden kalma sepette hem paket hem içindeki ürün varsa satırda uyarı çıkar
    const dup = ok && lists.cart.find(x => x !== c && cartLive(x) && ['same', 'aInB'].includes(overlap(c, x)));
    const row = document.createElement('div'); row.className = 'crow';
    row.innerHTML = `<img src="${esc(c.img)}"><div class="t"><div class="n">${esc(c.name)}</div>
      <div class="s ${ok ? '' : 'bad'}">${esc(c.type || '')} · ${ok ? left(c.outDate) : 'Mağazadan çıktı (toplama katılmaz)'}</div>
      ${dup ? `<div class="s bad">⚠️ ${dup.type === 'Paket' ? `Sepetteki “${esc(dup.name)}” içinde zaten var` : 'Bu ürün sepette iki tane'}, iki kere sayılıyor. Birini çıkar.</div>` : ''}</div>
      <span class="price vp">${fmtVP(c.price)}</span><button class="ghost small">✕</button>`;
    row.querySelector('button').onclick = async () => { const r = await api.cartRemove(c.offerId); if (r.ok) { lists = r.data; renderCounts(); renderCart(); renderShop(); } };
    row.querySelector('img').onclick = () => { const e = shop && shop.entries.find(x => x.offerId === c.offerId); if (e) openDetail(e); };
    box.appendChild(row);
  }
  const total = lists.cart.filter(c => live.has(c.offerId) && new Date(c.outDate) > Date.now()).reduce((s, c) => s + c.price, 0);
  const bal = lists.balance || 0, need = Math.max(0, total - bal);
  // Epic (PC/telefon): iade + tam miktar var. PS5: ikisi de yok, fiyatlar PlayStation mağazasından
  const ps = lists.buyFrom === 'ps', pct = lists.rewardPct ?? 20;
  const best = cheapest(need, ps), epicBest = ps ? cheapest(need) : null;
  const saving = best && epicBest ? best.total - epicBest.total * (1 - pct / 100) : 0;   // Epic'ten alsa ne kadar ucuza gelirdi
  const src = ps ? psPacks : packs;
  const sum = $('cartSum');
  const focused = keepFocus && document.activeElement && document.activeElement.id === 'balanceCart';
  sum.innerHTML = `
    <div class="line"><span>Sepet toplamı</span><span class="big vp">${fmtVP(total)}</span></div>
    <div class="line"><span>Mevcut VP</span><input id="balanceCart" type="number" min="0" step="100" value="${bal}"></div>
    <div class="buyfrom"><span>VP'yi nereden alıyorsun?</span><div class="bf">
      <button data-bf="epic" class="${ps ? '' : 'on'}">PC / Telefon</button><button data-bf="ps" class="${ps ? 'on' : ''}">PS5</button></div></div>
    <hr>
    <div class="line"><span>Eksik VP</span><span class="big vp">${fmtVP(need)}</span></div>
    ${need === 0 ? `<div class="tl">${total ? 'VP\'n yetiyor 🎉' : ''}</div>${total ? `<div class="muted">Alışverişten sonra ${fmtVP(bal - total)} VP kalır.</div>` : ''}` : best ? `
      ${ps ? `<div class="line"><span>Son tutar</span><span class="tl">${fmtTL(best.total)}</span></div>
      <div class="muted">PS5'te Epic iadesi yok.</div>
      ${saving > 0.5 ? `<div class="tip">💡 Aynı Epic hesabıyla PC'den ya da telefondan alsan iadeyle <b>${fmtTL(saving)}</b> ucuza gelirdi. Aldığın VP'yi PS5'te de harcayabilirsin.</div>` : ''}`
      : `<div class="line"><span>Tutar</span><span class="big">${fmtTL(best.total)}</span></div>
      <div class="line"><span>İade (%${fmtVP(pct)} Epic Ödülleri)</span><span class="refund">−${fmtTL(best.total * pct / 100)}</span></div>
      <div class="line"><span>Son tutar</span><span class="tl">${fmtTL(best.total * (1 - pct / 100))}</span></div>`}
      <hr><div class="muted">Nasıl alınır:</div>
      <div class="combo">${Object.entries(best.used).sort((a, b) => b[0] - a[0]).map(([vp, n]) => { const p = src.items.find(x => x.vp === Number(vp)); return `<div class="line"><span>${n} × ${fmtVP(vp)} VP paketi</span><span>${fmtTL(p.price * n)}</span></div>`; }).join('')}
        ${best.exact ? `<div class="line"><span>Üstünü tamamlama: ${fmtVP(best.exactVP)} VP (oyun içi tam miktar)</span><span>${fmtTL(best.exact.cost)}${exactRates().guessed ? '*' : ''}</span></div>` : ''}</div>
      <div class="muted">${ps ? "Paketler ve aynı paketten birkaç tane denendi, bu en ucuzu. Oyun içi tam miktar teklifi PS5'te yok." : 'Paketler, aynı paketten birkaç tane ve oyun içi tam miktar teklifi denendi, bu en ucuzu.'}</div>
      ${best.vp > need ? `<div class="muted">Alışverişten sonra ${fmtVP(best.vp - need)} VP artar.</div>` : ''}
      ${best.exact && exactRates().guessed ? '<div class="muted">* Zamdan sonra tam miktar ücreti orantılı tahmin edildi. Oyundaki yeni rakamı "VP fiyatları" sekmesinden girebilirsin.</div>' : ''}
` : '<div class="muted">VP fiyatları alınamadı.</div>'}
    ${src ? `<div class="muted">Fiyatlar: ${new Date(src.at).toLocaleString('tr-TR')} itibarıyla ${ps ? 'PlayStation mağazası' : 'Epic Games Store'}</div>` : ''}`;
  sum.querySelectorAll('[data-bf]').forEach(b => b.onclick = async () => { const r = await api.buyFrom(b.dataset.bf); if (r.ok) { lists = r.data; renderCart(); } });
  const bi = $('balanceCart');
  bi.addEventListener('change', () => setBalance(bi.value));
  if (focused) bi.focus();
}
$('cartClear').onclick = async () => { if (!lists.cart.length || !confirm('Sepet boşaltılsın mı?')) return; const r = await api.cartClear(); if (r.ok) { lists = r.data; renderCounts(); renderCart(); renderShop(); } };

// ---- Takip ----
function renderWatch() {
  const box = $('watchList'); box.innerHTML = '';
  if (!lists.watch.length) box.innerHTML = '<div class="msg">Takip listen boş. Mağazada 🔔 tuşuna bas ya da yukarıdan ara.</div>';
  const inS = w => shop && shop.entries.some(x => x.items.some(i => i.id === w.id));
  for (const w of lists.watch.slice().sort((a, b) => inS(b) - inS(a))) {
    const e = shop && shop.entries.find(x => x.items.some(i => i.id === w.id));
    const el = document.createElement('div'); el.className = 'wcard';
    el.innerHTML = `<img src="${esc(w.img)}"><div class="info"><div class="name"><b>${esc(w.name)}</b></div><div class="muted">${esc(w.type || '')}</div>
      <div class="st ${e ? 'in' : ''}">${e ? `Şu an mağazada! ${fmtVP(e.price)} VP · ${left(e.outDate)}` : 'Son geliş: bakılıyor…'}</div><button class="ghost">Takipten çıkar</button></div>`;
    el.querySelector('button').onclick = async () => { const r = await api.watchRemove(w.id); if (r.ok) { lists = r.data; renderCounts(); renderWatch(); renderShop(); } };
    if (e) el.querySelector('img').onclick = () => openDetail(e);
    else api.history(w.id).then(r => {
      const d = r.ok && r.data && r.data.dates; const st = el.querySelector('.st');
      st.textContent = d && d.length ? `Son geliş: ${fmtDate(d[d.length - 1])} (${daysAgo(d[d.length - 1])} gün önce)` : 'Mağazaya hiç gelmemiş ya da bilinmiyor';
    });
    box.appendChild(el);
  }
}
let wt = null;
$('wq').oninput = () => {
  clearTimeout(wt); const q = $('wq').value.trim();
  if (q.length < 3) { $('wResults').innerHTML = ''; return; }
  wt = setTimeout(async () => {
    const r = await api.search(q); if (!r.ok || $('wq').value.trim() !== q) return;
    $('wResults').innerHTML = r.data.length ? '' : '<div class="muted">Sonuç yok.</div>';
    for (const c of r.data) {
      const el = document.createElement('div'); el.className = 'wcard';
      el.innerHTML = `<img src="${esc(c.img)}"><div class="info"><b>${esc(c.name)}</b><div class="muted">${esc(c.type || '')}</div><button class="${watched(c.id) ? '' : 'primary'}">${watched(c.id) ? 'Takipte' : '🔔 Takibe al'}</button></div>`;
      el.querySelector('button').onclick = async () => { if (!watched(c.id)) { await toggleWatch({ id: c.id, name: c.name, icon: c.img, type: c.type }); el.querySelector('button').textContent = 'Takipte'; el.querySelector('button').className = ''; renderWatch(); } };
      $('wResults').appendChild(el);
    }
  }, 400);
};

// ---- VP fiyatları ----
async function loadPacks(force) {
  // İkisi ayrı ayrı gelir: biri takılırsa öbürü beklemesin
  const show = () => { if (!$('vPacks').classList.contains('hidden')) renderPacks(); if (!$('vCart').classList.contains('hidden')) renderCart(true); };
  await Promise.all([api.packs(force).then(r => { if (r.ok) { packs = r.data; show(); } }), api.psPacks(force).then(r => { if (r.ok) { psPacks = r.data; show(); } })]);
}
function renderPacks() {
  const box = $('packsBox');
  if (!packs) { box.innerHTML = '<div class="msg">Fiyatlar alınamadı. İnternetini kontrol edip ⟳ tuşuna bas.</div>'; return; }
  const prev = packs.prev ? Object.fromEntries(packs.prev.map(p => [p.vp, p.price])) : {};
  const cell = p => p ? `<b>${fmtTL(p.price)}</b><small>100 VP: ${fmtTL(p.price / p.vp * 100)}</small>` : '—';
  const at = (src, vp) => src && src.items.find(p => p.vp === vp);
  const vps = [...new Set([...packs.items, ...(psPacks ? psPacks.items : [])].map(p => p.vp))].sort((a, b) => a - b);
  const psOld = psPacks && Date.now() - psPacks.at > 24 * 3600e3;   // bir gündür yenilenemediyse uyar
  box.innerHTML = `<table class="ptable"><tr><th>Paket</th><th>PC / Telefon (Epic)</th><th>PS5</th>${packs.prev ? '<th>Önceki (Epic)</th>' : ''}</tr>
    ${vps.map(vp => { const p = at(packs, vp) || { vp }; return `<tr><td class="vp">${fmtVP(vp)} V-Papel</td><td>${cell(at(packs, vp))}</td><td>${cell(at(psPacks, vp))}</td>
      ${packs.prev ? `<td>${prev[p.vp] && p.price && prev[p.vp] !== p.price ? `${fmtTL(prev[p.vp])} (${p.price > prev[p.vp] ? '+' : ''}${Math.round((p.price / prev[p.vp] - 1) * 100)}%)` : '—'}</td>` : ''}</tr>`; }).join('')}</table>
    ${packs.changedAt ? `<div class="change">Fiyatlar ${new Date(packs.changedAt).toLocaleDateString('tr-TR')} tarihinde değişti.</div>` : ''}
    <p class="muted">Son kontrol: Epic ${new Date(packs.at).toLocaleString('tr-TR')}${psPacks ? ` · PS5 ${new Date(psPacks.at).toLocaleString('tr-TR')}${psOld ? ' (PlayStation mağazası şu an okunamıyor, son bilinen fiyatlar)' : ''}` : ''} · Fiyatlar 6 saatte bir kendiliğinden kontrol edilir.</p>
    <h3>Epic Ödülleri iadesi</h3>
    <div class="exset"><label>İade oranı % <input id="rwPct" type="number" min="0" max="100" step="1" value="${lists.rewardPct ?? 20}"></label><button id="rwSave" class="primary small">Kaydet</button></div>
    <p class="muted">Epic'in ödeme sistemiyle yapılan V-Papel alımlarında Epic hesabına geri gelen bakiye (29.12.2026 itibarıyla %20). Epic değiştirirse buradan düzelt.</p>
    <h3>Oyun içi tam miktar (üstünü tamamlama)</h3>
    <p class="muted">Şu an kullanılan: 50 VP = ${fmtTL(exactRates().rate)}, tavan indirimi = ${fmtTL(exactRates().margin)} (oyunda ölçüldü${exactRates().guessed ? ', zamdan sonra orantılı tahmin' : ''}).
      Epic bu ücreti değiştirirse oyundaki yeni rakamı buraya yaz; boş bırakırsan ölçülen değer kullanılır.</p>
    <div class="exset">
      <label>Her 50 VP için ₺ <input id="exRate" type="number" step="0.01" min="0" value="${lists.exact && lists.exact.rate || ''}" placeholder="ölçülen"></label>
      <label>Tavan indirimi ₺ <input id="exMargin" type="number" step="0.01" min="0" value="${lists.exact && lists.exact.margin != null ? lists.exact.margin : ''}" placeholder="ölçülen"></label>
      <button id="exSave" class="primary small">Kaydet</button>
    </div>
    <p class="muted">Tavan indirimi: tam miktar fiyatı bir üst paketin fiyatını geçemez, ondan bu kadar ucuz olur (Amerika'da 0,50$).</p>`;
  $('rwSave').onclick = async () => { const r = await api.reward($('rwPct').value); if (r.ok) { lists = r.data; renderPacks(); toast('Kaydedildi'); } };
  $('exSave').onclick = async () => { const r = await api.exact({ rate: $('exRate').value, margin: $('exMargin').value }); if (r.ok) { lists = r.data; renderPacks(); toast('Kaydedildi'); } };
}
setInterval(() => loadPacks(false), 60 * 60e3);

// ---- Tek bir kozmetiğin kartı ve detayı (Kozmetikler / Sızıntılar) ----
const shopEntryOf = id => shop && shop.entries.find(e => e.items.some(i => i.id === id));
function cosCard(c, badge) {
  const el = document.createElement('div'); el.className = 'card rar-' + (c.rarityKey || 'common');
  el.innerHTML = `<div class="pic">${c.icon ? `<img loading="lazy" src="${esc(c.icon)}">` : ''}${badge || ''}
      <div class="acts"><button class="w ${watched(c.id) ? 'on' : ''}" title="Takip et">🔔</button></div>${c.video ? '<span class="vid">▶ video</span>' : ''}</div>
    <div class="info"><div class="name">${esc(c.name)}</div><div class="type">${esc(c.type || '')}${c.rarity ? ' · ' + esc(c.rarity) : ''}</div></div>`;
  el.onclick = () => openCos(c);
  el.querySelector('.w').onclick = ev => { ev.stopPropagation(); toggleWatch(c).then(() => ev.target.classList.toggle('on', watched(c.id))); };
  return el;
}
async function openCos(c) {
  const e = shopEntryOf(c.id);
  if (e) return openDetail(e);           // şu an mağazadaysa mağaza detayını göster (fiyatıyla)
  $('mBody').innerHTML = `
    <div class="det">
      <div>
        ${mediaHTML(c.rarityKey || 'common')}
      </div>
      <div>
        <h2>${esc(c.name)}</h2>
        <div class="muted">${esc(c.type || '')}${c.rarity ? ' · ' + esc(c.rarity) : ''}${c.set ? ' · ' + esc(c.set) : ''}</div>
        ${c.desc ? `<div class="desc">${esc(c.desc)}</div>` : ''}
        <div class="kv">
          <b>Mağazada</b><span>Şu an mağazada değil</span>
          <b>Son geliş</b><span id="cLast">bakılıyor…</span>
          <b>Kaç kez geldi</b><span id="cTimes">…</span>
          ${c.intro ? `<b>Çıkış</b><span>${esc(c.intro)}</span>` : ''}
          ${c.added ? `<b>Oyuna eklendi</b><span>${fmtDate(c.added)}</span>` : ''}
        </div>
        <div class="btns"><button id="cWatch" class="primary">${watched(c.id) ? '🔔 Takipte (bırak)' : '🔔 Takip et'}</button></div>
        ${setHTML(c.setKey, c.setName, null)}
      </div>
    </div>`;
  $('modal').classList.remove('hidden');
  setupMedia(c.img || c.icon, [c]); bindSet(); add360([c.id], c.name);
  $('cWatch').onclick = async () => { await toggleWatch(c); $('cWatch').textContent = watched(c.id) ? '🔔 Takipte (bırak)' : '🔔 Takip et'; };
  const r = await api.history(c.id);
  const d = r.ok && r.data && r.data.dates || [];
  if (!$('cLast')) return;
  if (!d.length) { $('cLast').textContent = 'Mağazaya hiç gelmemiş (savaş bileti, görev ya da etkinlik ödülü olabilir)'; $('cTimes').textContent = '0'; return; }
  const ls = lastSeenLocal(d);
  $('cLast').textContent = `${fmtDate(d[d.length - 1])} (${daysAgo(d[d.length - 1])} gün önce)`; $('cTimes').textContent = ls;
}
function lastSeenLocal(dates) {   // ardışık günler tek geliş sayılır
  let times = 0, last = null;
  for (const d of dates) { if (!last || (new Date(d) - new Date(last)) > 86400e3 * 1.5) times++; last = d; }
  return times;
}

// ---- Kozmetikler ----
let cos = null, cosShown = 0, cosFiltered = [], cosNew = new Set(), cosAt = 0;
const RAR_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];
async function loadCos(force) {
  if (cos && !force && Date.now() - cosAt < 60 * 60e3) return;   // saatte bir yeni güncelleme var mı bakılır
  const r = await api.cosmetics(false);
  if (!r.ok) { if (!cos) $('cosMsg').textContent = 'Kozmetikler alınamadı: ' + r.error; return; }
  if (cos && r.data.at === cosAt) return;                          // değişiklik yok
  cos = r.data.items; cosAt = r.data.at; cosNew = new Set(r.data.newIds);
  const types = [...new Set(cos.map(c => c.type).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const rars = [...new Set(cos.map(c => c.rarity).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  $('cType').innerHTML = '<option value="">Tüm türler</option>' + types.map(t => `<option>${esc(t)}</option>`).join('');
  $('cRarity').innerHTML = '<option value="">Tüm nadirlikler</option>' + rars.map(t => `<option>${esc(t)}</option>`).join('');
  renderCos();
}
function renderCos() {
  if (!cos) return;
  const q = $('cq').value.trim().toLocaleLowerCase('tr'), type = $('cType').value, rar = $('cRarity').value, sort = $('cSort').value;
  const onlyNew = $('cNew').checked;
  cosFiltered = cos.filter(c => (!onlyNew || cosNew.has(c.id)) && (!type || c.type === type) && (!rar || c.rarity === rar) && (!q || (c.name || '').toLocaleLowerCase('tr').includes(q)));
  const f = { new: (a, b) => (b.added || '').localeCompare(a.added || ''), old: (a, b) => (a.added || '').localeCompare(b.added || ''), name: (a, b) => (a.name || '').localeCompare(b.name || '', 'tr') }[sort];
  cosFiltered.sort(f);
  $('cosList').innerHTML = ''; cosShown = 0;
  $('cInfo').textContent = `${cosFiltered.length.toLocaleString('tr-TR')} kozmetik`;
  $('cosMsg').classList.toggle('hidden', !!cosFiltered.length); $('cosMsg').textContent = 'Sonuç yok.';
  moreCos();
}
function moreCos() {          // 17 bin kartı birden çizmemek için 120'şer gösterilir
  const frag = document.createDocumentFragment();
  cosFiltered.slice(cosShown, cosShown + 120).forEach(c => frag.appendChild(cosCard(c, shopEntryOf(c.id) ? '<span class="badge in">Mağazada</span>' : cosNew.has(c.id) ? '<span class="badge new">Yeni</span>' : '')));
  cosShown += 120; $('cosList').appendChild(frag);
}
// Sayfa kaydırması yan menünün yanındaki içerik alanında oluyor
// (telefonda ise bütün sayfa kayar)
const mainEl = document.querySelector('.main');
function onScroll() {
  const el = mainEl.scrollHeight > mainEl.clientHeight + 5 ? mainEl : document.scrollingElement;
  if (!$('vCos').classList.contains('hidden') && cosShown < cosFiltered.length && el.scrollTop + el.clientHeight > el.scrollHeight - 1200) moreCos();
}
mainEl.addEventListener('scroll', onScroll); addEventListener('scroll', onScroll);
let ct = null;
$('cq').oninput = () => { clearTimeout(ct); ct = setTimeout(renderCos, 250); };
['cType', 'cRarity', 'cSort', 'cNew'].forEach(id => $(id).onchange = renderCos);

// ---- Sızıntılar (son güncellemeyle oyuna eklenen kozmetikler) ----
let leaks = null;
async function loadLeaks() {
  if (leaks) return renderLeaks();
  const r = await api.leaks();
  if (!r.ok) { $('leakMsg').textContent = 'Alınamadı: ' + r.error; return; }
  leaks = r.data;
  const ver = (leaks.build || '').match(/Release-([\d.]+)/);
  $('leakInfo').textContent = `${ver ? 'Güncelleme ' + ver[1] + ' · ' : ''}${fmtDate(leaks.date)} · ${leaks.items.length} yeni kozmetik`;
  const types = [...new Set(leaks.items.map(c => c.type).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  $('lType').innerHTML = '<option value="">Tüm türler</option>' + types.map(t => `<option>${esc(t)}</option>`).join('');
  renderLeaks();
}
function renderLeaks() {
  if (!leaks) return;
  const type = $('lType').value, only = $('lOnly').checked;
  const list = leaks.items.filter(c => (!type || c.type === type) && (!only || (!c.seen && !shopEntryOf(c.id))));
  const box = $('leakList'); box.innerHTML = '';
  $('leakMsg').classList.toggle('hidden', !!list.length); $('leakMsg').textContent = 'Bu filtreyle bir şey yok.';
  // Setlerine göre gruplu (aynı karakterin kostüm + sırt süsü + kazması bir arada)
  const groups = new Map();
  for (const c of list) { const k = c.set || 'Setsiz'; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  for (const [name, cs] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const sec = document.createElement('div'); sec.className = 'section';
    sec.innerHTML = `<h3>${esc(name.replace(/ setinin bir parçası\.?$/, ''))}</h3>`;
    const g = document.createElement('div'); g.className = 'grid';
    cs.forEach(c => g.appendChild(cosCard(c, shopEntryOf(c.id) ? '<span class="badge in">Mağazada</span>' : c.seen ? '' : '<span class="badge no">Çıkmadı</span>')));
    sec.appendChild(g); box.appendChild(sec);
  }
}
$('lType').onchange = renderLeaks; $('lOnly').onchange = renderLeaks;

// ---- Bedava ve Sızıntılar: fortnite.gg sayfası uygulamanın içinde ----
// Sayfa her açılışta fortnite.gg'den yeniden yüklenir, yani orada yenilik varsa burada da aynısı görünür.
// Sekme açık dururken de 30 dakikada bir kendiliğinden yenilenir.
// Bilgisayarda Electron'un <webview>'u, telefonda normal <iframe> kullanılır
function ggView(box, url) {
  let w = box.querySelector('webview, iframe');
  if (!w) {
    w = document.createElement(window.IS_MOBILE ? 'iframe' : 'webview');
    w.setAttribute('src', url); if (!window.IS_MOBILE) w.setAttribute('partition', 'persist:fngg');
    box.appendChild(w); w.dataset.at = Date.now();
  } else if (Date.now() - Number(w.dataset.at) > 30 * 60e3) ggReload(box);
}
function ggReload(box) {
  const w = box.querySelector('webview, iframe'); if (!w) return;
  if (w.tagName === 'IFRAME') w.src = w.src; else w.reload();
  w.dataset.at = Date.now();
}
const loadFree = () => ggView($('freeBox'), 'https://fortnite.gg/free-cosmetics');
const loadGGLeaks = () => ggView($('leakBox'), 'https://fortnite.gg/leaks');
$('freeReload').onclick = () => ggReload($('freeBox'));
$('leakReload').onclick = () => {
  if (!$('leakGG').classList.contains('hidden')) ggReload($('leakBox'));
  else { leaks = null; loadLeaks(); }
};
$('lModeGG').onclick = () => { $('lModeGG').classList.add('on'); $('lModeTR').classList.remove('on'); $('leakGG').classList.remove('hidden'); $('leakTR').classList.add('hidden'); loadGGLeaks(); };
$('lModeTR').onclick = () => { $('lModeTR').classList.add('on'); $('lModeGG').classList.remove('on'); $('leakTR').classList.remove('hidden'); $('leakGG').classList.add('hidden'); loadLeaks(); };
setInterval(() => { if (!$('vFree').classList.contains('hidden')) loadFree(); if (!$('vLeaks').classList.contains('hidden') && !$('leakGG').classList.contains('hidden')) loadGGLeaks(); }, 5 * 60e3);

// ---- Claude ile kontrol et ----
$('claudeBtn').onclick = async () => {
  if (!confirm('Uygulamanın durumu kontrol edilip Claude\'da hazır bir mesajla yeni sohbet açılacak. Sen sadece gönder\'e basacaksın. Devam edilsin mi?')) return;
  $('claudeBtn').disabled = true; toast('Kontrol ediliyor…');
  const r = await api.diagnose(); $('claudeBtn').disabled = false;
  if (r.ok) toast(window.IS_MOBILE ? 'Claude açılıyor. Mesaj panoya da kopyalandı, gerekirse yapıştır.' : 'Claude uygulaması açılıyor: klasör onayını ver, sonra gönder\'e bas.'); else toast('Kontrol yapılamadı: ' + r.error, true);
};

// ---- Otomatik güncelleme ----
async function checkUpdate(manual) {
  const r = await api.updateCheck();
  if (manual) { if (!r.ok) toast('Bakılamadı: ' + r.error, true); else if (!r.data) toast('Güncelsin, yeni sürüm yok'); }
  if (!r.ok || !r.data) return;
  const u = r.data;
  $('updBar').querySelector('.updtxt').innerHTML = `<b>Yeni sürüm hazır: ${esc(u.version)}</b>${u.notes.length ? '<ul>' + u.notes.map(n => `<li>${esc(n)}</li>`).join('') + '</ul>' : ''}`;
  $('updBar').classList.remove('hidden');
}
api.version().then(r => { if (r.ok) $('verTxt').textContent = 'Sürüm ' + r.data; });
$('updCheckBtn').onclick = async () => {
  const b = $('updCheckBtn'); b.disabled = true; $('verTxt').dataset.t = $('verTxt').textContent; $('verTxt').textContent = 'Bakılıyor…';
  await checkUpdate(true).catch(() => {}); lastUpd = Date.now();
  $('verTxt').textContent = $('verTxt').dataset.t; b.disabled = false;
};
$('updX').onclick = () => $('updBar').classList.add('hidden');
$('updBtn').onclick = async () => {
  $('updBtn').disabled = true; $('updBtn').textContent = window.IS_MOBILE ? 'Açılıyor…' : 'İndiriliyor…';
  const r = await api.updateInstall();
  if (!r.ok) { toast('Güncellenemedi: ' + r.error, true); $('updBtn').disabled = false; $('updBtn').textContent = 'Güncelle'; return; }
  if (window.IS_MOBILE) { toast('İnen dosyayı açıp "Yükle"ye bas. Verilerin silinmez.'); $('updBtn').disabled = false; $('updBtn').textContent = 'Tekrar indir'; }
  else toast('Güncellendi, uygulama yeniden başlıyor…');
};
// Uygulama açıkken de yeni sürümü yakalamak için: açılışta, 10 dakikada bir ve pencereye geri dönünce bakar
let lastUpd = 0;
const updTick = () => { if (Date.now() - lastUpd < 60e3 || !$('updBar').classList.contains('hidden')) return; lastUpd = Date.now(); checkUpdate().catch(() => {}); };
setTimeout(updTick, 3000); setInterval(updTick, 10 * 60e3);
addEventListener('focus', updTick); document.addEventListener('visibilitychange', () => { if (!document.hidden) updTick(); });

// ---- Başlangıç ----
(async () => {
  const l = await api.lists(); if (l.ok) lists = l.data;
  renderCounts();
  loadPacks(false);
  await loadShop(false);
})();
