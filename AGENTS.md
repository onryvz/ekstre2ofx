# 📜 SDD Anayasası & Geliştirici Rehberi (`ekstre2ofx`)

Bu belge, **`ekstre2ofx`** (eski/CLI paket adı: `ekstre2actual`) projesinin **tek doğruluk kaynağı (Single Source of Truth)** olan geliştirme anayasası ve teknik rehberidir. Proje, **Spec-Driven Development (SDD)** metodolojisi ile yürütülür.

---

## 🧭 I. WHY (Neden Spec-Driven Development?)

1. **Karmaşıklık Yönetimi:** Banka ekstre ayrıştırıcıları düzen kaymalarına ve sınır durumlarına duyarlıdır. Kod yazılmadan önce mimari, koordinat modeli ve kabul kriterleri netleştirilir.
2. **Sıfır Hata & Regresyon Önleme:** "Önce Spec, Sonra Kod" ilkesiyle mevcut çalışan banka adaptörlerinin bozulması engellenir.
3. **Ajan & Oturum Sürekliliği:** Geliştirici veya yapay zeka oturumu değiştiğinde tüm bağlam `AGENTS.md`, `docs/SPEC.md`, `docs/TASKS.md`, `DURUM.md` ve `GUNLUK.md` üzerinden kesintisiz devredilir.

---

## 🏛️ II. WHAT (SDD Anayasal Kuralları)

Aşağıdaki kurallar tavsiye değil, uyulması zorunlu anayasal kurallardır:

### 1. Spec-Gate (Spesifikasyon Kapısı)
- `docs/SPEC.md` güncellenip **kullanıcıdan açık onay alınmadan** `src/` veya `tests/` altında yeni özellik, davranış değişikliği veya kırıcı refactoring YAZILAMAZ.
- Onaysız yazılan kaynak kod değişiklikleri geçersiz sayılır.

### 2. Özellik Öncesi 5-7 Soruluk Keşif Mülakatı
- Yeni bir faz, banka adaptörü veya mimari değişiklik istendiğinde doğrudan kod yazmaya geçilmez.
- Mimari, veri modeli, UI/UX, gizlilik ve sınır durumlarını netleştirmek için kullanıcıya **5 ila 7 soruluk odaklı mülakat** yöneltilir.

### 3. Git Dal Disiplini (Branching Strategy)
- `main` dalı korumalıdır; doğrudan `main` üzerine geliştirme yapılamaz.
- Yeni özellikler `feature/<ozellik-adi>`, hata düzeltmeleri `fix/<hata-adi>`, altyapı/dokümantasyon işleri `chore/<is-adi>` dallarında yapılır.

### 4. Senkronizasyon Üçlüsü
- Tamamlanan her görev veya faz adımı sonrası şu üç dosya eş zamanlı güncellenir:
  - `docs/TASKS.md`: Görev `[x]` yapılır ve kısa sonuç notu eklenir.
  - `DURUM.md`: Güncel sürüm, dal, faz ve test durumu işlenir.
  - `GUNLUK.md`: Tarihli ve özetli günlük kaydı düşülür.

### 5. Kullanıcı Onaylı Commit & Push
- Kullanıcı test edip açık onay vermeden (`commitle`, `onaylıyorum` vb.) **ASLA `git commit` veya `git push` YAPILAMAZ**.
- Testlerin yeşil olması commit atmak için tek başına yeterli değildir.

### 6. Mühendislik, Kalite ve Gizlilik Kuralları
- **500 Satır Sınırı:** Hiçbir kaynak, test veya dokümantasyon dosyası **500 satırı** aşamaz; gerektiğinde modüllere bölünür.
- **Test Disiplini:** Her modül için eş konumlu Vitest birim testi (`*.test.ts`) yazılır (mutlu yol, sınır durumları, hata durumları). Her kod değişikliği sonrası `npm test` ve `npm run type-check` çalıştırılır.
- **Koordinat Tabanlı PDF Ayrıştırma:** Türk bankalarının PDF ekstreleri satır/sütun kaymaları içerir. Yapılandırılmamış ham metin üzerinde kırılgan string indeksleri yerine **bounding-box koordinatları** (`left`, `top`, `width`, `height` — mevcut `pdftotext -tsv`, Faz 1 hedefi saf JS `pdfjs-dist`) kullanılır.
- **Finansal Kurallar & Determinizm:**
  - Çift sayı formatı (`159,280.11` ve `207.018,74`) dinamik normalize edilir.
  - Harcamalar negatif (`-`), iade/gelir/ödemeler pozitif (`+`) işaretlenir.
  - Her işlem için tekrarlanabilir deterministik `importedId` üretilir.
  - Taksitli işlemlerde dönem tarihi öteleme ve aynı ekstre içi sıfır toplamlı iptal/iade çifti eleme (`--keep-refund-pairs` ile kapatılabilir) korunur.
