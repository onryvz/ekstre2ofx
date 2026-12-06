# 📔 Geliştirme Günlüğü (`GUNLUK.md`)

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
