// Uygulamanın kayıtları (bilgisayarda kalır): sepet, takip listesi, ayarlar, önbellek
const { app } = require('electron');
const fs = require('fs');
const path = require('path');

const file = () => path.join(app.getPath('userData'), 'veri.json');
const defaults = {
  cart: [],          // { offerId, name, img, price, outDate, ids:[kozmetik id'leri] }
  watch: [],         // { id, name, img, type } — kozmetik id'si; mağazaya gelince bildirim
  notified: {},      // "kozmetikId:mağazaTarihi" -> true (aynı gün iki kez bildirim gitmesin)
  balance: 0,        // elimdeki V-Papel (sepet hesabında düşülür)
  rewardPct: 20,     // Epic Ödülleri iadesi (%): Epic ödeme sistemiyle VP alımlarında
  buyFrom: 'epic',   // VP nereden alınıyor: 'epic' (PC/telefon, iade var) ya da 'ps' (PlayStation mağazası, iade ve tam miktar yok)
  exact: { rate: null, margin: null },   // oyun içi "tam miktar" ücreti: her 50 VP kaç TL, tavan indirimi kaç TL (boş = tahmin)
  packs: null,       // { at, items:[{vp, price}], prev:[...] } — son VP paket fiyatları
  psPacks: null,     // { at, items:[{vp, price}] } — PlayStation mağazasındaki VP fiyatları
  shop: null,        // { hash, at, entries }
  history: {}        // kozmetikId -> [tarih, ...] (mağaza geçmişi önbelleği)
};
let data = null;
function load() {
  if (data) return data;
  try { data = Object.assign(JSON.parse(JSON.stringify(defaults)), JSON.parse(fs.readFileSync(file(), 'utf8'))); }
  catch (e) { data = JSON.parse(JSON.stringify(defaults)); }
  return data;
}
let t = null;
function save() { clearTimeout(t); t = setTimeout(saveNow, 1500); }
function saveNow() { clearTimeout(t); try { fs.mkdirSync(path.dirname(file()), { recursive: true }); fs.writeFileSync(file(), JSON.stringify(data)); } catch (e) {} }
module.exports = { load, save, saveNow };
