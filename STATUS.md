# Proje Durumu: ekstre2actual (Project Status)

**Sürüm:** `v1.1.0`  
**Son Güncelleme:** Kasım 2026  
**Durum:** 🟢 Kararlı & Doğrulanmış (Stable & Verified)

---

## 📌 Genel Bakış
Bu proje, kredi kartı ve banka hesap hareketlerini (PDF/Excel) otomatik ayrıştırarak [Actual Budget](https://actualbudget.com/) kişisel finans sistemine aktarılmasını sağlayan bağımsız ve modüler bir CLI aracıdır.

Desteklenen banka ve hesap tipleri:
- **VakıfBank Kredi Kartı** (Ana kart 4775, 2853, 0187 Troy ve bağlı ek/sanal kartlar)
- **VakıfBank Vadesiz TL Hesap Hareketleri** (PDF / Excel - 51 işlem, virman/FAST temizleme, transfer etiketleme)
- **Ziraat Bankkart** (1040 ana kart / 9469 sanal kart - temiz payee ve işlem notu)
- **CEPTETEB Dijital Kredi Kartı** (7433 ana kart / 2464 sanal kart - taksit ve ilk işlem tarihi ayrıştırma)
- **Burgan Bank ON Dijital Kredi Kartı** (3055 ana kart / 4000 sanal kart - kampanya iadesi, sanal kart etiketleme, Moka yetkilendirme iptal/iade çifti eleme)
- **MoneyPay Hesap Dökümü** (7437480 hesap no - 22 işlem, harcama/yükleme ayrıştırma, dekont no ile mükerrerlik koruması)

---

## ✅ Tamamlanan Özellikler

### 1. Ekstre Ayrıştırma ve Koordinat Motoru (`src/core/pdf-extractor.ts`)
- `pdftotext -tsv` kelime bounding-box koordinatları kullanılarak sayfa düzeni kaymalarından etkilenmeyen tablo ayrıştırıcı geliştirildi.
- Finansal hareketler ile puan/kampanya satırları (finansal olmayan kayıtlar) birbirinden kusursuz şekilde ayrıldı.
- Açılış bakiyesi satırları ("Önceki Dönem Hesap Özeti Bakiyeniz") filtrelendi.

### 2. Akıllı Normalizasyon ve Alacaklı Temizleme (`src/core/normalizer.ts`)
- **Taksit Temizleme:** `IKEA ANKARA MAPA MOB 6. Taksit` gibi kayıtlardan taksit numarası ayıklanarak alacaklı `IKEA ANKARA MAPA MOB` olarak sadeleştirildi (Actual Budget otomatik kategori kuralları ile tam uyumlu).
- **Taksit Tarih Öteleme (Recurring Schedule Uyumu):** İlk alışveriş tarihi eski olan taksitli harcamalar, taksit numarasına göre `(N - 1)` ay ileri ötelenerek ilgili dönemin tarihine çekildi (ör. 13.05.2026 tarihli 6. Taksit -> 13.10.2026). Orijinal alışveriş tarihi notlara `[İlk İşlem: DD.MM.YYYY]` olarak eklendi.
- **Puan & Sıfır Tutar Filtreleme:** 0 TL'lik satırlar (`Worldpuan Transferi +0,00`) ve karşılıklı puan kullanım/iade satırları finansal kirlilik yaratmaması için elendi.
- **Karşılıklı İptal/İade Çiftlerini Eleme:** Aynı ekstre dönemi içinde hem taksiti hem iadesi yansıyan (ör. Media Markt 5. Taksit -6.066,50 TL ve 5. İade +6.066,50 TL) net etkisi 0 TL olan karşılıklı işlemler Actual Budget'ta kafa karışıklığı yaratmaması için otomatik elendi (`--keep-refund-pairs` bayrağı ile istenirse korunabilir).
- **Zengin Notlar:** Taksit detayı ve kalan taksit (`6. Taksit (Kalan: Son Taksit)`), ilk işlem tarihi ve kart numarası işlem notlarına aktarıldı.
- **Çoklu Kart Desteği:** Ana kart (4775) ve ek/sanal kartlar (2300, 2272) otomatik tespit edildi; ana kart işlemleri sade bırakılırken ek/sanal kart harcamaları notlarda `[Kart: ...2300]` şeklinde etiketlendi.
- **Tutar İşaretleri:** Actual Budget konvansiyonuna uygun olarak harcamalar negatif (`-`), iade/indirim/ödemeler pozitif (`+`) işaretlendi.
- **Mükerrerlik Koruması (Deduplication):** Her işlem için tarih, tutar, kart ve açıklamaya dayalı deterministik tekil `imported_id` (`vb-...`) üretildi.

### 3. Çıktı Formatları (`src/exporters/`)
- **OFX (Open Financial Exchange 1.02):** Bankacılık standardında dosya üretimi. Actual Budget web/mobil arayüzünde "Import" tıklandığında sütun sormadan anında tanınır.
- **CSV (RFC 4180):** Excel/Numbers ile açılabilen, Türkçe karakter destekli UTF-8 BOM içeren `Date,Payee,Notes,Amount` tablosu.

### 4. Actual Budget API Entegrasyonu (`src/importers/actual-api-importer.ts`)
- `@actual-app/api` üzerinden doğrudan Actual Budget sunucusuna bağlanarak veritabanına aktarım desteği.
- Komşu `actual-mcp/.env` dosyasındaki kimlik bilgilerini otomatik algılama.
- Güvenli simülasyon modu (`--dry-run`).
- Hedef kredi kartı hesabını (4775 veya VakıfBank) otomatik tanıma veya `--account-id` ile parametrik belirleme.
- Borç ödemesi satırını hariç tutma seçeneği (`--skip-payments`).

### 5. macOS Hızlı Eylemler & Otomasyon Betikleri (`scripts/`)
- **Tek Tıkla OFX Dönüştürme (`scripts/convert-to-ofx.sh`):** Finder'da PDF'e sağ tık $\rightarrow$ Hızlı Eylemler $\rightarrow$ "Actual OFX'e Çevir" ile anında OFX üretimi ve macOS sesli bildirim.
- **Tek Tıkla Doğrudan API Yükleme (`scripts/import-to-actual.sh`):** Finder üzerinden doğrudan Actual Budget veritabanına tek hareketle aktarım.
- **NVM & Ortam İzolasyonu:** Automator'ın kısıtlı grafik arayüz ortamında Node.js, npm, nvm ve poppler (`pdftotext`) yollarını otomatik yükleyen sağlam ortam tespiti.
- **Kapsamlı Kılavuz (`scripts/README.md`):** Automator ve Kısayollar kurulumu, klavye kısayolu atama ve sorun giderme yönergeleri.

---

## 📊 Doğrulama ve Test Sonuçları

`ekstre örnekleri/` dizinindeki **6 aylık gerçek VakıfBank ekstreleri** üzerinde tam uçtan uca doğrulama yapılmıştır. Tüm ekstrelerde hesaplanan harcama ve ödemeler, bankanın bastığı orijinal döküm ile **kuruşu kuruşuna (0.00 TL fark)** eşleşmektedir:

| Ekstre Dosyası | Kesim Tarihi | Orijinal Dönem Harcaması | Hesaplanan Harcama | Fark | Orijinal Ödemeler | Hesaplanan Ödemeler | Fark | Aktarılan İşlem | Elenen Çift | Durum |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `VakifBankKrediKartiHesapOzeti 5.pdf` | 05.06.2026 | 129.426,08 TL | 129.426,08 TL | **0,00 TL** | 114.419,31 TL | 114.419,31 TL | **0,00 TL** | 66 | 2 çift (4 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 6.pdf` | 06.07.2026 | 140.279,74 TL | 140.279,74 TL | **0,00 TL** | 129.676,08 TL | 129.676,08 TL | **0,00 TL** | 73 | 4 çift (8 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 4.pdf` | 07.08.2026 | 142.719,85 TL | 142.719,85 TL | **0,00 TL** | 140.279,74 TL | 140.279,74 TL | **0,00 TL** | 94 | 5 çift (10 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 3.pdf` | 05.09.2026 | 189.720,05 TL | 189.720,05 TL | **0,00 TL** | 140.080,10 TL | 140.080,10 TL | **0,00 TL** | 85 | 4 çift (8 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti.pdf` | 05.10.2026 | 159.180,11 TL | 159.180,11 TL | **0,00 TL** | 192.259,80 TL | 192.259,80 TL | **0,00 TL** | 63 | 5 çift (10 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 2.pdf` | 06.11.2026 | 207.018,74 TL | 207.018,74 TL | **0,00 TL** | 159.280,11 TL | 159.280,11 TL | **0,00 TL** | 98 | 4 çift (8 işlem) | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 7.pdf` | 06.11.2026 | 5.330,50 TL | 5.330,50 TL | **0,00 TL** | 0,00 TL | 0,00 TL | **0,00 TL** | 2 | - | ✅ Doğrulandı |
| `VakifBankKrediKartiHesapOzeti 8.pdf` | 06.11.2026 | 27.900,82 TL | 27.900,82 TL | **0,00 TL** | 0,00 TL | 0,00 TL | **0,00 TL** | 26 | - | ✅ Doğrulandı |
| `00158007301313194.pdf` (Vakıf Vadesiz) | 16.10.2026 | - | Giriş: 400.469,47 TL | **0,00 TL** | - | Çıkış: 399.520,53 TL | **0,00 TL** | 51 | Kapanış: 979,85 TL | ✅ Doğrulandı |
| `BKK_20261006_H_TL_19978639.PDF` (CEPTETEB) | 06.10.2026 | 10.617,51 TL | 10.617,51 TL | **0,00 TL** | 10.617,52 TL | 10.617,52 TL | **0,00 TL** | 3 | - | ✅ Doğrulandı |
| `Z261105CBKKMCP161289.pdf` (Ziraat Bankkart) | 05.11.2026 | 1.624,49 TL | 1.624,49 TL | **0,00 TL** | 31.129,67 TL | 31.129,67 TL | **0,00 TL** | 11 | - | ✅ Doğrulandı |
| `Kredi Kartı Hesap Özeti.pdf` (Burgan ON Dijital) | 07.11.2026 | 119,99 TL | 119,99 TL | **0,00 TL** | 119,99 TL | 119,99 TL | **0,00 TL** | 3 | 1 çift (2 işlem) | ✅ Doğrulandı |
| `MoneyPay Hesap Dökümü.pdf` (MoneyPay) | 06.12.2026 | - | Giriş: 6.500,00 TL | **0,00 TL** | - | Çıkış: 4.024,89 TL | **0,00 TL** | 22 | Kapanış: 2.481,81 TL | ✅ Doğrulandı |

### Birim & Uçtan Uca Testler
- Toplam Test Dosyası: 14
- Toplam Test: 104
- Başarı Oranı: %100 (`14 passed`, `104 passed`)
- TypeScript Tip Denetimi: 0 hata (`tsc --noEmit` başarılı)

---

## 🔒 Güvenlik ve Kurallar
- Kullanıcı onayı ve testi olmadan **hiçbir commit işlemi yapılmaz**.
- Gerçek finansal veritabanı işlemlerinde önce `--dry-run` ile kontrol önerilir.
