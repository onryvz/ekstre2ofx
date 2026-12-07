# 📔 Geliştirme Günlüğü (`GUNLUK.md`)

### [2026-12-07] - Türkiye İş Bankası Kredi Kartı Adaptörü Eklendi
- `src/adapters/isbank/isbank-extractor.ts` eklendi: TL kredi kartı ekstreleri için koordinat tabanlı ayrıştırma, `USD`/`EUR` döviz koruması, `BİR ÖNCEKİ HESAP ÖZETİ BAKİYENİZ` üzerinden `officialSpending` mutabakatı, gerçek ödeme vs. üye işyeri indirimi/iadesi ayrımı, `TAKSİT BİLGİSİ` (`X/Y`) tarih öteleme, `SANAL KART NO` etiketleme ve `MAXIPUAN` sütunu izolasyonu sağlandı.
- `detector.ts` (Türkçe/ASCII büyük-küçük harf duyarsız algılama), `types.ts` (`'isbank'`), `filename-generator.ts` (`YYYY-MM_IsBankasi_KK_XXXX`), `cli.ts`, `browser-pipeline.ts` ve `src/web/index.html` güncellendi.
- `src/core/anonymizer.ts` içindeki `Sayın`/`Sn.` maskelemesi yatay blok sınırıyla (`gap > 45` pt) kısıtlanarak aynı satırdaki `Hesap Kesim Tarihi` verisinin ezilmesi önlendi.
- Birim, sentetik PDF, tarayıcı pipeline, anonymizer ve yerel İş Bankası örnek PDF testleri eklendi (`27/27` test dosyası, `158/158` test yeşil, `0.00 TL` mutabakat).

### [2026-12-06] - Faz 3: Telemetri, Format Bozulması Tespiti & Geri Bildirim Altyapısı
- `src/core/reconciliation.ts` eklendi: 0 işlem (`empty_transactions`) ve resmi ekstre özetiyle toplam farkı (`total_mismatch`) tespiti tarayıcı hattına entegre edildi.
- `src/core/anonymizer.ts` güncellendi: e-posta, telefon ve `Sayın`/adres satırlarını yerel olarak maskeleyen gelişmiş PII koruması eklendi.
- `src/core/telemetry-client.ts`, `src/web/report-modal.ts` ve Web UI güncellemeleriyle kapatılabilir sağlık pingi anahtarı ve JSON önizlemeli "Geliştiriciye Gönder / Sorun Bildir" modalı eklendi.
- `worker/` altında Cloudflare Worker + D1 (`schema.sql`) + Telegram Bot (`sendMessage` & `.anonim-sablon.json` `sendDocument`) + `ADMIN_TOKEN` (`timingSafeEqual`) korumalı admin API'si ile `src/cli/telemetry-admin.ts` ve `docs/TELEMETRY_SETUP.md` oluşturuldu.

### [2026-12-06] - Garanti BBVA Bonus Card Adaptörü Eklendi
- `src/adapters/garanti/garanti-extractor.ts` (Türkçe ay adlı tarih ayrıştırma, saf Bonus satırlarını eleme, taksit ve sanal kart etiketleme) eklendi ve `detector.ts`, `filename-generator.ts`, `cli.ts` ile `browser-pipeline.ts` içine bağlandı.
- Birim, sentetik PDF ve yerel `7946662318217569278Belge.pdf` testleri eklendi (`0.00 TL` farkla doğrulandı).

### [2026-12-06] - Kuveyt Türk Sağlam Kart Adaptörü Eklendi
- `src/adapters/kuveyt/kuveyt-extractor.ts` (+29 kaydırmalı özel CID font çözücü, koordinat ayrıştırıcı, taksit/kart etiketleme) eklendi ve `detector.ts`, `filename-generator.ts`, `cli.ts` ve `browser-pipeline.ts` ile bağlandı.
- Birim, sentetik PDF ve yerel `02-KuveytSağlam.pdf` testleri eklendi (`0.00 TL` farkla doğrulandı).

