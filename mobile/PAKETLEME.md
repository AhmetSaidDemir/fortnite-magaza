# Fortnite Mağaza — telefon (Android) sürümü

Arayüz bilgisayar sürümüyle ortak: `../app/renderer/` (index.html, app.js, style.css, fonts, logo.png).
Telefona özel tek dosya: `api-mobile.js` (bilgisayardaki main.js + src/shop.js'in yaptığını tarayıcı içinde yapar).
Paketleme: Capacitor (sürüm package.json'da), eklenti yok. İnternet istekleri CapacitorHttp ile yerelden gider.

## APK nasıl yapılır
1. Node + Java 21 + Android SDK (platform 36, build-tools 36) gerekli. claude.ai'de izinli siteler: dl.google.com, maven.google.com, services.gradle.org, repo1.maven.org, plugins.gradle.org
2. `mirror.gradle` → `~/.gradle/init.d/` (Maven Central'ı repo1.maven.org'a yönlendirir)
3. Boş klasörde: package.json + capacitor.config.json koy, `npm i`, `npx cap add android`
4. `www/` = `../app/renderer/` kopyası + `api-mobile.js`; www/index.html'de app.js'den önce `<script src="api-mobile.js"></script>`
5. `android-ozel/res/*` → `android/app/src/main/res/` (logo, açılış ekranı), `android-ozel/build.gradle` → `android/app/build.gradle` (versionCode'u 1 artır!)
6. İmza: Ahmet'in bilgisayarındaki `...\FNMagaza\resources\app\mobile\imza\debug.keystore` → `~/.android/debug.keystore`  ← ÖNEMLİ: aynı imza olmazsa telefondaki uygulamanın üstüne kurulmaz, silip kurmak gerekir (veriler gider)
7. `npx cap sync android && cd android && ./gradlew assembleDebug --max-workers=2` (429 hatası gelirse tekrar dene)
8. Çıktı: android/app/build/outputs/apk/debug/app-debug.apk → "Fortnite Magaza.apk" adıyla gönder

## Sürüm
- 1.2 (versionCode 3): "Claude ile kontrol et" butonu, site çökünce son kaydı gösterme
