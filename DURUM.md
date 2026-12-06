# 🧭 Proje Durum Raporu (`DURUM.md`)

**Proje:** `ekstre2ofx`  
**Sürüm:** `v1.1.0`  
**Son Güncelleme:** 2026-12-06  
**Aktif Dal:** `feature/faz-2-web-ui`  
**Aktif Faz:** Faz 2 Tamamlandı *(Commit & `main`'e birleştirme onayı bekleniyor)* — Sıradaki: Faz 3 (Onaylı Relay & Arkadaş Katkı Linki)  

---

## 📊 Genel İlerleme Özeti

- **Tamamlanan Fazlar:** Faz 0 (Çekirdek CLI + 6 Adaptör), Faz 1 (Saf JS `pdfjs-dist` + Konfigürasyon + Sağ Tık Menüleri), Faz 2 (Statik Web UI + Yerel `ui` Sunucusu + Anonim Şablon İhracı)
- **Web Derlemesi:** `npm run build:web` (`dist/web/`) başarılı.
- **Tip Denetimi:** `npm run type-check` (`tsc --noEmit`) — 0 hata.
- **Test Durumu:** `npm test` — 21 test dosyası (sentetik + birim + tarayıcı pipeline + anonymizer + yerel ekstre testleri) yeşil.

---

## 🎯 Sıradaki Öncelikli Adımlar

1. Kullanıcının Faz 2 Web UI (`npm run ui`) ve testlerini doğrulayıp commit & `main`'e birleştirme onayı vermesi.
2. **Faz 3** (Arkadaş Katkı Linki & Cloudflare Worker -> Telegram/R2 onaylı gönderim) için keşif mülakatının başlatılması.
