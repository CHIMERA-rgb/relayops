# RelayOps — Uçtan Uca Demo

Bu rehber, RelayOps'un başarılı webhook teslimatı, otomatik yeniden deneme, Dead Letter Queue ve manuel replay senaryolarını gerçek bir çalışma akışı üzerinden gösterir.

Demo, uçtan uca teslimat hattını doğrular:

```text
İstemci
  │
  ▼
RelayOps API
  │
  ▼
PostgreSQL
  │
  ▼
RelayOps Worker
  │
  ▼
Cloudflare Tunnel
  │
  ▼
Webhook Receiver
```

## 1. Ön Koşullar

Başlamadan önce aşağıdakilerin hazır olduğundan emin olun:

- Node.js ve pnpm kurulu olmalı.
- PostgreSQL çalışıyor olmalı.
- RelayOps ortam değişkenleri yapılandırılmış olmalı.
- Veritabanı migration işlemleri uygulanmış olmalı.
- API, Worker ve Web Dashboard yerel ortamda kullanılabilir olmalı.
- Yerel webhook receiver'ı dışarıya açmak için Cloudflare Tunnel kurulu olmalı.

İlk kurulum adımları için [README](../README.tr.md) dosyasına bakın.

## 2. Servisleri Başlatma

RelayOps API ve Worker birbirinden bağımsız süreçler olarak çalışır. Web Dashboard ve webhook receiver da ayrı süreçlerdir.

Her bileşeni ayrı bir terminalde başlatın.

### PostgreSQL

```bash
docker compose up -d postgres
```

### API

```bash
pnpm --filter @relayops/api dev
```

Varsayılan yerel adres:

`http://127.0.0.1:3000`

### Worker

```bash
pnpm --filter @relayops/worker dev
```

Worker, sağlık kontrolleri ve metrikler için ayrı bir HTTP sunucusu açar.

Varsayılan metrik adresi:

`http://127.0.0.1:9464`

### Web Dashboard

```bash
pnpm --filter web dev
```

Varsayılan yerel adres:

`http://127.0.0.1:5173`

### Webhook Receiver

Receiver, istekleri endpoint imzalama secret değeriyle doğrular. Önce endpoint'i oluşturun ve tek seferlik secret penceresinde gösterilen imzalama secret değerini kopyalayın. Ardından receiver'ı başlatın:

```fish
set -gx RECEIVER_SECRET "<endpoint-signing-secret>"
node scripts/webhook-receiver.mjs
```

Receiver sürecini açık tutun. `RECEIVER_SECRET`, endpoint imzalama secret değeriyle aynı olmalıdır. Burada `ENDPOINT_ENCRYPTION_KEY` kullanmayın.

Receiver şu adreste dinler:

`http://127.0.0.1:4000`

Sağlanan endpoint'ler:

| Endpoint            | Davranış                                     |
| ------------------- | -------------------------------------------- |
| `GET /health`       | Receiver sağlık kontrolü                     |
| `POST /webhook`     | İmzayı doğrular ve HTTP 200 döndürür         |
| `POST /webhook/500` | İmzayı doğrular ve bilerek HTTP 500 döndürür |

Receiver; HMAC-SHA256 imzalarını doğrular, 300 saniyelik timestamp toleransı uygular ve imza karşılaştırmasında sabit zamanlı karşılaştırma kullanır.

## 3. Receiver'ı Dışarıya Açma

Webhook receiver localhost üzerinde çalışır. RelayOps Worker'ın bu receiver'a erişebilmesi için Cloudflare Tunnel aracılığıyla dışarıdan erişilebilir bir adres oluşturun.

```bash
cloudflared tunnel --url http://127.0.0.1:4000
```

Cloudflare geçici bir public URL oluşturur.

Örnek:

`https://<your-tunnel-domain>.trycloudflare.com`

Webhook endpoint'ini oluştururken bu adresi temel alın:

- Başarılı receiver: `https://<your-tunnel-domain>.trycloudflare.com/webhook`
- Hata senaryosu receiver'ı: `https://<your-tunnel-domain>.trycloudflare.com/webhook/500`

Demo boyunca tunnel sürecini açık tutun.

Endpoint URL'sini yapılandırırken Cloudflare Tunnel tarafından oluşturulan public HTTPS adresini kullanın. RelayOps, endpoint URL doğrulaması sırasında localhost ve private IP adreslerini engeller. Bu nedenle doğrudan `127.0.0.1` receiver adresi çalışmaz.

## 4. Senaryo A — Başarılı Webhook Teslimatı

Bu senaryo, normal event oluşturma ve teslimat akışını doğrular.

### Adımlar

