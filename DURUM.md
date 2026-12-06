# 🧭 Proje Durum Raporu (`DURUM.md`)

**Proje:** `ekstre2ofx` *(geçiş adı: `ekstre2actual`)*  
**Sürüm:** `v1.1.0`  
**Son Güncelleme:** 2026-12-06  
**Aktif Dal:** `main`  
**Aktif Faz:** Faz 1 — Çapraz Platform Saf JS Motor, `ekstre2ofx` Geçişi & Sağ Tık Menü *(Keşif Mülakatı Bekleniyor)*  

---

## 📊 Genel İlerleme Özeti

- **Tamamlanan Fazlar:** Faz 0 (`v1.1.0` — Çekirdek CLI + 6 Banka Adaptörü + OFX/CSV + Verifier)
- **Aktif Görev:** SDD yapısına geçiş tamamlandı; GitHub private repo yüklemesi sonrası Faz 1 keşif mülakatı başlatılacak.
- **Tip Denetimi:** `npm run type-check` (`tsc --noEmit`) — 0 hata.
- **Test Durumu:**
  - Çekirdek birim testleri (`normalizer`, `filename-generator`, `csv-exporter`, `ofx-exporter`, `actual-api-importer` vb.) bağımsız çalışır.
  - Adaptör ve çoklu ekstre doğrulama testleri (`9` test dosyası) yerel `ekstre örnekleri/` dizini mevcut olduğunda tam uçtan uca doğrulama yapar (Faz 1'de sentetik CI fixture'ları eklenecektir).

---

## 🏦 Desteklenen Banka ve Hesap Türleri

| Banka / Kurum | Hesap Türü | Öne Çıkan Özellikler |
| :--- | :--- | :--- |
| **VakıfBank** | Kredi Kartı | Çift sayı formatı, ana/ek/sanal kart ayrımı, taksit tarih öteleme, iade çifti eleme |
| **VakıfBank** | Vadesiz TL (PDF/XLSX) | FAST/virman temizleme, kredi kartı borç ödemesi transfer etiketleme, bakiye mutabakatı |
| **Ziraat Bankası** | Bankkart (Kredi Kartı) | Ana/sanal kart kırılımı, temiz payee ve işlem notu |
| **CEPTETEB** | Dijital Kredi Kartı | Taksit ve ilk işlem tarihi ayrıştırma, sanal kart etiketleme |
| **Burgan Bank ON Dijital** | Kredi Kartı | Kampanya iadesi, sanal kart etiketleme, iptal/iade çifti eleme |
| **MoneyPay** | Hesap Dökümü | Harcama/yükleme ayrıştırma, dekont numarası ile mükerrerlik koruması |

---

## 📌 Son Yapılan İşlemler

- Proje Spec-Driven Development (SDD) yapısına geçirildi (`AGENTS.md`, `docs/SPEC.md`, `docs/TASKS.md`, `DURUM.md`, `GUNLUK.md`).
- Gerçek banka ekstreleri (`ekstre örnekleri/`) Git geçmişinden tamamen temizlendi, `.gitignore` güncellendi ve `master` dalı `main` olarak yeniden adlandırıldı.
- Açık kaynak hazırlığı için `MIT` `LICENSE` ve `.env.example` eklendi; dokümanlardaki mutlak yerel yollar genelleştirildi.

---

## 🎯 Sıradaki Öncelikli Adımlar

1. Çalışma ağacındaki SDD değişikliklerinin kullanıcı tarafından incelenip commit onayının verilmesi ve GitHub'a (`private`) yüklenmesi.
2. **Faz 1** için 5–7 soruluk keşif mülakatının başlatılması (`pdfjs-dist` geçişi, kişisel sabitlerin dışsallaştırılması, `ekstre2ofx` isimlendirme ve sağ tık menü kurulumları).
