# Actual Budget VakıfBank Ekstre İçe Aktarma Aracı (Statement Importer)

VakıfBank kredi kartı hesap özeti (ekstre) PDF dosyalarını otomatik olarak ayrıştırıp [Actual Budget](https://actualbudget.com/) ile uyumlu **CSV** ve **OFX** formatlarına dönüştüren, ayrıca istenirse doğrudan Actual Budget API üzerinden içeri aktaran CLI aracı.

👉 **[📊 Proje Durumu (STATUS.md)](./STATUS.md)** | **[🧭 Yol Haritası (ROADMAP.md)](./ROADMAP.md)**

---

## Özellikler

- **Hassas ve Doğrulanmış Ayrıştırma:**
  - PDF kelime koordinatları (TSV bounding box) üzerinden sütun analizi yapar.
  - Harcamalar, taksitler, iadeler, alışveriş indirimleri ve borç ödemelerini kuruşu kuruşuna doğru tespit eder.
  - Worldpuan ve kampanya puan satırlarını (finansal olmayan satırları) ve açılış bakiyesini otomatik olarak filtreler.
- **Akıllı Temizleme & Kategori Kuralları:**
  - `IKEA ANKARA MAPA MOB 6. Taksit` gibi kayıtlardan taksit ekini ayıklar (`Payee: IKEA ANKARA MAPA MOB`). Bu sayede Actual Budget'ın otomatik kategori kuralları bozulmadan çalışır.
  - Taksit ve kalan taksit detaylarını (`6. Taksit (Kalan: Son Taksit)`) işlem notlarına (`Notes`) yazar.
- **Çoklu Kart & Ek Kart Desteği:**
  - Aynı ekstrede yer alan ana kart ve ek/sanal kartları (`4775`, `2300`, `2272`) tanır.
  - Ek/sanal karttan yapılan harcamaları işlem notunda `[Kart: ...2300]` şeklinde etiketler.
- **Çift Format Çıktı:**
  - **CSV (RFC 4180):** Excel ve Numbers ile tam uyumlu Türkçe UTF-8 BOM destekli tablo.
  - **OFX (Open Financial Exchange):** Bankacılık standardı; Actual Budget arayüzüne sürüklendiğinde sütun eşleştirmesi bile sormadan tek tıkla yüklenir.
- **Doğrudan Actual Budget API Aktarımı (`--import`):**
  - `@actual-app/api` üzerinden Actual Budget hesabınıza bağlanır.
  - Mükerrer aktarımı önlemek için her işlem için tekil `imported_id` üretir (reconciliation).
  - `--dry-run` seçeneği ile veritabanına yazmadan önce simülasyon sunar.

---

## Kurulum

Gereksinimler:
- Node.js v18 veya üzeri
- `pdftotext` (macOS için `brew install poppler` ile kurulabilir)

Bağımlılıkları yüklemek için:
```bash
npm install
```

---

## Kullanım

### 1. Temel Dönüştürme (CSV ve OFX Üretme)
Ekstrenizin olduğu dizinde hem `.actual.csv` hem de `.actual.ofx` dosyaları oluşturulur:
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf"
```

### 2. Borç Ödemesini Hariç Tutma (`--skip-payments`)
Kredi kartı borç ödemelerinizi vadesiz hesabınızdan zaten "Transfer" olarak işlediyseniz, mükerrer kayıt oluşmasını engellemek için:
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --skip-payments
```

### 3. İptal/İade Çiftlerini Korumak (`--keep-refund-pairs`)
Varsayılan olarak aynı ekstre içindeki karşılıklı iptal/iade işlemleri (ör. Media Markt 5. Taksit ve 5. İade) elenir. Eğer bu kayıtların da dosyada görünmesini isterseniz:
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --keep-refund-pairs
```

### 3. Farklı Çıktı Dizini Belirtme
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" -o ./ciktilar
```

### 4. Sadece CSV veya Sadece OFX Üretme
```bash
# Sadece CSV
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --format csv

# Sadece OFX
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --format ofx
```

### 5. Doğrudan Actual Budget'a Yükleme (Otomatik Aktarım)

Öncelikle Actual Budget kimlik bilgilerinizi tanımlayın (komşu `actual-mcp/.env` dosyasındaki bilgiler otomatik algılanır veya bu dizinde bir `.env` oluşturabilirsiniz):
```env
ACTUAL_SERVER_URL=https://actual.example.com
ACTUAL_PASSWORD=your_actual_password
ACTUAL_BUDGET_SYNC_ID=your_budget_sync_id
```

**Önizleme (Dry Run - Gerçek veriyi değiştirmeden test et):**
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --import --dry-run
```

**Gerçek İçe Aktarma:**
```bash
npm start -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf" --import
```

---

## 🖱️ macOS Tek Tıkla Kullanım (Finder Sağ Tık / Automator)

Terminal açmadan, Mac Finder üzerinden herhangi bir PDF ekstresine sağ tıklayıp **Hızlı Eylemler (Quick Actions)** menüsünden tek hareketle çalıştırmak için:

1. **Automator** uygulamasını açıp **Yeni Belge ➔ Hızlı Eylem (Quick Action)** seçin.
2. Üstten *İş akışının aldığı geçerli öğeler:* **PDF dosyaları**, *Bulunduğu yer:* **Finder.app** yapın.
3. **Kabuk Betiği Çalıştır (Run Shell Script)** eylemini ekleyin (`/bin/bash`, girdi: `bağımsız değişken olarak`).
4. Kod kutusuna yapıştırın:
   ```bash
   /Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/convert-to-ofx.sh "$@"
   ```
5. `Cmd + S` ile **`Actual OFX'e Çevir`** adıyla kaydedin.

> Detaylı kurulum adımları, bildirim ayarları ve doğrudan Actual'e aktarma seçeneği için:  
> 📖 [**scripts/README.md - Automator Kurulum Kılavuzu**](file:///Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/README.md)

---

## Test ve Doğrulama

### 1. Tutarlılık Denetimi (Audit Verifier)
Oluşan `.actual.csv` ve `.actual.ofx` dosyalarının orijinal PDF'lerdeki banka dökümü ile kuruşu kuruşuna tutup tutmadığını tek komutla denetleyin:
```bash
# Tüm ekstreleri doğrula:
npm run verify

# Belirli bir ekstreyi doğrula:
npm run verify -- "ekstre örnekleri/VakifBankKrediKartiHesapOzeti 2.pdf"
```

### 2. Otomatik Birim Testleri
```bash
# Tüm birim testlerini çalıştır
npm test

# TypeScript tip kontrolü
npm run type-check
```