1. RelayOps Web Dashboard'u açın.
2. İlk kurulumda bir tenant ve başlangıç API key'i oluşturun. Gösterildiğinde API key değerini kopyalayın.
3. Public tunnel adresinin `/webhook` ile biten URL'sini kullanan bir endpoint oluşturun.
4. Retry senaryosu için endpoint maksimum deneme sayısını `3` olarak ayarlayın.
5. Tek seferlik secret penceresinde gösterilen endpoint imzalama secret değerini kopyalayın.
6. Yukarıda açıklandığı şekilde bu değeri `RECEIVER_SECRET` olarak kullanarak webhook receiver'ı başlatın.
7. Endpoint'in aktif olduğundan emin olun.
8. API'ye `order.created` eventini gönderin. İlk kurulumda kopyaladığınız API key değerini kullanın:

   ```bash
   curl -X POST http://127.0.0.1:3000/v1/events \
     -H "Authorization: Bearer <your-api-key>" \
     -H "Idempotency-Key: order-created-001" \
     -H "Content-Type: application/json" \
     -d '{
       "type": "order.created",
       "payload": {
         "orderId": "order_001",
         "amount": 100
       }
     }'
   ```

9. Worker'ın teslimatı işlemesini bekleyin.
10. Dashboard üzerinden event ve teslimat ayrıntılarını inceleyin.

### Beklenen sonuç

- API event isteğini kabul eder.
- Event ve teslimat kaydı veritabanına yazılır.
- Worker teslimatı kuyruğundan alır.
- Endpoint secret değerini çözer.
- Giden isteği HMAC-SHA256 ile imzalar.
- Receiver imzayı doğrular ve HTTP 200 döndürür.
- Teslimat durumu `succeeded` olur.

Doğrulanmış demo çalışmasında elde edilen sonuç:

| Alan            | Sonuç           |
| --------------- | --------------- |
| Event type      | `order.created` |
| Teslimat durumu | `succeeded`     |
| Deneme sayısı   | `1`             |
| HTTP durumu     | `200`           |

Bu sonuç API → PostgreSQL → Worker → Tunnel → Receiver hattının tamamını doğrular.

## 5. Senaryo B — Retry ve Dead Letter Queue

Bu senaryo, RelayOps'un tekrarlanan teslimat hatalarını nasıl yönettiğini gösterir.

### Adımlar

1. Yeni bir endpoint oluşturmayın. Mevcut aktif endpoint URL'sini receiver adresinin `/webhook/500` ile bitecek şekilde güncelleyin.
2. API'ye `order.payment_failed` eventini gönderin:

   ```bash
   curl -X POST http://127.0.0.1:3000/v1/events \
     -H "Authorization: Bearer <your-api-key>" \
     -H "Idempotency-Key: order-payment-failed-001" \
     -H "Content-Type: application/json" \
     -d '{
       "type": "order.payment_failed",
       "payload": {
         "orderId": "order_002",
         "reason": "payment_declined"
       }
     }'
   ```

3. Worker'ın teslimatı işlemesine izin verin.
4. Teslimat durumunu ve deneme geçmişini inceleyin.
5. Yapılandırılmış maksimum deneme sayısına ulaşılmasını bekleyin.

`/webhook/500` endpoint'i isteğin imzasını doğrular ancak bilerek HTTP 500 yanıtı döndürür.

### Beklenen sonuç

HTTP 500, yeniden denenebilir bir hata olarak sınıflandırılır.

Worker şu işlemleri gerçekleştirir:

1. Başarısız denemeyi veritabanına kaydeder.
2. Exponential backoff ve jitter kullanarak yeniden deneme planlar.
3. Teslimat tekrar uygun duruma geldiğinde yeniden kuyruğa alır.
4. Maksimum deneme sayısına ulaşılana kadar süreci tekrarlar.
5. Deneme limiti dolan teslimatı `dead_letter` durumuna taşır.

### Doğrulanmış demo sonucu

| Deneme | HTTP durumu | Sonuç     |
| -----: | ----------: | --------- |
|      1 |         500 | Başarısız |
|      2 |         500 | Başarısız |
|      3 |         500 | Başarısız |

Son teslimat durumu:

- Durum: `dead_letter`
- Deneme sayısı: `3`
- Maksimum deneme sayısı: `3`
- Hata kodu: `HTTP_500`

Deneme geçmişi, her başarısız teslimat girişimini ayrı ayrı saklar.

## 6. Senaryo C — Manuel Replay

Bu senaryo, endpoint yeniden kullanılabilir hale geldikten sonra başarısız bir teslimatın kurtarılmasını gösterir.

### Adımlar

1. Endpoint URL'sini tekrar `/webhook` ile biten receiver adresine yönlendirin.
2. `dead_letter` durumundaki teslimatı bulun.
3. Dashboard üzerinden replay işlemini başlatın veya Replay API endpoint'ini kullanın:

```http
POST /v1/deliveries/:deliveryId/replay
```

