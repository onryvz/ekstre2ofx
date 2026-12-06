# ekstre2ofx 💳 ➔ 📊

> **Türk Bankaları için OFX 1.02 & CSV Ekstre Çevirici** *(eski/geçiş adı: `ekstre2actual`)*  
> Türk bankalarının kredi kartı ve vadesiz hesap özeti (PDF/XLSX) dosyalarını otomatik ayrıştırıp **OFX 1.02** ve **RFC 4180 CSV** formatlarına dönüştüren açık kaynaklı araç. Üretilen çıktılar Actual Budget, Firefly III, GnuCash, YNAB, MoneyMoney, Excel ve Numbers gibi tüm standart OFX/CSV destekli yazılımlarla uyumludur.

👉 **[📊 Proje Durumu (DURUM.md)](./DURUM.md)** | **[📋 Spesifikasyon (docs/SPEC.md)](./docs/SPEC.md)** | **[📝 Görevler (docs/TASKS.md)](./docs/TASKS.md)**

---

## 🏦 Desteklenen Banka ve Hesap Türleri

- **VakıfBank Kredi Kartı** (ana kart ve bağlı ek/sanal kart kırılımları)
- **VakıfBank Vadesiz TL Hesap Hareketleri** (PDF / XLSX)
- **Ziraat Bankası Bankkart**
- **CEPTETEB Dijital Kredi Kartı**
- **Burgan Bank ON Dijital Kredi Kartı**
- **MoneyPay Hesap Dökümü**

---

## ✨ Özellikler

- **Koordinat Tabanlı Hassas Ayrıştırma:** PDF kelime koordinatları (`pdftotext -tsv` bounding-box) üzerinden sütun analizi yapar; sayfa/düzen kaymalarından etkilenmez.
- **Akıllı Normalizasyon:**
  - `MAĞAZA 6. Taksit` gibi kayıtlardan taksit ekini ayıklayarak temiz alacaklı (`Payee`) üretir ve taksit detaylarını notlara (`Notes`) taşır.
  - Taksitli işlemlerde döneme uygun tarih öteleme uygular ve orijinal alışveriş tarihini notlarda saklar.
  - Puan/0 TL satırlarını ve aynı ekstre içindeki net etkisi sıfır olan iptal/iade çiftlerini otomatik eler (`--keep-refund-pairs` ile korunabilir).
- **Çoklu Kart & Mükerrerlik Koruması:** Ek/sanal kart harcamalarını notlarda etiketler; her işlem için deterministik tekil `imported_id` (`FITID`) üretir.
- **Çift Format Çıktı (`YYYY-MM_Banka_HesapNo`):**
  - **OFX 1.02:** Finans uygulamalarına sürüklendiğinde sütun eşleştirmesi gerektirmeden doğrudan tanınır.
  - **CSV (RFC 4180):** UTF-8 BOM desteğiyle Excel ve Numbers'ta Türkçe karakter sorunu olmadan açılır.

---

## ⚙️ Kurulum

Gereksinimler:
- **Node.js** v18 veya üzeri
- **`pdftotext`** (macOS: `brew install poppler`, Ubuntu/Debian: `sudo apt install poppler-utils`, Windows: `poppler` — *Faz 1 ile bu harici bağımlılık saf JS motoruyla kaldırılacaktır*)

Bağımlılıkları yüklemek için:
```bash
npm install
```

---

## 🚀 Kullanım

### 1. Temel Dönüştürme (CSV ve OFX Üretme)
Ekstrenizin bulunduğu dizinde standart adlandırılmış `.csv` ve `.ofx` dosyaları oluşturulur:
```bash
npm start -- "./ekstreler/ornek-ekstre.pdf"
```

### 2. Borç Ödemesini Hariç Tutma (`--skip-payments`)
Kredi kartı borç ödemelerini vadesiz hesabınızdan zaten transfer olarak işlediyseniz mükerrer kaydı önlemek için:
```bash
npm start -- "./ekstreler/ornek-ekstre.pdf" --skip-payments
```

### 3. İptal/İade Çiftlerini Koruma (`--keep-refund-pairs`)
```bash
npm start -- "./ekstreler/ornek-ekstre.pdf" --keep-refund-pairs
```

### 4. Çıktı Dizini ve Format Seçimi
```bash
# Farklı çıktı dizini
npm start -- "./ekstreler/ornek-ekstre.pdf" -o ./ciktilar

# Yalnızca CSV veya yalnızca OFX
npm start -- "./ekstreler/ornek-ekstre.pdf" --format csv
npm start -- "./ekstreler/ornek-ekstre.pdf" --format ofx
```

---

## 🖱️ Masaüstü Sağ Tık ile Hızlı Dönüştürme (macOS)

macOS Finder üzerinden herhangi bir PDF ekstresine sağ tıklayıp **Hızlı Eylemler (Quick Actions)** menüsünden tek tıkla OFX üretmek için:

1. **Automator** uygulamasını açıp **Yeni Belge ➔ Hızlı Eylem (Quick Action)** seçin.
2. *İş akışının aldığı geçerli öğeler:* **PDF dosyaları**, *Bulunduğu yer:* **Finder.app** yapın.
3. **Kabuk Betiği Çalıştır (Run Shell Script)** eylemini ekleyin (`/bin/bash`, girdi: `bağımsız değişken olarak`).
4. Kod kutusuna proje dizin yolunuzu yazarak yapıştırın:
   ```bash
   <PROJE_DIZINI>/scripts/convert-to-ofx.sh "$@"
   ```
5. `Cmd + S` ile **`OFX'e Çevir`** adıyla kaydedin.

> Detaylı kurulum adımları ve klavye kısayolu yönergeleri için: [scripts/README.md](./scripts/README.md)

---

## 🔌 Opsiyonel Eklenti: Doğrudan API Aktarımı (`--import`)

İsteğe bağlı olarak desteklenen sunucu API'si üzerinden doğrudan aktarım yapmak isterseniz `.env.example` dosyasını kopyalayıp kendi bilgilerinizi tanımlayabilirsiniz:
```bash
cp .env.example .env
npm start -- "./ekstreler/ornek-ekstre.pdf" --import --dry-run
npm start -- "./ekstreler/ornek-ekstre.pdf" --import
```

---

## 🧪 Test ve Doğrulama

```bash
# Birim testlerini çalıştır
npm test

# TypeScript tip kontrolü
npm run type-check

# Yerel ekstreler üzerinde PDF/CSV/OFX tutarlılık denetimi
npm run verify -- "./ekstreler/ornek-ekstre.pdf"
```

---

## 📄 Lisans

Bu proje [MIT Lisansı](./LICENSE) altında lisanslanmıştır.
