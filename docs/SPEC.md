# 📋 Proje Spesifikasyonu (`docs/SPEC.md`)

**Proje:** `ekstre2ofx` *(geçiş dönemi paket adı: `ekstre2actual`)*  
**Versiyon:** `1.1.0`  
**Son Güncelleme:** 2026-12-06  

---

## 1. 🎯 Proje Özeti & Vizyon

- **Amaç:** Türk bankalarının kredi kartı ve vadesiz hesap ekstrelerini (PDF/XLSX) yüksek doğrulukla ayrıştırıp, tüm kişisel finans uygulamalarıyla uyumlu **OFX 1.02** ve **RFC 4180 CSV** formatlarına dönüştüren açık kaynaklı, çapraz platform araç.
- **Hedef Kitle:** Bireysel finans yönetiminde manuel veri girişi veya sütun eşleştirmesi yapmadan banka ekstrelerini **OFX/CSV** olarak içe aktarmak isteyen macOS, Linux ve Windows kullanıcıları.
- **Temel Değer Önerisi:**
  1. Kuruşu kuruşuna (`0.00 TL` fark) banka toplamlarıyla tutarlı koordinat tabanlı PDF ayrıştırma.
  2. Taksit tarihi öteleme, alacaklı (payee) sadeleştirme, deterministik `importedId` ile mükerrerlik koruması ve aynı ekstre içi sıfır toplamlı iptal/iade çiftlerini eleme.
  3. Kurulumsuz Web arayüzü + isteğe bağlı sağ tık bağlam menüsü ("OFX'e Dönüştür") + çapraz platform CLI.
- **Opsiyonel Eklenti:** Mevcut `@actual-app/api` üzerinden doğrudan içe aktarma (`--import`) opsiyonel bir eklenti olarak korunur; ana ürün kimliği herhangi bir finans uygulamasına bağımlı değildir.

---

## 2. 🏗️ Mimari & Teknoloji Yığını

### Mevcut Mimari (`v1.1.0`)
- **Çalışma Zamanı & Dil:** Node.js, TypeScript (`ES2022` / `NodeNext`, `strict: true`).
- **CLI & Test:** `commander`, `tsx`, `vitest`.
- **PDF Motoru (Mevcut):** `poppler` (`pdftotext -tsv` ve `-layout`).
- **Veri Akışı:**

```mermaid
flowchart LR
    A["PDF / XLSX Ekstre"] --> B["detector.ts (Banka & Hesap Algilama)"]
    B --> C["Banka Adaptoru / pdf-extractor.ts"]
    C --> D["normalizer.ts (Taksit, Payee, Iade Cifti, ID)"]
    D --> E["filename-generator.ts (YYYY-MM_Banka_HesapNo)"]
    D --> F["ofx-exporter.ts (OFX 1.02)"]
    D --> G["csv-exporter.ts (RFC 4180 + BOM)"]
    D -. "Opsiyonel (--import)" .-> H["actual-api-importer.ts"]
```

### Hedef Çapraz Platform Mimari (Faz 1 – Faz 3)
- **Saf JS PDF Motoru:** `pdftotext` yerine `pdfjs-dist` ile aynı bounding-box koordinat modeli (`x, y, width, height`); macOS, Linux ve Windows'ta sıfır harici sistem bağımlılığı.
- **Web Arayüzü:** Tarayıcıda %100 istemci tarafında (ve `npx ekstre2ofx ui` yerel sunucu modunda) çalışan sürükle-bırak arayüz; ekstre PDF'leri varsayılan olarak cihazdan dışarı çıkmaz.
- **Sağ Tık Bağlam Menüsü:** İsteğe bağlı kurulumla macOS (Quick Action), Windows (Explorer/SendTo) ve Linux (Nautilus/Dolphin/Nemo) üzerinden PDF dosyasına sağ tıklayıp **"OFX'e Dönüştür"** çalıştırabilme.
- **Hibrit Telemetri & Açık Onaylı Hata Bildirimi:** Tarayıcıdaki kapatılabilir anahtar (varsayılan açık) ile yalnızca sıfır kişisel veri içeren teknik sağlık pingi (`bankId`, `status`, `txCount`, `diffAmount`, `appVersion`) gönderilir. Anonim şablon JSON ve isteğe bağlı iletişim bilgisi ise yalnızca kullanıcı **"Geliştiriciye Gönder"** penceresinde önizleyip açıkça onayladığında Cloudflare Worker + D1 + Telegram Bot üzerinden iletilir.

---