İstek, tenant API-key kimlik doğrulaması gerektirir ve request body gönderilmesini gerektirmez.

4. Replay isteğinin kabul edildiğini doğrulayın.
5. Worker'ın teslimatı yeniden işlemesini bekleyin.
6. Teslimat durumunu ve deneme geçmişini inceleyin.

### Beklenen sonuç

Replay işlemi HTTP `202 Accepted` yanıtı döndürür.

Worker, düzeltilmiş endpoint üzerinden teslimatı yeniden işler.

Replay işlemi maksimum deneme sayısını `8` artırır ve mevcut deneme sayısını sıfırlamaz. Bu senaryoda değerler `3/3` durumundan `3/11` durumuna geçer; sıradaki deneme `4` numaralı denemedir.

Replay mevcut delivery kaydını kullanır. Bu nedenle delivery ID ve `X-RelayOps-Delivery` header değeri değişmez. Receiver bu header değerini kalıcı olarak deduplicate ediyorsa replay isteğini tekrar olarak görüp atlayabilir. Receiver tarafındaki idempotency kontrolü manuel replay davranışını da hesaba katmalıdır. RelayOps replay için yeni bir delivery ID oluşturmaz.

Doğrulanmış demo çalışmasında elde edilen sonuç:

| Deneme | HTTP durumu | Sonuç     |
| -----: | ----------: | --------- |
|      1 |         500 | Başarısız |
|      2 |         500 | Başarısız |
|      3 |         500 | Başarısız |
|      4 |         200 | Başarılı  |

Son teslimat durumu:

- Durum: `succeeded`
- Deneme sayısı: `4`
- Son HTTP durumu: `200`
- Replay sonrası maksimum deneme sayısı: `11`

Önceki başarısız denemeler teslimat geçmişinde korunur.

## 7. Worker Sağlık Kontrolleri ve Metrikler

RelayOps, Worker sağlık kontrolleri ve Prometheus metrikleri için ayrı bir HTTP sunucusu sağlar.

Varsayılan yerel adres:

`http://127.0.0.1:9464`

Kullanılabilir endpoint'ler:

| Endpoint   | Amaç                               |
| ---------- | ---------------------------------- |
| `/health`  | Metrik sunucusunun sağlık kontrolü |
| `/ready`   | Worker hazır olma kontrolü         |
| `/metrics` | Prometheus metrikleri              |

Endpoint'leri kontrol etmek için:

```bash
curl -i http://127.0.0.1:9464/health
curl -i http://127.0.0.1:9464/ready
curl -i http://127.0.0.1:9464/metrics
```

Doğrulanmış demo ortamında üç endpoint de HTTP 200 yanıtı döndürdü.

Önemli Worker metrikleri:

| Metrik                                     | Açıklama                                          |
| ------------------------------------------ | ------------------------------------------------- |
| `relayops_worker_up`                       | Worker işlem döngüsünün çalışıp çalışmadığı       |
| `relayops_worker_active_deliveries`        | O anda işlenen teslimat sayısı                    |
| `relayops_worker_delivery_attempts_total`  | Sonuç türüne göre kaydedilmiş teslimat denemeleri |
| `relayops_worker_retries_scheduled_total`  | Başarıyla planlanan yeniden denemeler             |
| `relayops_worker_dead_lettered_total`      | Dead Letter durumuna taşınan teslimatlar          |
| `relayops_worker_poll_errors_total`        | Başarısız Worker polling döngüleri                |
| `relayops_worker_lease_losses_total`       | Tespit edilen teslimat lease kayıpları            |
| `relayops_worker_persistence_errors_total` | Teslimat sonucu kayıt işlemlerindeki hatalar      |

## 8. Bu Demo Neleri Doğruluyor?

Uçtan uca senaryolar aşağıdaki yetenekleri doğrular:

- Tenant kapsamlı event oluşturma.
- Event ve teslimat kayıtlarının kalıcı olarak saklanması.
- Birbirinden bağımsız API ve Worker süreçleri.
- Asenkron teslimat işleme.
- HMAC-SHA256 webhook imzalama.
- Receiver tarafında imza doğrulama.
- Yeniden denenebilir HTTP hatalarında otomatik retry.
- Jitter destekli exponential backoff.
- Dead Letter Queue geçişleri.
- Başarısız teslimatların manuel replay işlemi.
- Kalıcı teslimat deneme geçmişi.
- Worker sağlık kontrolleri ve Prometheus metrikleri.

## 9. İlgili Dokümantasyon

- [Türkçe README](../README.tr.md)
- [İngilizce README](../README.md)
- [Türkçe Mimari Dokümantasyonu](../ARCHITECTURE.tr.md)
- [İngilizce Mimari Dokümantasyonu](../ARCHITECTURE.md)
- [İngilizce Demo Rehberi](./DEMO.md)
