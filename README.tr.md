# RelayOps

**RelayOps**, webhook olaylarını güvenilir, asenkron ve çok kiracılı (multi-tenant) bir mimariyle hedef sistemlere ileten bir webhook delivery platformudur.

Platform; olay alımından teslimatın tamamlanmasına kadar olan süreci yönetir. Başarısız teslimatları yeniden dener, kalıcı olarak başarısız olanları Dead Letter Queue'ya (DLQ) taşır ve manuel olarak yeniden oynatılmalarını sağlar.

## Özellikler

- **Multi-tenant API:** Tenant kapsamlı kaynak izolasyonu ve API key tabanlı kimlik doğrulama.
- **Idempotent event ingestion:** Aynı idempotency anahtarıyla gelen tekrar isteklerin güvenli şekilde ele alınması.
- **Asenkron teslimat:** API ve Worker süreçlerinin PostgreSQL üzerinden koordineli çalışması.
- **Güvenilir iş kuyruğu:** `FOR UPDATE SKIP LOCKED`, lease ve fencing mekanizmaları.
- **Retry mekanizması:** Exponential backoff ve jitter ile otomatik yeniden deneme.
- **Dead Letter Queue:** Başarısız teslimatların izlenmesi ve manuel replay.
- **İmzalı webhook'lar:** HMAC-SHA256 tabanlı payload doğrulaması.
- **SSRF koruması:** Endpoint URL ve çözümlenen IP adresleri üzerinde güvenlik kontrolleri.
- **Operasyonel dashboard:** Event, endpoint ve delivery süreçlerinin izlenmesi.
- **Çoklu dil desteği:** İngilizce ve Türkçe arayüz.

## Mimari

```text
                    ┌──────────────────┐
                    │    React Web     │
                    │    Dashboard     │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │    Fastify API   │
                    │ Authentication   │
                    │ Event Ingestion  │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │   PostgreSQL     │
                    │ Events           │
                    │ Deliveries       │
                    │ Attempts         │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │   Node Worker    │
                    │ Retry / Signing  │
                    │ Delivery         │
                    └────────┬─────────┘
                             │
                             ▼
                    ┌──────────────────┐
                    │ External Webhook │
                    │     Endpoint     │
                    └──────────────────┘
```

API ve Worker birbirinden bağımsız süreçler olarak çalışır. İş koordinasyonu ve kalıcı durum yönetimi PostgreSQL üzerinden sağlanır.

## Teknoloji yığını

| Alan           | Teknoloji               |
| -------------- | ----------------------- |
| Frontend       | React, TypeScript, Vite |
| API            | Node.js, Fastify        |
| Worker         | Node.js                 |
| Veritabanı     | PostgreSQL              |
| ORM            | Drizzle ORM             |
| Validasyon     | Zod                     |
| Test           | Vitest                  |
| Paket yönetimi | pnpm                    |
| Monorepo       | pnpm Workspaces         |

## Gereksinimler

- Node.js `>=22 <27`
- pnpm `12.17.0`
- Docker ve Docker Compose
- PostgreSQL 17 (Docker Compose üzerinden çalıştırılabilir)

## Yerel geliştirme

### 1. Repoyu klonlayın

```bash
git clone <repository-url>
cd relayops
pnpm install
```

### 2. Ortam değişkenlerini hazırlayın

```bash
cp .env.example .env
```

`.env` dosyasındaki PostgreSQL bağlantı bilgilerini kendi yerel veritabanı yapılandırmanıza göre düzenleyin.

API ve Worker süreçleri aynı `ENDPOINT_ENCRYPTION_KEY` değerini kullanmalıdır. Anahtarı üretmek için:

```bash
openssl rand -base64 32
```

Üretilen değeri `.env` dosyasına `ENDPOINT_ENCRYPTION_KEY` olarak ekleyin. Bu değer 32 baytlık bir anahtarın Base64 karşılığı olmalıdır.

> Şifreleme anahtarını değiştirmek mevcut endpoint secret değerlerinin çözülememesine neden olur. Projede otomatik anahtar rotasyonu bulunmamaktadır.

### 3. PostgreSQL'i başlatın

```bash
docker compose up -d postgres
```

### 4. Veritabanı migration'larını çalıştırın

Migration CLI, root `.env` dosyasını otomatik yüklemediğinden bağlantı değişkenini komuta açıkça aktarın:

```bash
DATABASE_URL="postgres://relayops:YOUR_POSTGRES_PASSWORD@127.0.0.1:5432/relayops" pnpm --filter @relayops/db db:migrate
```

`YOUR_POSTGRES_PASSWORD` bölümünü kendi PostgreSQL parolanızla değiştirin.

### 5. Uygulama süreçlerini başlatın

Her bileşeni ayrı bir terminal oturumunda çalıştırın.

**API**

```bash
pnpm --filter @relayops/api dev
```

**Worker**

```bash
pnpm --filter @relayops/worker dev
```

**Web Dashboard**

```bash
pnpm --filter web dev
```

## Geliştirme komutları

```bash
pnpm build
pnpm typecheck
pnpm test
pnpm lint
pnpm format:check
```

## API ve sağlık kontrolleri

