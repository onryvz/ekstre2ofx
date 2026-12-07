# 📡 Telemetri & Geri Bildirim Kurulum Kılavuzu (`worker/`)

Bu rehber, GitHub Pages üzerindeki `ekstre2ofx` Web arayüzünü **Cloudflare Worker + D1 + Telegram Bot** altyapısına bağlamak için gereken tek seferlik 5 dakikalık kurulumu anlatır.

---

## 1. Telegram Bot Oluşturma

1. Telegram'da `@BotFather` ile `/newbot` komutunu çalıştırıp bir bot oluşturun ve verilen **`TELEGRAM_BOT_TOKEN`** değerini kaydedin.
2. Oluşturduğunuz bota bir `/start` mesajı gönderin.
3. Tarayıcıdan `https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/getUpdates` adresine gidip `"chat":{"id": ...}` içindeki **`TELEGRAM_CHAT_ID`** numarasını alın.

---

## 2. Cloudflare D1 Veritabanı ve Worker Yayını

`worker/` klasörüne geçin ve Wrangler ile giriş yapın:

```bash
cd worker
npx wrangler login
```

D1 veritabanını oluşturun:

```bash
npx wrangler d1 create ekstre2ofx-telemetry-db
```

Çıktıdaki `database_id` değerini [wrangler.jsonc](file:///Users/onuryavuz/Projects/personal/finance/actual-budget-project/worker/wrangler.jsonc) içindeki `REPLACE_WITH_D1_DATABASE_ID` alanına yapıştırın, ardından tabloları oluşturun:

```bash
npx wrangler d1 execute ekstre2ofx-telemetry-db --remote --file=./schema.sql
```

Gizli anahtarları Worker'a güvenli şekilde yükleyin *(kod tabanına veya Git'e asla yazılmaz)*:

```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_CHAT_ID
npx wrangler secret put ADMIN_TOKEN
# Opsiyonel (özel domain ile otomatik e-posta dönüşü için):
# npx wrangler secret put RESEND_API_KEY
# npx wrangler secret put RESEND_FROM_EMAIL
```

Worker'ı yayınlayın:

```bash
npx wrangler deploy
```

Çıktıda verilen `https://ekstre2ofx-telemetry.<kullanici>.workers.dev` URL'ini not edin.

---

## 3. GitHub Pages & Yerel CLI Bağlantısı

1. GitHub reponuzda **Settings → Secrets and variables → Actions → Variables** altına **`VITE_TELEMETRY_URL`** adıyla Worker URL'inizi ekleyin.
2. Bundan sonraki her `main` push'unda GitHub Pages arayüzü otomatik olarak Worker'a bağlanır.
3. Kendi bilgisayarınızda `.env` dosyasına şu iki satırı ekleyin:

```env
EKSTRE2OFX_TELEMETRY_URL=https://ekstre2ofx-telemetry.<kullanici>.workers.dev
EKSTRE2OFX_ADMIN_TOKEN=<ADMIN_TOKEN>
```

Artık terminalden yönetebilirsiniz:

```bash
npm run telemetry:status
npm run telemetry:download -- <reportId>
npm run telemetry:resolve -- --bank "<BankaAdı>" --notify
```