## 3. 💾 Veri Modelleri & Şema (`src/core/types.ts`)

| Tip / Arayüz | Rol | Temel Alanlar |
| :--- | :--- | :--- |
| `BankId` | Desteklenen banka kimlikleri | `'vakifbank' \| 'ziraat' \| 'on_dijital' \| 'teb' \| 'moneypay' \| 'kuveyt' \| 'garanti' \| 'isbank' \| 'halkbank' \| 'unknown'` |
| `AccountType` | Hesap türü | `'credit_card' \| 'checking'` |
| `DetectedDocument` | Algılama sonucu | `bankId`, `accountType`, `identifier?`, `accountName?`, `statementDate?`, `confidence`, `format` |
| `RawParsedRow` | Ham TSV satırı | `page`, `top`, `date`, `card`, `desc`, `tutar`, `kalan`, `puan` |
| `ParsedTransaction` | Normalize edilmiş işlem | `date` (ISO), `rawDescription`, `cleanPayee`, `amount` (-/+), `cardNumber`, `notes`, `importedId`, `isPayment`, `transactionType?`, `transferTarget?`, `balanceAfter?`, `referenceNo?` |
| `StatementSummary` | Ekstre dönem özeti | `accountType?`, `bankId?`, `periodDebt?`, `minPayment?`, `openingBalance?`, `closingBalance?`, `totalInflow?`, `totalOutflow?`, `totalSpending?`, `totalPayments?`, `transactionCount` |
| `ParseResult` | Çıktı zarfı | `summary`, `transactions`, `eliminatedPairs?` |

### Telemetri & Rapor Şeması (Faz 3)
```typescript
type TelemetryStatus =
  | 'ok'
  | 'unknown_bank'
  | 'known_bank_parse_failed'
  | 'empty_transactions'
  | 'total_mismatch';

interface TelemetryPingPayload {
  eventType: 'parse_health';
  bankId: BankId;
  accountType?: AccountType;
  status: TelemetryStatus;
  txCount: number;
  diffAmount?: number;
  appVersion: string;
  platform: 'web' | 'cli';
  errorCode?: string;
}

interface DiagnosticReportPayload {
  failureType: Exclude<TelemetryStatus, 'ok'> | 'user_reported';
  detectedBankId: BankId;
  accountType?: AccountType;
  userBankGuess?: string;
  contactInfo?: string; // Opsiyonel e-posta veya @telegram
  userNote?: string;
  appVersion: string;
  anonymizedLayout: AnonymizedLayoutExport; // Ham PDF gonderilmez
}
```

---

## 4. 🚀 Fazlar ve Yol Haritası

### Faz 0: Çekirdek CLI & 6 Banka Adaptörü (`v1.1.0` — Tamamlandı)
- [x] Koordinat tabanlı `pdftotext -tsv` ayrıştırma motoru ve çift sayı formatı desteği.
- [x] Evrensel belge algılayıcı (`detector.ts`) ve standart dosya adlandırma (`YYYY-MM_Banka_HesapNo`).
- [x] 6 banka/hesap adaptörü: VakıfBank Kredi Kartı, VakıfBank Vadesiz TL, Ziraat Bankkart, CEPTETEB, Burgan Bank ON Dijital, MoneyPay.
- [x] OFX 1.02 (CREDITCARD & CHECKING) ve RFC 4180 CSV (UTF-8 BOM) üreticileri.
- [x] `verifier.ts` tutarlılık denetleyicisi, macOS Quick Action betikleri ve opsiyonel API aktarım eklentisi.

### Faz 1: Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü (Aktif — Spec-Gate)
> *Not: Otomatik klasör izleme (`--watch`) kapsam dışıdır.*

#### 1.1 Saf JS PDF Koordinat Motoru (`src/core/pdf-reader.ts`)
- **Ortak Çıkarıcı Arayüzü:** Tüm adaptörler (`pdf-extractor.ts`, `checking-extractor.ts`, `ziraat`, `teb`, `on-dijital`, `moneypay`) ve `detector.ts` doğrudan `execFileSync('pdftotext', ...)` çağırmak yerine ortak `readPdfDocument(filePath, options)` arayüzünü kullanır.
- **Varsayılan Motor (`pdfjs-dist`):** Sayfa bazlı kelime bounding-box koordinatları (`page`, `left`, `top`, `width`, `height`, `text`) ve satır düzeni metni (`layoutText`) saf JS ile üretilir; `poppler` kurulumu gerekmez.
- **Geçiş/Doğrulama Modu (`--legacy-pdftotext`):** Geçiş sürecinde CLI bayrağı veya `EKSTRE2OFX_PDF_ENGINE=pdftotext` ile eski `pdftotext` motoru seçilebilir; sentetik ve gerçek ekstrelerde `pdfjs-dist` ile `pdftotext` çıktısı karşılaştırılıp doğrulandıktan sonra sonraki sürümde kaldırılır.

