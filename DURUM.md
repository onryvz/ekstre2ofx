# 🧭 Proje Durum Raporu (`DURUM.md`)

**Proje:** `ekstre2ofx`  
**Sürüm:** `v1.1.0`  
**Son Güncelleme:** 2026-12-06  
**Aktif Dal:** `feature/faz-1-cross-platform`  
**Aktif Faz:** Faz 1 Tamamlandı *(Commit & `main`'e birleştirme onayı bekleniyor)* — Sıradaki: Faz 2 (Web Arayüzü)  

---

## 📊 Genel İlerleme Özeti

- **Tamamlanan Fazlar:** Faz 0 (Çekirdek CLI + 6 Adaptör), Faz 1 (Saf JS `pdfjs-dist` Motoru + Konfigürasyon + Sentetik CI + Sağ Tık Menüleri)
- **Aktif Görev:** Faz 1 doğrulamalarının tamamlanması ve kullanıcı commit onayı.
- **Tip Denetimi:** `npm run type-check` (`tsc --noEmit`) — 0 hata.
- **Test Durumu:**
  - `src/core/synthetic-adapters.test.ts` ile tüm 6 banka adaptörü gerçek ekstre dosyası olmadan saf JS `pdfjs-dist` ile test edilmektedir.
  - Yerel `ekstre örnekleri/` dizini mevcutsa gerçek ekstre testleri de otomatik çalışır, yoksa `skipIf` ile atlanır.

---

## 🏦 Desteklenen Banka ve Hesap Türleri

| Banka / Kurum | Hesap Türü | Öne Çıkan Özellikler |
| :--- | :--- | :--- |
| **VakıfBank** | Kredi Kartı | Çift sayı formatı, ana/ek/sanal kart ayrımı, taksit tarih öteleme, iade çifti eleme |
| **VakıfBank** | Vadesiz TL (PDF/XLSX) | FAST/virman temizleme, kredi kartı borç ödemesi transfer etiketleme, özel `payeeRules` |
| **Ziraat Bankası** | Bankkart (Kredi Kartı) | Ana/sanal kart kırılımı, temiz payee ve işlem notu |
| **CEPTETEB** | Dijital Kredi Kartı | Taksit ve ilk işlem tarihi ayrıştırma, sanal kart etiketleme |
| **Burgan Bank ON Dijital** | Kredi Kartı | Kampanya iadesi, sanal kart etiketleme, iptal/iade çifti eleme |
| **MoneyPay** | Hesap Dökümü | Harcama/yükleme ayrıştırma, dekont numarası ile mükerrerlik koruması |

---

## 🎯 Sıradaki Öncelikli Adımlar

1. Kullanıcının Faz 1 değişikliklerini test edip `feature/faz-1-cross-platform` dalında commit & `main`'e birleştirme onayı vermesi.
2. **Faz 2 (Tarayıcı & Yerel Web Arayüzü)** için 5–7 soruluk keşif mülakatının başlatılması.
