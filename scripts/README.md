# Masaüstü Sağ Tık & Hızlı Eylemler Kurulum Kılavuzu

Bu dizindeki betikler, ekstre PDF'lerini komut satırına girmeden **macOS Finder** ve **Windows Explorer** üzerinden **sağ tıkla tek hareketle** OFX formatına dönüştürmenizi sağlar.

---

## 🛠️ Hazır Betikler

| Dosya | Platform | Görevi |
| :--- | :--- | :--- |
| [install-macos-quick-action.sh](./install-macos-quick-action.sh) | macOS | `~/Library/Services/` içine **"OFX'e Çevir (ekstre2ofx)"** Hızlı Eylemini tek komutla kurar. |
| [convert-to-ofx.sh](./convert-to-ofx.sh) | macOS | PDF ekstresini OFX 1.02'ye çevirir ve macOS bildirimi gösterir. |
| [windows/install-context-menu.ps1](./windows/install-context-menu.ps1) | Windows | Explorer sağ tık menüsüne ve `Gönder (SendTo)` menüsüne **"OFX'e Çevir"** ekler (yönetici izni gerekmez). |
| [windows/convert-to-ofx.bat](./windows/convert-to-ofx.bat) | Windows | PDF dosyasını OFX 1.02 formatına çevirir. |
| [import-to-actual.sh](./import-to-actual.sh) *(Opsiyonel)* | macOS | İşlemleri doğrudan API üzerinden aktarır (`--skip-payments`). |

---

## 🍎 macOS Kurulumu (Tek Komut)

Proje kök dizininde:
```bash
chmod +x scripts/*.sh
./scripts/install-macos-quick-action.sh
```
Ardından Finder'da herhangi bir PDF ekstresine sağ tıklayıp **Hızlı Eylemler ➔ OFX'e Çevir (ekstre2ofx)** seçmeniz yeterlidir.

*(İsteğe bağlı klavye kısayolu için: Sistem Ayarları ➔ Klavye ➔ Klavye Kısayolları ➔ Hizmetler ➔ Dosyalar ve Klasörler.)*

---

## 🪟 Windows Kurulumu (Tek Komut)

Proje kök dizininde PowerShell açıp çalıştırın:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\windows\install-context-menu.ps1
```
Ardından Windows Explorer'da herhangi bir PDF dosyasına sağ tıklayıp **OFX'e Cevir (ekstre2ofx)** (veya **Gönder**) seçebilirsiniz.

Kaldırmak için:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\windows\install-context-menu.ps1 -Uninstall
```