| Endpoint            | Açıklama                  |
| ------------------- | ------------------------- |
| `GET /openapi.json` | OpenAPI dokümantasyonu    |
| `GET /health`       | API sağlık kontrolü       |
| Worker `/health`    | Worker sağlık kontrolü    |
| Worker `/ready`     | Worker readiness kontrolü |
| Worker `/metrics`   | Worker metrikleri         |

## Webhook güvenliği

RelayOps, webhook payload'larını HMAC-SHA256 ile imzalar.

İmza; timestamp ve request body kullanılarak oluşturulur. Alıcı sistem, kendisine iletilen payload'ın bütünlüğünü ve kaynağını paylaşılan secret üzerinden doğrulayabilir.

Teslimat isteklerinde kullanılan başlıklar:

- `X-RelayOps-Delivery`
- `X-RelayOps-Event`
- `X-RelayOps-Event-Type`
- `X-RelayOps-Timestamp`
- `X-RelayOps-Signature`

Endpoint güvenliğinde localhost, private ve reserved IP adreslerine yönelik kontroller uygulanır. DNS çözümlemesi ve IP sabitleme kontrolleri yapılır; HTTP redirect'leri takip edilmez.

API keyler oluşturulduklarında yalnızca bir kez gösterilir. Güvenli şekilde saklayın: kaybolan keyler yeniden görüntülenemez veya kurtarılamaz. Yeni bir key, başka bir aktif API key kullanılarak oluşturulmalıdır.

## Bilinen sınırlamalar

- Otomatik veri saklama ve retention politikası henüz bulunmamaktadır.
- Circuit breaker mekanizması bulunmamaktadır.
- Endpoint secret şifrelemesi tek bir anahtar üzerinden yürütülür; otomatik key rotation desteklenmez.
- Kimliği doğrulanmış tenant istekleri için rate limit sabit 120 istek/dakika olarak uygulanır; yapılandırılabilir değildir.

## Demo

Aşağıdaki önizleme, RelayOps teslimat denemelerini, başarısız istekler sonrasındaki yeniden denemeleri ve başarılı webhook teslimatını gösterir.

![RelayOps teslimat denemeleri ve başarılı webhook teslimatı](docs/assets/relayops-deliveries-demo.gif)

Demo akışı şu senaryoları kapsar:

1. Kimlik doğrulamalı event gönderimi.
2. Başarılı webhook teslimatı.
3. HTTP 500 yanıtları sonrasında yeniden deneme.
4. Dead Letter Queue (DLQ) durumuna geçiş.
5. Başarısız teslimatların yeniden oynatılması (replay).
6. Önceki teslimat denemelerinin geçmişinin korunması.

Tüm adımlar için [Türkçe Demo Rehberi](docs/DEMO.tr.md) dosyasına bakabilirsiniz.

[Tam ürün demosunu izle](https://github.com/CHIMERA-rgb/relayops/releases/tag/demo-2026-11-27)

## Proje durumu

RelayOps; event ingestion, asenkron webhook teslimatı, retry, DLQ, replay, tenant izolasyonu ve imzalı teslimat akışlarını kapsayan çalışan bir projedir.

Demo senaryolarında başarılı teslimat, başarısız teslimatların DLQ'ya alınması ve replay sonrasında başarılı teslimat akışları doğrulanmıştır.

---

## İlgili Dokümantasyon

- [Türkçe README](README.tr.md)
- [İngilizce README](README.md)
- [Türkçe Mimari](ARCHITECTURE.tr.md)
- [İngilizce Mimari](ARCHITECTURE.md)
- [Türkçe Demo Rehberi](docs/DEMO.tr.md)
- [İngilizce Demo Rehberi](docs/DEMO.md)

## Temiz Kurulum Doğrulaması

Yerel kurulum ve demo akışını doğrulamak için mevcut çalışma ağacının temiz bir kopyası kullanıldı.

Doğrulanan adımlar:

- `pnpm install --frozen-lockfile` ile bağımlılıkların kurulması.
- `.env.example` temel alınarak ortam değişkenlerinin yapılandırılması.
- `pnpm build` ile workspace paketlerinin derlenmesi.
- PostgreSQL servisinin başlatılması ve veritabanı migration işlemleri.
- API, worker, web uygulaması ve webhook receiver servislerinin başlatılması.
- API sağlık kontrolü ve web uygulamasından API proxy sağlık kontrolü.
- Başarılı webhook teslimatı.
- Başarısız teslimatların yeniden denenmesi ve dead-letter queue (DLQ) durumuna geçmesi.
- DLQ kaydının replay edilmesi ve sonrasında başarılı teslimat.

Doğrulama, ayrı portlar ve bağımsız PostgreSQL volume kullanan izole bir yerel ortamda gerçekleştirildi. Mevcut bir seed script bulunmadığından demo çalışma alanı ve webhook hedefi arayüz üzerinden manuel oluşturuldu.

**Kapsam:** Bu çalışma yeni bir Git clone işlemi değil, mevcut çalışma ağacının bir kopyası üzerinde yapılan doğrulamadır. Kopyaya commit edilmemiş yerel değişiklikler de dahildir. Dolayısıyla projenin en güncel hâlinin yalnızca `git clone` kullanılarak yeniden kurulabildiği doğrulanmış değildir.
