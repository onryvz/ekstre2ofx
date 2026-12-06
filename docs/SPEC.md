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
- **Açık Onaylı Hata Bildirimi:** Arka planda otomatik telemetri gönderilmez. Yalnızca kullanıcı **"Geliştiriciye Gönder"** aksiyonunu açıkça onayladığında, token sızdırmayan bir serverless relay üzerinden anonim hata sınıfı (`known_bank_parse_failed` vs `unknown_bank`) ve tercihe bağlı PDF iletilir.

---

## 3. 💾 Veri Modelleri & Şema (`src/core/types.ts`)

| Tip / Arayüz | Rol | Temel Alanlar |
| :--- | :--- | :--- |
| `BankId` | Desteklenen banka kimlikleri | `'vakifbank' \| 'ziraat' \| 'on_dijital' \| 'teb' \| 'moneypay' \| 'halkbank' \| 'unknown'` |
| `AccountType` | Hesap türü | `'credit_card' \| 'checking'` |
| `DetectedDocument` | Algılama sonucu | `bankId`, `accountType`, `identifier?`, `accountName?`, `statementDate?`, `confidence`, `format` |
| `RawParsedRow` | Ham TSV satırı | `page`, `top`, `date`, `card`, `desc`, `tutar`, `kalan`, `puan` |
| `ParsedTransaction` | Normalize edilmiş işlem | `date` (ISO), `rawDescription`, `cleanPayee`, `amount` (-/+), `cardNumber`, `notes`, `importedId`, `isPayment`, `transactionType?`, `transferTarget?`, `balanceAfter?`, `referenceNo?` |
| `StatementSummary` | Ekstre dönem özeti | `accountType?`, `bankId?`, `periodDebt?`, `minPayment?`, `openingBalance?`, `closingBalance?`, `totalInflow?`, `totalOutflow?`, `totalSpending?`, `totalPayments?`, `transactionCount` |
| `ParseResult` | Çıktı zarfı | `summary`, `transactions`, `eliminatedPairs?` |

### Planlanan Telemetri Şeması (Faz 3 — Taslak)
```typescript
interface DiagnosticReport {
  status: 'known_bank_parse_failed' | 'unknown_bank';
  detectedBankId: BankId;
  accountType?: AccountType;
  appVersion: string;
  platform: 'web' | 'cli';
  errorCode: string;
  includePdf: boolean; // Yalnizca acik kullanici onayi ile true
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

### Faz 1: Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü (Aktif)
> *Not: Otomatik klasör izleme (`--watch`) kapsam dışıdır. Geliştirme öncesi 5–7 soruluk keşif mülakatı ve Spec-Gate onayı zorunludur.*
- [ ] `pdftotext` (`poppler`) bağımlılığının `pdfjs-dist` tabanlı saf JS koordinat motoruyla değiştirilmesi.
- [ ] Kod içi kişisel sabitlerin (varsayılan kart/hesap numaraları, özel maaş/kurum kuralları, komşu `.env` yolu) konfigürasyon/kural yapısına dışsallaştırılması.
- [ ] Paket ve CLI adının `ekstre2ofx` olarak güncellenmesi (`ekstre2actual` geriye dönük alias ile).
- [ ] Gerçek ekstre gerektirmeyen sentetik TSV/PDF test fixture'ları ve GitHub Actions CI iş akışı.
- [ ] İsteğe bağlı tek tık sağ tık bağlam menüsü kurulumları (macOS Quick Action, Windows Explorer/SendTo, Linux Nautilus/Dolphin/Nemo) ve `npx ekstre2ofx` desteği.

### Faz 2: Tarayıcı & Yerel Web Arayüzü
- [ ] Tarayıcıda %100 istemci tarafında çalışan (ve `npx ekstre2ofx ui` ile yerel sunucuda açılabilen) sürükle-bırak Web UI.
- [ ] Çoklu PDF seçimi, dönem/tutar özeti önizlemesi ve tek tıkla OFX / CSV indirme.

### Faz 3: Tanımlanamayan Ekstre Bildirimi, Onaylı Telemetri & PDF Gönderimi
- [ ] Bilinen banka format hatası (`known_bank_parse_failed`) vs tamamen yeni banka (`unknown_bank`) hata sınıflandırması.
- [ ] Web UI, CLI ve sağ tık menüsü hata akışında arka planda otomatik gönderim olmadan, yalnızca açık kullanıcı onayıyla çalışan "Geliştiriciye Gönder" (anonim telemetri özeti + tercihe bağlı PDF) serverless relay entegrasyonu.

### Faz 4: Yeni Bankalar, Şifreli PDF & Çok Dilli Yayın
- [ ] Parolalı PDF desteği (`--pdf-password` ve Web UI parola girişi).
- [ ] Yeni banka adaptörleri: Garanti BBVA, Türkiye İş Bankası, Yapı Kredi, QNB / Enpara.
- [ ] Halka açık yayın öncesi İngilizce `README.md` ve çok dilli dokümantasyon desteği.

---

## 5. 🛡️ Sınır Durumları & Hata Yönetimi

- **Tarih & Tutar Formatları:** Hem Türkçe (`1.234,56`) hem İngilizce (`1,234.56`) ondalık biçimleri hatasız ayrıştırılır.
- **Sıfır Tutarlı & Puan Satırları:** Finansal etkisi olmayan puan satırları ve açılış bakiyesi devir satırları elenir.
- **Karşılıklı İptal/İade Çiftleri:** Aynı dönem içindeki net etkisi 0.00 TL olan harcama+iade çiftleri varsayılan olarak elenir (`--keep-refund-pairs` ile korunabilir).
- **Gizlilik Sınırı:** Kullanıcı açık onay vermeden ağ üzerinden hiçbir telemetri veya PDF içeriği gönderilmez.

---

## 6. ✅ Kabul Kriterleri (Acceptance Criteria)

1. Tüm birim ve sentetik/yerel entegrasyon testleri (`npm test`) ve `npm run type-check` hatasız geçmelidir.
2. Desteklenen her banka adaptöründe ayrıştırılan harcama/ödeme/bakiye toplamları PDF üzerindeki resmi banka toplamlarıyla `0.00 TL` farkla eşleşmelidir.
3. Üretilen `importedId` değerleri aynı ekstre için tekrar çalıştırmalarda deterministik olarak aynı kalmalıdır.
4. Hiçbir dosya 500 satırı aşmamalı ve gerçek kişisel finans verisi içermemelidir.
