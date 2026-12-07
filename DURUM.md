# 🧭 Proje Durum Raporu (`DURUM.md`)

**Proje:** `ekstre2ofx`  
**Sürüm:** `v1.1.0`  
**Son Güncelleme:** 2026-12-07  
**Aktif Dal:** `feature/isbank-adapter`  
**Aktif Faz:** Türkiye İş Bankası Kredi Kartı Adaptörü + Faz 3 Tamamlandı *(Commit onayı bekleniyor)* — Sıradaki: Faz 4 (Şifreli PDF & Yapı Kredi / QNB / Enpara)  

---

## 📊 Genel İlerleme Özeti

- **Tamamlanan Fazlar:** Faz 0 (Çekirdek CLI + 6 Adaptör), Faz 1 (Saf JS `pdfjs-dist` + Konfigürasyon + Sağ Tık Menüleri), Faz 2 (Statik Web UI + Yerel `ui` Sunucusu + Anonim Şablon İhracı) + Kuveyt Türk, Garanti BBVA & Türkiye İş Bankası Adaptörleri + Faz 3 (Hibrit Telemetri, Tutarlılık Denetimi, Cloudflare Worker + D1 + Telegram Bot + CLI Admin)
- **Web Derlemesi:** `npm run build:web` (`dist/web/`) başarılı.
- **Tip Denetimi:** `npm run type-check` (`tsc --noEmit`) — 0 hata.
- **Test Durumu:** `npm test` — 27 test dosyası, 158 test (sentetik + birim + tarayıcı pipeline + anonymizer + yerel ekstre testleri) yeşil.

---

## 🎯 Sıradaki Öncelikli Adımlar

1. Kullanıcının İş Bankası adaptörü ve Faz 3 değişikliklerini doğrulayıp commit & `main`'e birleştirme onayı vermesi.
2. `docs/TELEMETRY_SETUP.md` adımlarıyla Cloudflare D1 + Worker (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_TOKEN`) ve GitHub `VITE_TELEMETRY_URL` değişkeninin tanımlanması.
3. **Faz 4** (Parolalı PDF desteği, Yapı Kredi / Akbank / QNB / Enpara ve çok dilli yayın) için hazırlık.
