# 📝 Görev Listesi (`docs/TASKS.md`)

**Proje:** `ekstre2ofx` *(eski/geçiş adı: `ekstre2actual`)*  
**Metodoloji:** Spec-Driven Development (SDD)  

---

## ✅ Tamamlanan Faz: Faz 0 — Çekirdek CLI & 6 Banka Adaptörü (`v1.1.0`)

- [x] **Görev 0.1:** Koordinat tabanlı PDF ayrıştırıcı (`pdftotext -tsv`) ve çift sayı formatı desteği.
- [x] **Görev 0.2:** Evrensel belge algılayıcı (`detector.ts`) ve standart dosya adlandırma (`YYYY-MM_Banka_HesapNo`).
- [x] **Görev 0.3:** 6 banka adaptörü (VakıfBank KK, VakıfBank Vadesiz, Ziraat Bankkart, CEPTETEB, Burgan ON Dijital, MoneyPay).
- [x] **Görev 0.4:** OFX 1.02 ve RFC 4180 CSV üreticileri + `verifier.ts` tutarlılık denetleyicisi.
- [x] **Görev 0.5:** Opsiyonel API aktarım eklentisi (`--import`) ve macOS Finder Quick Action betikleri.
- [x] **Görev 0.6:** SDD yapısına geçiş, Git geçmişi gizlilik temizliği, `MIT` `LICENSE` ve `.env.example` eklenmesi.

---

## 🎯 Aktif Faz: Faz 1 — Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü

- [ ] **Görev 1.1: Faz 1 Keşif Mülakatı & Spec-Gate Onayı**
  - **Açıklama:** `pdfjs-dist` mimarisi, konfigürasyon şeması ve sağ tık menü kapsamı için 5–7 soruluk mülakatın tamamlanıp `docs/SPEC.md` onayının alınması.
  - **Kabul Kriteri:** Kullanıcı Spec-Gate onayı vermiş olmalı ve `feature/faz-1-cross-platform` dalı açılmış olmalı.
  - **Durum:** Bekliyor

- [ ] **Görev 1.2: Saf JS Koordinat Motoru (`pdfjs-dist`)**
  - **Açıklama:** `pdftotext` (`poppler`) çağrılarının tüm adaptörlerde ve algılayıcıda saf JS `pdfjs-dist` koordinat çıkarıcısı ile değiştirilmesi.
  - **Kabul Kriteri:** macOS, Linux ve Windows'ta harici `poppler` kurulumu olmadan tüm ekstreler `0.00 TL` farkla ayrıştırılmalı.
  - **Durum:** Bekliyor

- [ ] **Görev 1.3: Kişisel Sabitlerin Dışsallaştırılması & `ekstre2ofx` İsim Geçişi**
  - **Açıklama:** Kod içi kişisel sabitlerin (varsayılan kart/hesap numaraları, özel maaş/kurum kuralları, komşu `.env` referansı) config/kural yapısına alınması; `package.json` ve CLI'ın `ekstre2ofx` adına geçirilmesi (`ekstre2actual` alias desteğiyle).
  - **Kabul Kriteri:** Kaynak kodda kişisel sabit kalmamalı; `npx ekstre2ofx` çalışır olmalı.
  - **Durum:** Bekliyor

- [ ] **Görev 1.4: Sentetik Test Fixture'ları & GitHub Actions CI**
  - **Açıklama:** Gerçek banka PDF'i olmadan tüm adaptör ve akışları test eden anonim sentetik fixture testlerinin eklenmesi ve GitHub Actions CI iş akışının kurulması.
  - **Kabul Kriteri:** Temiz bir klonda `npm test` ve `npm run type-check` %100 yeşil geçmeli.
  - **Durum:** Bekliyor

- [ ] **Görev 1.5: Çapraz Platform Sağ Tık "OFX'e Dönüştür" Menü Kurulumları**
  - **Açıklama:** İsteğe bağlı 1–2 tık kurulumla macOS Quick Action, Windows Explorer (`.reg`/SendTo) ve Linux (Nautilus/Dolphin/Nemo) sağ tık bağlam menüsü desteği.
  - **Kabul Kriteri:** Her 3 işletim sisteminde sağ tık menüsünden tek tıkla OFX üretilebilmeli.
  - **Durum:** Bekliyor

---

## ⏳ Gelecek Fazlar

- [ ] **Faz 2: Tarayıcı & Yerel Web Arayüzü** (Kurulumsuz sürükle-bırak dönüştürme, `npx ekstre2ofx ui`)
- [ ] **Faz 3: Tanımlanamayan Ekstre Bildirimi, Onaylı Telemetri & PDF Gönderimi** (`known_bank_parse_failed` vs `unknown_bank`, açık onaylı serverless relay)
- [ ] **Faz 4: Yeni Bankalar, Şifreli PDF & Halka Açık Yayın** (`--pdf-password`, Garanti/İş/Yapı Kredi/Enpara, İngilizce `README.md`)