#### 1.2 Kullanıcı Konfigürasyonu & Kişisel Sabitlerin Temizliği (`src/core/config.ts`)
- **Config Keşif Sırası:** `--config <yol>` -> `./.ekstre2ofx.json` -> `~/.ekstre2ofx.json` (hiçbiri yoksa sıfır konfigürasyonla varsayılanlar kullanılır).
- **Şema (`Ekstre2OfxConfig`):**
  ```typescript
  interface PayeeRule {
    pattern: string;       // Regex veya alt dize
    payee: string;         // Hedef temiz alacaklı adı
    isTransfer?: boolean;
    transferTarget?: string;
  }
  interface Ekstre2OfxConfig {
    primaryCards?: string[];       // Notlarda [Kart: ...] etiketi gizlenecek kart son 4 haneleri
    payeeRules?: PayeeRule[];      // Kullanıcıya özel maaş/kurum/alacaklı kuralları
    defaultAccountId?: string;     // Opsiyonel --import hedef hesap ID
  }
  ```
- **Temizlenen Kişisel Sabitler:** `normalizer.ts`, `cli.ts`, `ofx-exporter.ts`, `verifier.ts` ve `actual-api-importer.ts` içindeki hardcoded kart (`4775` vb.), özel kurum (`DHMİ`) ve `../actual-mcp/.env` referansları kaldırılır; kart etiketi gizleme yalnızca `config.primaryCards` (veya belgedeki ana kart tespiti) üzerinden yönetilir.

#### 1.3 `ekstre2ofx` Paket & CLI Geçişi
- `package.json` `name` ve `bin` alanı yalnızca `ekstre2ofx` olur (`ekstre2actual` alias'ı kaldırılır).
- `cli.ts` komut adı `ekstre2ofx` olarak güncellenir; `--pdf-engine <auto|pdfjs|pdftotext>` ve `--config <path>` bayrakları eklenir.

#### 1.4 Sentetik Test Fixture'ları & Çapraz Platform Sağ Tık Menü
- **Çift Katmanlı Test Stratejisi:**
  - `tests/fixtures/` altında 6 banka adaptörü için gerçek veri içermeyen **anonim sentetik PDF'ler** (ve/veya `pdf-lib` ile test anında üretilen koordinat-uyumlu PDF'ler) + birim fixture'ları eklenir.
  - Mevcut `ekstre örnekleri/` testleri `describe.skipIf(!hasLocalSamples)` ile korunur; böylece yerel örnek PDF'ler varken gerçek ekstre mutabakatı çalışır, yokken `npm test` CI'da %100 yeşil geçer.
- **Sağ Tık Bağlam Menüsü (macOS & Windows):**
  - **macOS:** `scripts/install-macos-quick-action.sh` (veya `~/Library/Services/` içine `.workflow` kuran betik) + güncellenmiş `scripts/convert-to-ofx.sh`.
  - **Windows:** `scripts/windows/convert-to-ofx.bat` + isteğe bağlı Explorer sağ tık / `SendTo` kurulum betiği (`install-windows-menu.ps1` veya `.reg`). *(Linux dosya yöneticisi entegrasyonu sonraki faza bırakılmıştır.)*

### Faz 2: Tarayıcı & Yerel Web Arayüzü (Aktif — Spec-Gate)
- **Hibrit Dağıtım (Statik SPA + Yerel `ui` Komutu):**
  - **Tarayıcıda %100 İstemci Tarafı:** `dist/web/` altında derlenen statik Web uygulaması (GitHub Pages veya herhangi bir statik sunucuda barındırılabilir); PDF'ler cihazdan dışarı çıkmadan doğrudan tarayıcıda `pdfjs-dist` ile ayrıştırılır.
  - **Yerel Sunucu (`npx ekstre2ofx ui` / `npm run ui`):** `src/server/ui-server.ts` üzerinden `dist/web/` dosyalarını `http://localhost:PORT` adresinde sunar; `Ctrl+C` ile temiz kapanır.
