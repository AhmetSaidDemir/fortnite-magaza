# Fortnite Mağaza

Ahmet'in kişisel Fortnite eşya mağazası uygulaması (Windows + Android). Günlük mağaza, ürün detayı ve videosu,
"en son ne zaman geldi", sepet (VP + TL, oyun içi tam miktar ve %20 Epic Ödülleri iadesiyle), takip listesi,
bütün kozmetikler, sızıntılar ve bedava kozmetikler (fortnite.gg), güncel V-Papel fiyatları.

Veri kaynakları: fortnite-api.com (mağaza, kozmetikler, mağaza geçmişi), Epic Games Store GraphQL (TL paket fiyatları), fortnite.gg (Bedava ve Sızıntılar sayfaları).

## Klasörler
| Klasör | İçerik |
|---|---|
| `app/` | Bilgisayar uygulaması (Electron). `bootstrap.js` → indirilmiş güncelleme varsa onu, yoksa bunu çalıştırır. `main.js` ana süreç, `renderer/` arayüz (telefonla ortak) |
| `mobile/` | Telefon sürümü: `api-mobile.js` (main.js'in telefondaki karşılığı), Capacitor ayarları, ikon/açılış ekranı, `PAKETLEME.md` |
| `installer/` | Windows kurulum dosyası (NSIS) betiği |
| `tools/build-bundle.js` | Bilgisayar güncelleme paketini üretir |
| `update/` | Uygulamaların baktığı yer: `version.json`, `pc-bundle.json`, `FortniteMagaza.apk` |

## Otomatik güncelleme nasıl çalışır
- Uygulamalar açılışta (ve 6 saatte bir) `update/version.json`'ı okur.
- **Bilgisayar:** `pc.version` kendi sürümünden büyükse şerit çıkar → Güncelle → `pc-bundle.json` iner, sha256 doğrulanır,
  `%APPDATA%\Fortnite Mağaza\guncelleme\<sürüm>\` içine açılır, uygulama yeniden başlar.
- **Telefon:** `android.code` kendi `APP_CODE`'undan büyükse şerit çıkar → Güncelle → APK iner, kullanıcı "Yükle"ye basar.
  APK'nın aynı imzayla (debug.keystore) paketlenmesi şart; imza dosyası GitHub'da değil, Ahmet'in bilgisayarında:
  `C:\Users\ahmet\AppData\Local\Programs\FNMagaza\resources\app\mobile\imza\debug.keystore`

## Yeni sürüm yayınlama (her değişiklikte)
1. Kodu değiştir (`app/` ve gerekiyorsa `mobile/api-mobile.js`). Arayüz `app/renderer/` ortak.
2. **Bilgisayar:** `app/package.json` → `version`'ı artır (ör. 0.5.0 → 0.5.1). `update/version.json` → `pc.notes`'a ne değiştiğini yaz.
   `node tools/build-bundle.js` çalıştır (pc-bundle.json + sha256 güncellenir).
3. **Telefon** (değişiklik telefonu da ilgilendiriyorsa): `mobile/api-mobile.js` → `APP_VERSION` ve `APP_CODE`'u artır,
   `mobile/android-ozel/build.gradle` → `versionCode`/`versionName` aynı değerler. APK'yı `mobile/PAKETLEME.md`'deki gibi paketle
   (imza dosyası bilgisayardan alınır), `update/FortniteMagaza.apk` olarak koy, `update/version.json` → `android.version`, `android.code`, `android.notes`.
4. Commit + `git push origin main`. Birkaç dakika içinde herkesin uygulamasında "Güncelleme var" çıkar.

Uyarı: `version.json`'da sürüm numarasını artırmayı unutma, yoksa kimseye gitmez. Ters yönde (daha küçük sürüm) yayınlama.

## İlk kurulum (yeni bir bilgisayar/telefon)
- Bilgisayar: `installer/app.nsi` ile üretilen "Fortnite Magaza Kurulum.exe" (Electron 33 runtime + app/). Bir kere kurulur, sonrası otomatik.
- Telefon: `update/FortniteMagaza.apk` indirilip kurulur.
