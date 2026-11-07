# Proje Yol Haritası (Project Roadmap)

Bu belge, **Actual Budget Ekstre İçe Aktarma Aracı**'nın gelecekteki geliştirme adımlarını, planlanan yeteneklerini ve önceliklerini içerir.

---

## 🧭 Fazlar ve Öncelikler

```mermaid
flowchart LR
    F0["Faz 0: Temel Sürüm\n(VakıfBank + CSV/OFX/API)\n✅ Tamamlandı"] --> F1["Faz 1: Otomasyon\n(Watch Folder & Daemon)\n⏳ Sırada"]
    F1 --> F2["Faz 2: Diğer Bankalar\n& Şifreli PDF\n📅 Planlandı"]
    F2 --> F3["Faz 3: E-Posta Entegrasyonu\n(Mail Ingestion)\n📅 Planlandı"]
    F3 --> F4["Faz 4: actual-mcp Entegrasyonu\n& Doğal Dil Desteği\n💡 Fikir"]
```

---

## 📍 Faz 1: Otomasyon ve Klasör İzleme (Watch Folder)
*Hedef: Kullanıcının hiçbir komut çalıştırmadan veya tek bir hareketle (sağ tık / sürükle-bırak) dönüştürme ve doğrudan Actual Budget aktarımı yapabilmesi.*

- [ ] **macOS Hızlı Eylem (Quick Action / Finder Sağ Tık):**
  - **1. Aşama (Mevcut):** Finder'da herhangi bir ekstre PDF'ine sağ tık $\rightarrow$ *Hızlı Eylemler (Quick Actions)* $\rightarrow$ *"Actual OFX'e Dönüştür"* seçildiğinde saniyeler içinde yanına `.actual.ofx` dosyasını oluşturma ve macOS bildirim balonu gösterme.
  - **2. Aşama (Gelecek):** Sağ tık $\rightarrow$ *"Actual Budget'a Yükle"* tıklandığında API üzerinden tek hareketle doğrudan Actual Budget'a import etme (`--import`).
- [ ] **Watch Folder Modu (`--watch`):**
  - Belirlenen bir giriş klasörünü (`./gelen_ekstreler/` veya `~/Downloads/ekstreler/`) arka planda izleme.
  - Klasöre yeni bir PDF bırakıldığında (veya tarayıcıdan indirildiğinde) otomatik algılama, OFX üretme ve doğrudan Actual Budget API'sine aktarma.
- [ ] **İşlenen Dosyaları Arşivleme:**
  - Başarıyla işlenen PDF'leri `./arsiv/YYYY-MM/` dizinine taşıma.
  - Hatalı dosyaları `./hatali/` dizinine taşıyıp log kaydetme.
- [ ] **Arka Plan Servis (Daemon / launchd / cron) Yapılandırması:**
  - macOS üzerinde sistem başlangıcında arka planda sessiz çalışabilen bir servis şablonu (`launchd.plist`).

---

## 📍 Faz 2: Çoklu Banka ve Şifreli Ekstre Desteği
*Hedef: Diğer bankaların kredi kartı ve vadesiz hesap ekstrelerinin de sisteme dahil edilmesi.*

- [ ] **Parolalı / Şifreli PDF Desteği (`--pdf-password`):**
  - Bankaların T.C. Kimlik Numarası veya doğum yılı ile şifrelediği PDF ekstrelerini parola ile açabilme desteği.
- [ ] **Modüler Parser Altyapısı (`BaseStatementParser`):**
  - Banka formatlarının bağımsız sınıflar olarak tanımlanması ve PDF içeriğine göre otomatik banka tespiti:
    - Garanti BBVA Kredi Kartı Ekstresi
    - Türkiye İş Bankası (Maximum) Ekstresi
    - Yapı Kredi Worldcard Ekstresi
    - QNB / Enpara Ekstreleri
- [ ] **Vadesiz Hesap (Hesap Özeti) Desteği:**
  - Sadece kredi kartı değil, vadesiz TL/Döviz hesap hareketlerinin de Actual Budget banka hesaplarına aktarılması.

---

## 📍 Faz 3: E-Posta Entegrasyonu (Mail Ingestion)
*Hedef: Ekstre PDF'lerini el ile indirme ihtiyacını tamamen ortadan kaldırmak.*

- [ ] **IMAP / E-Posta Bağlayıcısı:**
  - Belirlenen bir e-posta hesabına (örn. kişisel Gmail/Outlook) gelen "Hesap Özeti" başlıklı mailleri periyodik tarama.
  - Güvenli ekstre PDF eklerini otomatik olarak yerel çalışma dizinine indirme.
  - İndirilen ekstreleri otomatik olarak Faz 1'deki watch işlem hattına yönlendirme.
- [ ] **Bildirim Desteği (macOS Notification / Webhook):**
  - Yeni bir ekstre işlendiğinde masaüstü bildirimi veya Telegram/Discord webhook bildirimi gönderme.

---

## 📍 Faz 4: actual-mcp Entegrasyonu ve Akıllı Kurallar
*Hedef: Sohbet üzerinden yapay zeka asistanı ile doğrudan etkileşim kurabilme.*

- [ ] **actual-mcp Entegre Tool (`import-statement-file`):**
  - Mevcut `actual-mcp` projesine yeni bir tool ekleyerek, Claude veya Antigravity üzerinden *"Bu ayki VakıfBank ekstremi içeri aktar"* denildiğinde otomatik çalışmasını sağlama.
- [ ] **Kategori ve Eşleştirme Öğrenimi:**
  - Actual Budget'taki mevcut işlem geçmişini analiz ederek yeni harcamalar için otomatik kategori önerisi veya kural oluşturma önerisi sunma.

---

## 📋 Geliştirme İlkeleri
1. **Kullanıcı Kontrolü:** Kullanıcı test edip açık onay vermedikçe git reposuna commit atılmaz.
2. **Geriye Dönük Uyumluluk:** Yeni eklenen bankalar mevcut VakıfBank ve Actual aktarım mantığını bozmaz.
3. **Mükerrerlik Garantisi:** Her yeni özellikte `imported_id` tekilliği korunur.