### [2026-12-06] - Faz 2: Tarayıcı & Yerel Web Arayüzü + Anonim Şablon İhracı
- Tüm adaptörler ve `normalizer` tarayıcı uyumlu `Uint8Array` tampon hattına (`src/core/browser-pipeline.ts`, `src/core/hash.ts`, `src/core/pdf-bytes-reader.ts`) taşındı.
- `src/core/anonymizer.ts` eklendi: tanınmayan banka ekstrelerinde kişisel verileri tarayıcıda maskeleyip yalnızca koordinat haritasını (`.anonim-sablon.json`) dışa aktarma özelliği sunuldu.
- Sıfır CDN bağımlılıklı statik Web UI (`src/web/` -> `dist/web/`) ve yerel sunucu (`src/server/ui-server.ts`, `npm run ui` / `ekstre2ofx ui`) eklendi.

### [2026-12-06] - Faz 1: Saf JS `pdfjs-dist` Motoru, Konfigürasyon & Çapraz Platform Sağ Tık
- `pdftotext` (`poppler`) bağımlılığı `src/core/pdf-reader.ts` üzerinden saf JS `pdfjs-dist` koordinat motoruna geçirildi (`--legacy-pdftotext` geçiş modu korundu).
- `src/core/config.ts` (`--config`, `~/.ekstre2ofx.json`) eklendi; kod içindeki kişisel sabitler (`4775`, `DHMİ`, `../actual-mcp/.env`) kaldırıldı ve paket/CLI adı `ekstre2ofx` olarak güncellendi.
- 6 banka adaptörünün tamamı için `pdf-lib` tabanlı anonim sentetik PDF test paketi (`src/core/synthetic-adapters.test.ts`) ve `.github/workflows/ci.yml` eklendi.
- macOS (`scripts/install-macos-quick-action.sh`) ve Windows (`scripts/windows/convert-to-ofx.bat`, `install-context-menu.ps1`) tek komut sağ tık menü kurulumları eklendi.

### [2026-12-06] - SDD Yapısına Geçiş ve GitHub Gizlilik Hazırlığı
- Proje **Spec-Driven Development (SDD)** yapısına geçirildi: tek doğruluk kaynağı olarak `AGENTS.md` anayasası, `docs/SPEC.md`, `docs/TASKS.md`, `DURUM.md` ve `GUNLUK.md` oluşturuldu; eski `STATUS.md` ve `ROADMAP.md` kaldırıldı.
- Ürün vizyonu genel çapraz platform **Türk Bankası -> OFX 1.02 / CSV Çevirici (`ekstre2ofx`)** olarak yeniden tanımlandı (opsiyonel API aktarım eklentisi korunarak; `--watch` kapsam dışı bırakıldı, Web UI + sağ tık menüsü + açık onaylı telemetri/PDF gönderimi yol haritasına eklendi).
- `ekstre örnekleri/` içindeki gerçek finansal veriler Git geçmişinden tamamen temizlendi, `.gitignore` güncellendi ve ana dal `main` yapıldı.
- `MIT` `LICENSE`, `.env.example` eklendi; `README.md` ve `scripts/README.md` üzerindeki makineye özel mutlak yollar genelleştirildi.

### [2026-12-06] - MoneyPay Adaptörü Eklendi
- MoneyPay Hesap Dökümü PDF adaptörü, belge algılayıcı entegrasyonu ve birim testleri eklendi.

### [2026-11-08] - Çoklu Banka Genişlemesi ve Standart Dosya Adlandırma
- Ziraat Bankkart, VakıfBank Vadesiz TL, CEPTETEB ve Burgan Bank ON Dijital adaptörleri eklendi.
- Çıktı dosyaları `YYYY-MM_Banka_HesapNo` formatında standartlaştırıldı.
- macOS Finder Hızlı Eylemleri (Quick Actions) için `scripts/` betikleri eklendi.

### [2026-11-07] - Çekirdek Motor ve VakıfBank Kredi Kartı İmporter (`v1.0.0`)
- `pdftotext -tsv` koordinat tabanlı ayrıştırıcı, normalizer (taksit tarih öteleme, puan filtreleme, karşılıklı iade çifti eleme), OFX 1.02 / RFC 4180 CSV üreticileri ve doğrulama aracı (`verifier.ts`) geliştirildi.
