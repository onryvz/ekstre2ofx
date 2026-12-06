# 📝 Görev Listesi (`docs/TASKS.md`)

**Proje:** `ekstre2ofx`  
**Metodoloji:** Spec-Driven Development (SDD)  

---

## ✅ Tamamlanan Faz: Faz 0 — Çekirdek CLI & 6 Banka Adaptörü (`v1.1.0`)

- [x] **Görev 0.1:** Koordinat tabanlı PDF ayrıştırıcı ve çift sayı formatı desteği.
- [x] **Görev 0.2:** Evrensel belge algılayıcı (`detector.ts`) ve standart dosya adlandırma (`YYYY-MM_Banka_HesapNo`).
- [x] **Görev 0.3:** 6 banka adaptörü (VakıfBank KK, VakıfBank Vadesiz, Ziraat Bankkart, CEPTETEB, Burgan ON Dijital, MoneyPay).
- [x] **Görev 0.4:** OFX 1.02 ve RFC 4180 CSV üreticileri + `verifier.ts` tutarlılık denetleyicisi.
- [x] **Görev 0.5:** Opsiyonel API aktarım eklentisi (`--import`) ve macOS Finder Quick Action betikleri.
- [x] **Görev 0.6:** SDD yapısına geçiş, Git geçmişi gizlilik temizliği, `MIT` `LICENSE` ve `.env.example` eklenmesi.

---

## ✅ Tamamlanan Faz: Faz 1 — Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü

- [x] **Görev 1.1: Faz 1 Keşif Mülakatı & Spec-Gate Onayı** — 5 soruluk mülakat tamamlandı, `docs/SPEC.md` onaylandı ve `feature/faz-1-cross-platform` dalı açıldı.
- [x] **Görev 1.2: Saf JS Koordinat Motoru (`pdfjs-dist`)** — `src/core/pdf-reader.ts` ile tüm 6 adaptör, `detector.ts` ve `verifier.ts` saf JS'e geçirildi; `--legacy-pdftotext` / `--pdf-engine` desteği eklendi.
- [x] **Görev 1.3: Kişisel Sabitlerin Dışsallaştırılması & `ekstre2ofx` Geçişi** — `src/core/config.ts` (`--config`, `~/.ekstre2ofx.json`) eklendi; kişisel kart/kurum/env sabitleri kaldırıldı; paket ve CLI yalnızca `ekstre2ofx` yapıldı.
- [x] **Görev 1.4: Sentetik Test Fixture'ları & GitHub Actions CI** — `src/core/synthetic-adapters.test.ts` (6 adaptör) ve `.github/workflows/ci.yml` eklendi; `ekstre örnekleri/` testleri `skipIf` ile koşullandırıldı.
- [x] **Görev 1.5: macOS & Windows Sağ Tık "OFX'e Dönüştür" Menüleri** — `scripts/install-macos-quick-action.sh`, `scripts/windows/convert-to-ofx.bat` ve `scripts/windows/install-context-menu.ps1` eklendi.

---

## ⏳ Gelecek Fazlar

- [ ] **Faz 2: Tarayıcı & Yerel Web Arayüzü** (Kurulumsuz sürükle-bırak dönüştürme, `npx ekstre2ofx ui`)
- [ ] **Faz 3: Tanımlanamayan Ekstre Bildirimi, Onaylı Telemetri & PDF Gönderimi** (`known_bank_parse_failed` vs `unknown_bank`, açık onaylı serverless relay)
- [ ] **Faz 4: Yeni Bankalar, Şifreli PDF & Halka Açık Yayın** (`--pdf-password`, Garanti/İş/Yapı Kredi/Enpara, İngilizce `README.md`)
