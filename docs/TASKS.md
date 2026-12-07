# 📝 Görev Listesi (`docs/TASKS.md`)

**Proje:** `ekstre2ofx`  
**Metodoloji:** Spec-Driven Development (SDD)  

---

## ✅ Tamamlanan Faz: Faz 0 — Çekirdek CLI & 6 Banka Adaptörü (`v1.1.0`)

- [x] **Görev 0.1–0.6:** Koordinat tabanlı PDF motoru, 6 adaptör, OFX/CSV üreticileri, `verifier.ts`, SDD yapısı, Git geçmişi temizliği ve `MIT` lisansı.

---

## ✅ Tamamlanan Faz: Faz 1 — Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü

- [x] **Görev 1.1–1.5:** `pdfjs-dist` motoru (`--legacy-pdftotext` geçişiyle), `src/core/config.ts`, kişisel sabitlerin temizliği, `ekstre2ofx` isim geçişi, sentetik 6 adaptör CI testi, macOS & Windows sağ tık menü kurulumları.

---

## ✅ Tamamlanan Faz: Faz 2 — Tarayıcı & Yerel Web Arayüzü

- [x] **Görev 2.1: Faz 2 Keşif Mülakatı & Spec-Gate Onayı** — Hibrit SPA + `ui` sunucusu, çoklu ZIP, gizlilik dostu anonim şablon ihracı kararları alınıp `docs/SPEC.md` onaylandı.
- [x] **Görev 2.2: Tarayıcı-Uyumlu Çekirdek (`Uint8Array` Pipeline)** — `src/core/hash.ts` (saf TS SHA-256), `src/core/pdf-bytes-reader.ts`, `src/core/browser-pipeline.ts` ve tüm adaptörlerin `FromPdfData` paylaşımı tamamlandı.
- [x] **Görev 2.3: Anonim Şablon Çıkarıcı (`src/core/anonymizer.ts`)** — IBAN, kart no, tutar, tarih ve uzun kimlik numaralarını yerel olarak maskeleyip koordinat JSON'ı üreten modül yazıldı.
- [x] **Görev 2.4: Statik Web UI & Yerel Sunucu (`src/web/`, `src/server/ui-server.ts`)** — Sıfır CDN Türkçe sürükle-bırak arayüz, çoklu `.ofx`/`.csv`/`.zip` indirme, `.ekstre2ofx.json` yükleme ve `npm run ui` / `ekstre2ofx ui` komutu eklendi.

---

## ✅ Tamamlanan Görev: Garanti BBVA Bonus Card Adaptörü

- [x] **Görev G.1:** `docs/SPEC.md` Garanti BBVA spesifikasyonu onaylandı ve `feature/garanti-adapter` dalı açıldı.
- [x] **Görev G.2:** `src/adapters/garanti/garanti-extractor.ts` (Türkçe ay adlı tarih, saf Bonus satırı eleme, taksit/sanal kart etiketleme) ve `detector.ts` / `cli.ts` / `browser-pipeline.ts` entegrasyonu tamamlandı.
- [x] **Görev G.3:** Birim, sentetik PDF ve yerel `7946662318217569278Belge.pdf` doğrulaması geçti (`0.00 TL` fark).

---

## ✅ Tamamlanan Görev: Türkiye İş Bankası Kredi Kartı Adaptörü

- [x] **Görev I.1:** `/grill-me` mülakatı ve `implementation_plan.md` + `docs/SPEC.md` Spec-Gate onayı alındı, `feature/isbank-adapter` dalı açıldı.
- [x] **Görev I.2:** `src/adapters/isbank/isbank-extractor.ts` (TL döviz koruması, önceki bakiye & `officialSpending` mutabakatı, ödeme vs. indirim ayrımı, taksit tarih öteleme, sanal kart & `MAXIPUAN` izolasyonu) ve `types.ts` / `detector.ts` / `filename-generator.ts` / `anonymizer.ts` / `cli.ts` / `browser-pipeline.ts` / `index.html` entegrasyonu tamamlandı.
- [x] **Görev I.3:** Birim, sentetik PDF, tarayıcı pipeline, anonymizer yatay sınır ve yerel İş Bankası örnek PDF testleri geçti (`27/27` dosya, `158/158` test, `0.00 TL` fark).

---

## ✅ Tamamlanan Görev: Kuveyt Türk Sağlam Kart Adaptörü

- [x] **Görev K.1:** `docs/SPEC.md` Kuveyt Türk spesifikasyonu onaylandı ve `feature/kuveyt-adapter` dalı açıldı.
- [x] **Görev K.2:** `src/adapters/kuveyt/kuveyt-extractor.ts` (+29 font çözücü, koordinat ayrıştırıcı, taksit/kart etiketleme) ve `detector.ts` / `cli.ts` / `browser-pipeline.ts` entegrasyonu tamamlandı.
- [x] **Görev K.3:** Birim, sentetik PDF ve yerel `02-KuveytSağlam.pdf` doğrulaması geçti (`0.00 TL` fark).

---

## ✅ Tamamlanan Faz: Faz 3 — Telemetri, Format Bozulması Tespiti & Geri Bildirim Altyapısı

- [x] **Görev 3.1: Faz 3 Keşif Mülakatı & Spec-Gate Onayı** — 7 soruluk `/grill-me` mülakatı ve `docs/SPEC.md` Faz 3 güncellemesi onaylandı.
- [x] **Görev 3.2: Tutarlılık Denetimi & Gelişmiş Anonimleştirme** — `src/core/reconciliation.ts` (0 işlem ve toplam farkı tespiti) ile `src/core/anonymizer.ts` (e-posta, telefon, `Sayın`/adres maskeleme) eklendi.
- [x] **Görev 3.3: Hibrit Telemetri İstemcisi & Web UI Rapor Modalı** — `src/core/telemetry-client.ts`, `src/web/report-modal.ts`, kapatılabilir sağlık pingi anahtarı ve JSON önizlemeli "Geliştiriciye Gönder / Sorun Bildir" akışı tamamlandı.
- [x] **Görev 3.4: Cloudflare Worker + D1 + Telegram Bot + CLI Admin** — `worker/` (`wrangler.jsonc`, `schema.sql`, `index.ts`, `telegram.ts`, `admin.ts`, `auth.ts`), `src/cli/telemetry-admin.ts` (`telemetry:status|download|resolve`) ve `docs/TELEMETRY_SETUP.md` eklendi.

---

## ⏳ Gelecek Fazlar

- [ ] **Faz 4: Yeni Bankalar, Şifreli PDF & Halka Açık Yayın** (`--pdf-password`, Kuveyt Türk / Garanti / İş / Yapı Kredi / Enpara, İngilizce `README.md` & i18n)
