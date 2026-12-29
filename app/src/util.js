// Ortak yardımcılar: ağ istekleri, kayıt (log), bekleme
const { net, app } = require('electron');
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

function logFile() { return path.join(app.getPath('userData'), 'log.txt'); }

function log(...parts) {
  const line = new Date().toISOString() + ' ' + parts.map(p => typeof p === 'string' ? p : JSON.stringify(p)).join(' ');
  try {
    const f = logFile();
    if (fs.existsSync(f) && fs.statSync(f).size > 2_000_000) fs.renameSync(f, f + '.old');
    fs.appendFileSync(f, line + '\n');
  } catch (e) {}
  console.log(line);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, opts = {}) {
  const res = await net.fetch(url, {
    method: opts.method || 'GET',
    headers: Object.assign({ 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8' }, opts.headers || {}),
    body: opts.body
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 120)}`);
  return opts.text ? res.text() : res.json();
}

// Aynı anda en fazla n iş çalıştırır
async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = null; log('pool hata', e.message); } }
  }));
  return out;
}

// İsimleri karşılaştırmak için sadeleştirir (Deluxe, ™ vb. atılır)
function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[™®©:’'"!?.,\-–—_()\[\]]/g, ' ')
    .replace(/\b(the|edition|standard|deluxe|definitive|remastered|game of the year|goty|pc|windows|for)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function money(v, cur) {
  if (v == null || isNaN(v)) return '';
  if (v === 0) return 'Bedava';
  const sym = { USD: '$', TRY: '₺', EUR: '€' }[cur] || (cur ? cur + ' ' : '');
  return sym === '₺' ? v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺' : sym + v.toFixed(2);
}

// Dolar/TL kuru (fiyatları karşılaştırmak için), 12 saat saklanır
let rateCache = null;
async function usdTry() {
  if (rateCache && Date.now() - rateCache.at < 12 * 3600e3) return rateCache.v;
  for (const u of ['https://api.frankfurter.app/latest?from=USD&to=TRY', 'https://open.er-api.com/v6/latest/USD']) {
    try { const j = await get(u); const v = (j.rates && (j.rates.TRY)); if (v) { rateCache = { at: Date.now(), v }; return v; } } catch (e) { log('kur alınamadı', u, e.message); }
  }
  return rateCache ? rateCache.v : null;
}

module.exports = { usdTry, get, log, logFile, sleep, pool, norm, money, UA };
