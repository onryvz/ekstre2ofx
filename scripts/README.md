# macOS Automator & Hızlı Eylemler (Quick Actions) Kurulum Kılavuzu

Bu dizindeki betikler, herhangi bir ekstre PDF'ini komut satırına girmeden, macOS Finder üzerinden **sağ tıkla tek hareketle** dönüştürmenizi veya Actual Budget'a aktarmanızı sağlar.

---

## 🛠️ Hazır Betikler

| Betik | Görevi | Sonuç |
| :--- | :--- | :--- |
| [`convert-to-ofx.sh`](file:///Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/convert-to-ofx.sh) | PDF ekstresini anında OFX 1.02 formatına çevirir. | PDF'in hemen yanında `.actual.ofx` oluşur + macOS bildirim sesi çalar. |
| [`import-to-actual.sh`](file:///Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/import-to-actual.sh) | İşlemleri doğrudan Actual Budget API'sine aktarır (`--skip-payments` ile). | Actual Budget'a doğrudan eklenir + macOS bildirim sesi çalar. |

---

## 🚀 1. Hızlı Eylem: "Actual OFX'e Çevir" (Adım Adım Kurulum)

### Adım 1: Automator'ı Başlatın
- Klavyeden `Cmd + Space` ile Spotlight'ı açın, `Automator` yazıp `Enter` tuşuna basın.
- Açılan pencerenin sol altındaki **"Yeni Belge" (New Document)** butonuna tıklayın.
- Tür olarak **"Hızlı Eylem" (Quick Action)** seçeneğini seçip **"Seç"**e basın.

### Adım 2: Girdi Ayarlarını Belirleyin
Ekranın en üstündeki açılır menüleri şu şekilde ayarlayın:
- **İş akışının aldığı geçerli öğeler (Workflow receives current):** `PDF dosyaları` *(veya `dosyalar veya klasörler`)*
- **Bulunduğu yer (in):** `Finder.app`

### Adım 3: Kabuk Betiğini Ekleyin
- Sol kütüphane arama çubuğuna `Kabuk` (veya sistem diliniz İngilizce ise `Shell`) yazın.
- **"Kabuk Betiği Çalıştır" (Run Shell Script)** eylemini sağdaki boş çalışma alanına sürükleyin.
- Ayarları şu şekilde yapın:
  - **Kabuk (Shell):** `/bin/bash`
  - **Girdiyi geçir (Pass input):** `bağımsız değişken olarak` *(as arguments)*
  - Metin kutusunun içindeki varsayılan kodları silip şu tek satırı yapıştırın:
    ```bash
    /Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/convert-to-ofx.sh "$@"
    ```

### Adım 4: Kaydedin
- `Cmd + S` tuşlarına basın.
- İsim olarak **`Actual OFX'e Çevir`** yazıp kaydedin.

🎉 **Tamamlandı!** Finder'da herhangi bir PDF ekstresine sağ tıklayıp **Hızlı Eylemler ➔ Actual OFX'e Çevir** dediğinizde dosyanız hemen oluşacaktır.

---

## ⚡ 2. Hızlı Eylem: "Actual Budget'a Yükle" (İsteğe Bağlı)

Yukarıdaki adımların aynısını uygulayarak doğrudan Actual Budget veritabanına aktaran ikinci bir sağ tık seçeneği de oluşturabilirsiniz:

1. Automator'da yeni bir **Hızlı Eylem** açın.
2. Metin kutusuna şu satırı yapıştırın:
   ```bash
   /Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/import-to-actual.sh "$@"
   ```
3. `Cmd + S` ile kaydedip adını **`Actual Budget'a Yükle`** koyun.

---

## ⌨️ İsteğe Bağlı: Klavye Kısayolu Atama

Sağ tık bile yapmadan, PDF'i seçip örneğin `Cmd + Shift + O` tuşuna basarak OFX üretmek isterseniz:
1. **Sistem Ayarları (System Settings) ➔ Klavye (Keyboard)** bölümüne gidin.
2. **Klavye Kısayolları (Keyboard Shortcuts) ➔ Hizmetler (Services)** sekmesine tıklayın.
3. **Dosyalar ve Klasörler (Files and Folders)** altında oluşturduğunuz `Actual OFX'e Çevir` eylemini bulun.
4. İstediğiniz bir kısayolu (ör. `Cmd + Shift + O`) atayın.

---

## 🔧 Sorun Giderme (Troubleshooting)

- **Hızlı Eylemler menüsünde görünmüyor:**
  - PDF dosyasının seçili olduğundan emin olun.
  - *Sistem Ayarları ➔ Gizlilik ve Güvenlik ➔ Uzantılar (Extensions) ➔ Finder* menüsünden "Hızlı Eylemler"in etkin olduğunu kontrol edin.
- **Betiğin çalışma izinleri:**
  - Betiklerin çalıştırılabilir (`chmod +x`) olması gerekir:
    ```bash
    chmod +x /Users/onuryavuz/Projects/personal/finance/actual-budget-project/scripts/*.sh
    ```
- **Hızlı Eylemi silmek veya düzenlemek isterseniz:**
  - Hazırlanan iş akışları `~/Library/Services/` dizininde saklanır.
  - Finder'da `Cmd + Shift + G` basıp `~/Library/Services/` yazarak kaydedilen workflow dosyalarını görebilir veya silebilirsiniz.