- **Gizlilik & Açık Kaynak Güvenliği:** Gerçek banka ekstreleri (`ekstre örnekleri/`), kişisel hesap/kart numaraları, şahıs/kurum adları veya sunucu tokenları kaynak koda, test fixture'larına ya da dokümanlara kesinlikle işlenemez.
- **Dil:** Kod içi sembol adları hariç dokümantasyon ve kullanıcı iletişimi Türkçe (halka açık yayın fazında ek İngilizce dokümantasyon desteğiyle) yürütülür.

### 7. Oturum & Yerel Servis Disiplini
- Web UI / yerel servis geliştirildiğinde oturum sonunda arka plan süreçleri kapatılmalı ve kullanıcıya verilen `localhost` adresleri tıklanabilir Markdown bağlantısı (`[http://localhost:PORT](http://localhost:PORT)`) olmalıdır.

---

## 🛠️ III. HOW (SDD Yaşam Döngüsü)

```mermaid
flowchart TD
    A["1. Yeni Istek Gelir"] --> B["2. AGENTS.md ve DURUM.md Oku"]
    B --> C["3. 5-7 Soruluk Kesif Mulakati"]
    C --> D["4. docs/SPEC.md Taslagini Guncelle"]
    D --> E{"5. Kullanici Onayi (Spec-Gate)"}
    E -- "Revizyon" --> C
    E -- "Onaylandi" --> F["6. docs/TASKS.md Guncelle"]
    F --> G["7. feature/... Dalini Ac"]
    G --> H["8. TDD & Gelistirme (max 500 satir)"]
    H --> I["9. npm test & npm run type-check"]
    I --> J["10. TASKS.md, DURUM.md, GUNLUK.md Guncelle"]
    J --> K{"11. Kullanici Commit Onayi"}
    K -- "Onaylandi" --> L["12. git commit"]
```

---

## 🧱 Proje Özeti ve Modül Haritası

- **Proje Adı:** `ekstre2ofx` *(mevcut `package.json` / CLI adı Faz 1'e kadar `ekstre2actual`)*
- **Amaç:** Türk bankalarının PDF/XLSX hesap ve kredi kartı ekstrelerini **OFX 1.02** ve **RFC 4180 CSV** formatlarına dönüştüren çapraz platform araç (opsiyonel doğrudan API aktarım eklentisi ile).
- **Teknoloji Yığını:** TypeScript (ESM / NodeNext), Node.js, `commander`, `poppler` (`pdftotext -tsv`, Faz 1'de `pdfjs-dist` ile değiştirilecek), `vitest`, opsiyonel `@actual-app/api`.

```text
├── AGENTS.md                  # Tek doğruluk kaynağı: SDD Anayasası ve teknik rehber
├── DURUM.md                   # Anlık proje durumu, aktif dal ve faz özeti
├── GUNLUK.md                  # Tarihsel geliştirme günlüğü
├── README.md                  # Kullanıcı kılavuzu
├── LICENSE                    # MIT Lisansı
├── .env.example               # Opsiyonel API aktarımı ortam değişkenleri şablonu
├── docs/
│   ├── SPEC.md                # Detaylı ürün ve mimari spesifikasyon
│   └── TASKS.md               # Atomik görev takip listesi
├── scripts/                   # Masaüstü sağ tık / hızlı işlem betikleri
└── src/
    ├── cli.ts                 # CLI giriş noktası ve algılayıcı yönlendirmesi
    ├── verifier.ts            # PDF / CSV / OFX tutarlılık denetleyicisi
    ├── core/                  # types, detector, pdf-extractor, normalizer, filename-generator
    ├── adapters/              # vakifbank-checking, ziraat, teb, on-dijital, moneypay
    ├── exporters/             # csv-exporter (RFC 4180 + BOM), ofx-exporter (OFX 1.02)
    └── importers/             # actual-api-importer (opsiyonel eklenti)
```

---

## 🚀 Temel Komutlar

```bash
# Birim ve entegrasyon testlerini çalıştır
npm test

# TypeScript tip kontrolü
npm run type-check

# Ekstre dönüştürme (CSV + OFX)
npm start -- "<ekstre-yolu.pdf>"

# Ödeme satırlarını hariç tutarak dönüştürme
npm start -- "<ekstre-yolu.pdf>" --skip-payments

# PDF / CSV / OFX tutarlılık denetimi
npm run verify -- "<ekstre-yolu.pdf>"
```
