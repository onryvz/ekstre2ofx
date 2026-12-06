# Masaüstü Sağ Tık & Hızlı Eylemler (Quick Actions) Kurulum Kılavuzu

Bu dizindeki betikler, ekstre PDF'lerini komut satırına girmeden macOS Finder üzerinden **sağ tıkla tek hareketle** OFX formatına dönüştürmenizi sağlar.

---

## 🛠️ Hazır Betikler

| Betik | Görevi | Sonuç |
| :--- | :--- | :--- |
| [convert-to-ofx.sh](./convert-to-ofx.sh) | PDF ekstresini anında OFX 1.02 formatına çevirir. | PDF'in yanında standart `.ofx` oluşur + macOS bildirim sesi çalar. |
| [import-to-actual.sh](./import-to-actual.sh) *(Opsiyonel)* | İşlemleri doğrudan API üzerinden aktarır (`--skip-payments` ile). | Doğrudan aktarım + macOS bildirim sesi çalar. |

> [!TIP]
> Proje dizin yolunuzu (`<PROJE_DIZINI>`) öğrenmek için proje kökünde terminalde `pwd` komutunu çalıştırabilirsiniz.

---

## 🚀 1. Hızlı Eylem: "OFX'e Çevir" (Adım Adım Kurulum)

### Adım 1: Automator'ı Başlatın
- `Cmd + Space` ile Spotlight'ı açın, `Automator` yazıp `Enter` tuşuna basın.
- **"Yeni Belge" (New Document)** ➔ **"Hızlı Eylem" (Quick Action)** seçin.

### Adım 2: Girdi Ayarlarını Belirleyin
- **İş akışının aldığı geçerli öğeler (Workflow receives current):** `PDF dosyaları`
- **Bulunduğu yer (in):** `Finder.app`

### Adım 3: Kabuk Betiğini Ekleyin
- **Kabuk Betiği Çalıştır (Run Shell Script)** eylemini ekleyin.
- **Kabuk (Shell):** `/bin/bash`, **Girdiyi geçir (Pass input):** `bağımsız değişken olarak` *(as arguments)*.
- Metin kutusuna proje yolunuzu yazarak şu satırı yapıştırın:
  ```bash
  <PROJE_DIZINI>/scripts/convert-to-ofx.sh "$@"
  ```

### Adım 4: Kaydedin
- `Cmd + S` ile **`OFX'e Çevir`** adıyla kaydedin.
- Finder'da herhangi bir PDF ekstresine sağ tıklayıp **Hızlı Eylemler ➔ OFX'e Çevir** seçtiğinizde OFX dosyanız hemen oluşacaktır.

---

## ⌨️ İsteğe Bağlı: Klavye Kısayolu Atama

1. **Sistem Ayarları (System Settings) ➔ Klavye (Keyboard) ➔ Klavye Kısayolları ➔ Hizmetler (Services)** bölümüne gidin.
2. **Dosyalar ve Klasörler (Files and Folders)** altında `OFX'e Çevir` eylemine bir kısayol (ör. `Cmd + Shift + O`) atayın.

---

## 🔧 Sorun Giderme

- **Hızlı Eylemler menüsünde görünmüyor:** *Sistem Ayarları ➔ Gizlilik ve Güvenlik ➔ Uzantılar ➔ Finder* altında "Hızlı Eylemler"in etkin olduğunu kontrol edin.
- **Betik çalışma izinleri:**
  ```bash
  chmod +x <PROJE_DIZINI>/scripts/*.sh
  ```
- **Kaydedilen iş akışları:** `~/Library/Services/` dizininde saklanır.