- **Ortak Tarayıcı-Uyumlu Çekirdek (`Uint8Array` Pipeline):**
  - `fs` ve `child_process` bağımlılıkları yalnızca Node CLI katmanında kalır; algılayıcı, adaptörler, normalizer (pure-JS / Web Crypto SHA-256 ile aynı deterministik `importedId`) ve OFX/CSV üreticileri `Uint8Array` tamponu üzerinden hem Node'da hem tarayıcıda tek kod tabanından çalışır.
- **Kullanıcı Deneyimi & Özellikler:**
  - **Çoklu PDF Sürükle-Bırak:** Aynı anda birden fazla PDF seçme/bırakma, her dosya için dönem/tutar/işlem özeti kartı, tek tıkla `.ofx` / `.csv` indirme ve çoklu dosyada toplu `.zip` indirme.
  - **Açılır Seçenekler Paneli:** Çıktı formatı (`OFX`, `CSV`, `İkisi`), "Borç ödemelerini hariç tut (`--skip-payments`)", "İptal/iade çiftlerini koru (`--keep-refund-pairs`)" ve isteğe bağlı `.ekstre2ofx.json` konfigürasyon dosyası yükleme.
  - **Tasarım & Dil:** Dış CDN bağımlılığı olmayan sade Türkçe tek sayfa arayüz (İngilizce dil desteği Faz 4'te eklenir).
  - **Hata Sınıflandırma & Anonim Şablon İhracı (Faz 3 Ön Hazırlığı):** Ayrıştırma hatası veya tanınmayan PDF durumunda `known_bank_parse_failed` vs `unknown_bank` durumunu gösteren bilgi kartı, kişisel verileri (rakam/IBAN/kart/isim kalıpları) tarayıcıda maskeleyip yalnızca koordinat haritasını dışa aktaran **"Anonim Şablon İndir (.json)"** aracı ve Faz 3'te bağlanacak pasif "Geliştiriciye Bildir" ön izleme alanı (Faz 2'de hiçbir ağ isteği atılmaz).

### Ek Modül: Kuveyt Türk Sağlam Kart Adaptörü (`src/adapters/kuveyt/kuveyt-extractor.ts`) — Spec-Gate
- **Algılama (`detector.ts`):** `www.kuveytturk.com.tr` veya `kuveyt türk` + `credit card statement` / `kredi kartı ekstresi` başlıklarından `'kuveyt'` (`credit_card`) olarak algılanır; `Kart No / Card Number` satırından ana kart son 4 hanesi alınır.
- **Özel Font Çözücü (`decodeKuveytShiftedText`):** Kuveyt Türk PDF'lerindeki kaydırılmış özel font karakterleri (`+29` ASCII kayması + Türkçe glyph eşleme tablosu) yalnızca kaydırılmış kelime grupları üzerinde deterministik olarak Unicode'a çevrilir.
- **Sütun Koordinatları:**
  - Tarih (`DD/MM/YYYY`): `left < 75`
  - Kart bölüm başlığı (`<son4> ile yapılan işlemler`): `75 <= left < 450`
  - Açıklama ve taksit kalıbı (`... TL işlemin X / Y taksidi`): `75 <= left < 450`
  - Tutar (`-X,XXX.XX TL` ödeme/iade, `X,XXX.XX TL` harcama): `450 <= left < 530`
- **Normalizasyon & ID:** Ödemeler (`Kredi Kartı Borç Ödeme` veya `-` tutar) pozitif (`+`), harcamalar negatif (`-`) işaretlenir; taksit bilgisi notlara yazılır; ek/sanal kart harcamaları `[Kart: ...XXXX]` olarak etiketlenir; deterministik `kt-<sha256>` `importedId` üretilir.
- **Test:** Sentetik Kuveyt Türk PDF testi (`synthetic-adapters.test.ts`) + yerel `02-KuveytSağlam.pdf` (`skipIf`) doğrulaması eklenir.

### Ek Modül: Garanti BBVA Bonus Card Adaptörü (`src/adapters/garanti/garanti-extractor.ts`) — Spec-Gate
- **Algılama (`detector.ts`):** `www.garantibbva.com.tr`, `t. garanti bankası` veya `bonus card` + `hesap kesim tarihi` başlıklarından `'garanti'` (`credit_card`) olarak algılanır; `Kart Numarası` satırından ana kart son 4 hanesi, `Hesap Kesim Tarihi` satırından Türkçe ay adlı tarih (`DD <AyAdi> YYYY`) çıkarılır.
- **Sütun Koordinatları:**
  - `İşlem Tarihi` (`DD <AyAdi> YYYY`): `100 <= left < 170`
  - `Dönem İçi İşlemler` (Açıklama): `170 <= left < 300`
  - `Kalan Borç / Taksit` (`<tutar>x<kalan>=<toplam> <N>.Taksit`): `300 <= left < 405`
  - `Tutar (TL)` (`left >= 470`, `"bosluk"` yer tutucusu hariç): `Tutar (TL)` sütunu boş olan saf Bonus puan satırları elenir; sonu `+` ile biten tutarlar ödeme/iade (`+`), diğerleri harcama (`-`) olarak işlenir.
- **Çoklu / Sanal Kart:** `BONUS SANAL KART BİLGİLERİNİZ: ... / XXXX XX** **** XXXX` başlıklarından sanal kart geçişi algılanır ve notlarda `[Kart: ...XXXX]` olarak etiketlenir.
- **Normalizasyon & ID:** `ÖDEMENİZ İÇİN TEŞEKKÜR EDERİZ` ödemeleri `ÖDEMENİZ İÇİN TEŞEKKÜRLER` olarak standartlaştırılır; taksit bilgisi notlara yazılır; deterministik `gr-<sha256>` `importedId` üretilir.
- **Test:** Sentetik Garanti PDF testi (`synthetic-adapters.test.ts`) + yerel `7946662318217569278Belge.pdf` (`skipIf`) doğrulaması eklenir.

### Ek Modül: Türkiye İş Bankası Kredi Kartı Adaptörü (`src/adapters/isbank/isbank-extractor.ts`) — Spec-Gate
- **Algılama & Döviz Koruması (`detector.ts`, `isbank-extractor.ts`):** `isbank.com.tr`, `maximum.com.tr` veya `türkiye iş bankası` + `kredi kartı hesap özeti` başlıklarından `'isbank'` (`credit_card`) olarak algılanır. Yalnızca **TL** ekstreler desteklenir; özet/toplam alanında `USD` veya `EUR` tespit edilip `TL` yoksa açık hata fırlatılır.
- **Sütun Koordinatları (Tüm Sayfalar):**
  - `İŞLEM TARİHİ` (`DD/MM/YYYY` veya `DD.MM.YYYY`): `40 <= left < 100`
  - `AÇIKLAMA`: `100 <= left < 360` (sondaki şehir/ülke kodları `ISTANBUL TR`, `TR` vb. temizlenir)
  - `TUTAR`: `360 <= left < 450` (en sağdaki `MAXIPUAN` sütunu `left >= 520` tamamen izole edilir ve yok sayılır)
  - `TAKSİT BİLGİSİ` (`X/Y`): `445 <= left < 520` (`calculateInstallmentDate` ile güvenli tarih öteleme ve notlara taksit bilgisi yazımı)
- **Önceki Bakiye, Ödeme/İndirim & Mutabakat:**
  - `BİR ÖNCEKİ HESAP ÖZETİ BAKİYENİZ` satırı işlem olarak aktarılmaz; `+` alacak veya borç devri olarak ayrıştırılıp `officialSpending = periodDebt + totalPayments + openingCredit - openingDebt` ile `0.00 TL` mutabakat sağlanır.
  - `-` ön ekli satırlardan yalnızca gerçek kart borcu ödemeleri (`ÖDEME`/`TAHSİLAT`/`TEŞEKKÜR EDERİZ`, `INDIRIM`/`İADE`/`İPTAL` hariç) `isPayment=true` (`transfer`) sayılır; indirim/iadeler pozitif `income` olarak korunur.
- **Sanal Kart & ID:** `SANAL KART NO` / `EK KART NO` başlıkları `cardTotals`'a yansıtılır ve `primaryCards` dışındakiler `[Kart: ...XXXX]` ile etiketlenir; deterministik `ib-<sha256>` `importedId` üretilir; `YYYY-MM_IsBankasi_KK_XXXX` dosya adı üretilir.
- **Anonymizer Yatay Sınır Düzeltmesi:** `src/core/anonymizer.ts` içinde `Sayın` / `Sn.` satır maskelemesi yatay boşluk (`gap > 45` pt) ve sağ sütun etiketleriyle sınırlandırılarak aynı satırdaki `Hesap Kesim Tarihi` korunur.

### Faz 3: Telemetri, Format Bozulması Tespiti & Geri Bildirim Altyapısı (Aktif — Spec-Gate Onaylı)
- **Sessiz Format Bozulması & Tutarlılık Denetimi (`src/core/reconciliation.ts`):**
  - Bilinen bankada `0` işlem dönmesi `empty_transactions` hatası olarak sınıflandırılır ve anonim şablon üretilir.
  - Kredi kartlarında `officialSpending ?? periodDebt` ile `totalSpending` arasında, vadesiz hesaplarda ise açılış + giriş - çıkış ile kapanış bakiyesi arasında `> 0.05 TL` fark varsa `total_mismatch` uyarısı gösterilir (indirme engellenmez) ve raporlama öne çıkarılır.
- **Gelişmiş PII Maskeleme (`src/core/anonymizer.ts`):** IBAN, kart no, tutar, tarih ve uzun sayısal kimliklere ek olarak e-posta, telefon ve `Sayın` / `Sn.` / adres satırları da yerel olarak maskelenir; kullanıcı göndermeden önce JSON'ı önizleyebilir.
- **Hibrit Telemetri & Geri Bildirim Arayüzü (`src/web/`, `src/core/telemetry-client.ts`):**
  - Kapatılabilir *"Anonim sağlık istatistiği paylaş"* anahtarı (varsayılan açık) yalnızca içeriksiz teknik sağlık pingi yollar (`VITE_TELEMETRY_URL` tanımlı değilse sessizce atlanır).
  - Tüm hata, tutarsızlık ve başarı kartlarında **"Geliştiriciye Gönder / Sorun Bildir"** modalı ile banka adı, opsiyonel iletişim (e-posta / `@telegram`) ve not alınır.
- **Cloudflare Worker + D1 + Telegram Bot (`worker/`):**
  - `POST /api/telemetry/ping` D1'e sağlık olayını kaydeder; bilinen bankada kesinti (`known_bank_parse_failed`, `empty_transactions`) durumunda 60 dakikalık soğuma (cooldown) ile anlık Telegram uyarısı atar.
  - `POST /api/telemetry/report` D1'e `pending` rapor kaydeder ve Telegram Bot'a özet mesaj + `.anonim-sablon.json` dosya eki yollar.
  - Bearer `ADMIN_TOKEN` (`SHA-256` + `timingSafeEqual`) korumalı `/api/admin/stats`, `/api/admin/reports`, `/api/admin/resolve` uçları ile `src/cli/telemetry-admin.ts` üzerinden istatistik görüntüleme, şablon indirme ve çözüm bildirimi (opsiyonel Resend e-posta desteğiyle) sağlanır.

### Faz 4: Yeni Bankalar, Şifreli PDF & Çok Dilli Yayın
- [ ] Parolalı PDF desteği (`--pdf-password` ve Web UI parola girişi).
- [ ] Yeni banka adaptörleri: Yapı Kredi, QNB / Enpara *(Kuveyt Türk, Garanti BBVA ve Türkiye İş Bankası tamamlandı)*.
- [ ] Halka açık yayın öncesi İngilizce `README.md` ve çok dilli dokümantasyon desteği.

---

## 5. 🛡️ Sınır Durumları & Hata Yönetimi

- **Tarih & Tutar Formatları:** Hem Türkçe (`1.234,56`) hem İngilizce (`1,234.56`) ondalık biçimleri hatasız ayrıştırılır.
- **Sıfır Tutarlı & Puan Satırları:** Finansal etkisi olmayan puan satırları ve açılış bakiyesi devir satırları elenir.
- **Karşılıklı İptal/İade Çiftleri:** Aynı dönem içindeki net etkisi 0.00 TL olan harcama+iade çiftleri varsayılan olarak elenir (`--keep-refund-pairs` ile korunabilir).
- **Gizlilik Sınırı:** Ağ üzerinden hiçbir zaman ham PDF veya maskelenmemiş finansal/kişisel veri gönderilmez. Sağlık pingleri kapatılabilir; detaylı anonim şablon ve iletişim bilgisi yalnızca kullanıcının açık onayıyla gönderilir.

---

## 6. ✅ Kabul Kriterleri (Acceptance Criteria)

1. Tüm birim ve sentetik/yerel entegrasyon testleri (`npm test`) ve `npm run type-check` hatasız geçmelidir.
2. Desteklenen her banka adaptöründe ayrıştırılan harcama/ödeme/bakiye toplamları PDF üzerindeki resmi banka toplamlarıyla `0.00 TL` farkla eşleşmelidir.
3. Üretilen `importedId` değerleri aynı ekstre için tekrar çalıştırmalarda deterministik olarak aynı kalmalıdır.
4. Hiçbir dosya 500 satırı aşmamalı ve gerçek kişisel finans verisi içermemelidir.
