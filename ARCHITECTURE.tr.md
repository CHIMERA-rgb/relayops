# RelayOps Mimarisi

## 1. Genel Bakış

RelayOps, çok kiracılı (multi-tenant) bir webhook teslimat platformudur.

Sistem, HTTP API üzerinden tenant kapsamındaki olayları kabul eder, olayları ve teslimat işlerini PostgreSQL'e kaydeder ve bu işleri bağımsız bir Worker süreci aracılığıyla asenkron olarak işler.

Temel mimari bileşenler:

- **Web uygulaması:** Dashboard ve geliştirici arayüzü.
- **API:** Kimlik doğrulama, tenant kapsamındaki işlemler, olay alımı ve okuma API'leri.
- **Worker:** Teslimatları sahiplenme, webhook gönderimi, yeniden deneme yönetimi ve deneme kayıtlarının tutulması.
- **PostgreSQL:** Ortak kalıcı depolama ve koordinasyon katmanı.
- **Security paketi:** Endpoint secret şifreleme/şifre çözme ve IP adresi doğrulama.

## 2. Sistem Mimarisi

```mermaid
flowchart TB
    User["Kullanıcı / Tarayıcı"]
    Web["Web Uygulaması<br/>React + TypeScript"]
    API["API Süreci - Fastify - Health ve OpenAPI"]
    Worker["Worker Süreci"]
    DB[("PostgreSQL")]
    Target["Tenant Webhook Endpoint'i"]
    WorkerMetrics["Worker Metrics Sunucusu"]

    User --> Web
    Web -->|"HTTP /api (geliştirme proxy'si)"| API

    API <-->|"SQL / Drizzle ORM"| DB
    Worker <-->|"SQL / Drizzle ORM"| DB

    Worker -->|"İmzalı HTTP POST"| Target

    Worker -.-> WorkerMetrics
```

API ve Worker birbirinden bağımsız Node.js süreçleridir. Birbirleriyle doğrudan süreçler arası çağrılar üzerinden değil, PostgreSQL aracılığıyla iletişim kurarlar.

Geliştirme ortamındaki Vite sunucusu `127.0.0.1:5173` adresinde dinler ve `/api` isteklerini API'nin `127.0.0.1:3000` adresine yönlendirir. Bu yönlendirme sırasında `/api` öneki kaldırılır.

Docker Compose yapılandırması PostgreSQL servisini oluşturur. API ve Worker süreçleri ayrı olarak başlatılır.

## 3. Çalışma Zamanı Bileşenleri

### Web Uygulaması

- React ve TypeScript kullanır.
- Sunucu durumunun yönetimi için TanStack Query kullanır.
- API yanıtlarını doğrulamak için Zod şemalarından yararlanır.
- Yerelleştirilmiş arayüz için uluslararasılaştırma sağlayıcısı kullanır.
- Geliştirme ortamındaki API istekleri Vite'ın `/api` proxy'sini kullanır.

### API

- Fastify HTTP sunucusu.
- Tenant kapsamlı API key kimlik doğrulaması.
- Zod ile istek doğrulaması.
- Event ingestion ve idempotency yönetimi.
- Endpoint ve delivery yönetimi.
- Dashboard metrikleri ve health endpoint'leri.
- `GET /openapi.json` adresinde sunulan OpenAPI 3.1 dokümanı.

API, PostgreSQL istemcisini Fastify'ın `onClose` yaşam döngüsü hook'u üzerinden kapatır.

### Worker

Worker, API'den bağımsız olarak çalışır.

Sorumlulukları:

1. PostgreSQL üzerinden işlenmeye uygun teslimatları sahiplenmek.
2. Süresi dolmuş işlem lease'lerine sahip teslimatları kurtarmak.
3. Endpoint secret değerlerini çözmek.
4. İmzalı HTTP webhook istekleri göndermek.
5. Deneme sonuçlarını veritabanına kaydetmek.
6. Yeniden denemeleri planlamak veya deneme hakkı tükenen teslimatları Dead Letter durumuna taşımak.

Worker, yapılandırılmış concurrency değeri doğrultusunda sahiplenilen batch'leri paralel olarak işler.

### PostgreSQL

PostgreSQL, ortak kalıcı depolama ve koordinasyon katmanıdır.

Tenant verilerini, API key'lerini, event'leri, endpoint'leri, delivery kayıtlarını, delivery attempt kayıtlarını ve rate-limit durumunu saklar.

API ve Worker, `@relayops/db` üzerinden kendi veritabanı bağlantı havuzlarını oluşturur.

Mevcut veritabanı istemcisi yapılandırmasında her süreç için maksimum bağlantı havuzu boyutu 10'dur.

Bu limit uygulama genelinde paylaşılan bir limit değil, süreç başınadır. API ve Worker birbirinden bağımsız bağlantı havuzları kullanır. Worker concurrency değeri, devam eden her webhook isteği boyunca bir veritabanı bağlantısının tutulduğu anlamına gelmez: sahiplenme transaction'ı HTTP isteklerinden önce tamamlanır; sonuçlar HTTP işlemi bittikten sonra ayrı bir transaction ile kaydedilir.

## 4. Event Ingestion Akışı

```mermaid
sequenceDiagram
    participant Client as İstemci
    participant API
    participant DB as PostgreSQL

    Client->>API: POST /v1/events
    API->>API: Tenant kimlik doğrulaması
    API->>API: Payload ve Idempotency-Key doğrulaması
    API->>API: İstek hash değerini hesapla

    API->>DB: Transaction başlat
    API->>DB: Tenant kapsamlı idempotency key ile event ekle

    alt Aynı key ve aynı payload
        DB-->>API: Mevcut event
        API->>DB: Transaction tamamla
        API-->>Client: 200 duplicate
    else Aynı key ve farklı payload
        DB-->>API: Farklı hash değerine sahip mevcut event
        API->>DB: Transaction tamamla
        API-->>Client: 409 conflict
    else Yeni event
        DB-->>API: Yeni event ID
        API->>DB: Tenant'ın aktif endpoint'lerini seç
        API->>DB: Delivery kayıtlarını ekle
        API->>DB: Transaction commit
        API-->>Client: 202 accepted
    end
```

Event oluşturma ve delivery kayıtlarının oluşturulması tek bir veritabanı transaction'ı içerisinde gerçekleşir.

Idempotency, tenant ve `Idempotency-Key` kapsamında uygulanır. Aynı request payload ile tekrar kullanılan bir key, mevcut event'i döndürür. Farklı bir payload ile tekrar kullanılması ise `409 IDEMPOTENCY_KEY_REUSED` hatasıyla sonuçlanır.

Yeni kabul edilen her event için ilgili tenant'a ait her aktif endpoint adına bir delivery kaydı oluşturulur.

## 5. Delivery İşleme Akışı

Worker, webhook isteklerini göndermeden önce claim transactionını tamamlar. Receiver yanıtını beklerken bu transaction veya ona ait DB bağlantısı açık kalmaz. İstek tamamlandıktan sonra sonuç ayrı bir transaction ile kaydedilir.

```mermaid
flowchart TD
    Start["Worker polling döngüsü"]
    Claim["İşlenmeye uygun teslimatları sahiplen"]
    Empty{"Batch boş mu?"}
    Wait["Polling aralığı kadar bekle"]
    Process["Sahiplenilen teslimatları paralel işle"]
    Secret["Endpoint secret değerini çöz"]
    Validate["Endpoint IP adresini çözümle ve doğrula"]
    Sign["HMAC-SHA256 imzası oluştur"]
    Send["HTTP POST gönder"]
    Persist["Attempt sonucunu kaydet"]
    Stop{"Kapatma isteği var mı?"}

    Start --> Claim
    Claim --> Empty
    Empty -->|Evet| Wait
    Wait --> Stop
    Stop -->|Hayır| Claim
    Stop -->|Evet| End["Worker'ı durdur"]
    Empty -->|Hayır| Process
    Process --> Secret
    Secret --> Validate
    Validate --> Sign
    Sign --> Send
    Send --> Persist
    Persist --> Stop
```

Worker, teslimatları PostgreSQL transaction'ı içerisinde sahiplenir.

Sahiplenme işlemi `FOR UPDATE SKIP LOCKED` satır düzeyinde kilitleme mekanizmasını kullanır. Böylece birden fazla Worker aynı anda çalışırken farklı işleri sahiplenebilir ve aynı uygun satırın eş zamanlı olarak birden fazla kez işlenmesi önlenir.

Sahiplenilen her delivery için:

- Yeni bir lease token oluşturulur.
- Attempt numarası artırılır.
- Lease bitiş zamanı belirlenir.
- `started` durumunda karşılık gelen bir delivery-attempt kaydı oluşturulur.

Worker, sahiplenilen her delivery için event ve endpoint verilerini yükler, endpoint secret değerini çözer ve HTTP isteğini gerçekleştirir.

## 6. Webhook Güvenliği

### Endpoint Doğrulaması

Worker, bir endpoint'e bağlanmadan önce:

- Yalnızca HTTP ve HTTPS URL'lerini kabul eder.
- URL içerisindeki kimlik bilgilerini ve fragment bölümlerini reddeder.
- Localhost ve yerel/ağ içi hostname soneklerini engeller.
- Hostname çözümlemesini zaman aşımı kontrolüyle gerçekleştirir.
- Private veya reserved IP adreslerini reddeder.
- Doğrulanan IP adresini giden bağlantı için sabitler.

HTTP isteği sırasında redirect yönlendirmeleri takip edilmez.

### HMAC İmzası

Worker, request body içeriğini HMAC-SHA256 kullanarak imzalar.

İmzalanan mesaj:

`timestamp + "." + requestBody`

İstek aşağıdaki header değerlerini içerir:

- `X-RelayOps-Delivery`
- `X-RelayOps-Event`
- `X-RelayOps-Event-Type`
- `X-RelayOps-Timestamp`
- `X-RelayOps-Signature`

Signature header formatı:

`t=<timestamp>,v1=<hex-signature>`

### Yanıt Sınırları

- Okunan maksimum HTTP yanıt gövdesi: 64 KiB.
- Her attempt için veritabanına kaydedilen maksimum yanıt gövdesi: 8 KiB.
- Kaydedilen hata mesajının maksimum uzunluğu: 2.000 karakter.

## 7. Retry ve Hata Yönetimi

```mermaid
flowchart TD
    Result["Webhook attempt sonucu"]
    Success{"HTTP 2xx mi?"}
    Retryable{"Hata yeniden denenebilir mi?"}
    Attempts{"Kalan attempt var mı?"}
    Retry["Delivery durumunu pending yap<br/>Exponential backoff + jitter planla"]
    Dead["Delivery durumunu dead_letter yap"]
    Done["Delivery durumunu succeeded yap"]

    Result --> Success
    Success -->|Evet| Done
    Success -->|Hayır| Retryable
    Retryable -->|Hayır| Dead
    Retryable -->|Evet| Attempts
    Attempts -->|Evet| Retry
    Attempts -->|Hayır| Dead
```

HTTP `408`, `425`, `429` ve `5xx` yanıtları yeniden denenebilir olarak değerlendirilir.

Yeniden denenebilir transport ve DNS hataları da retry kapsamındadır. SSRF hedeflerinin engellenmesi ve endpoint secret şifre çözme hataları dahil olmak üzere yeniden denenemeyen hatalar retry işlemine tabi tutulmaz.

Retry gecikmeleri exponential backoff ve jitter kullanılarak hesaplanır. Gecikme süresi en fazla bir saat olabilir.

Maksimum attempt sayısına ulaşıldığında delivery `dead_letter` durumuna geçirilir.

### Teslimat Garantisi ve Worker Varsayılanları

RelayOps, exactly-once değil at-least-once teslimat garantisi sağlar. Alıcı webhook isteğini kabul ettiği hâlde Worker sonucu veritabanına kaydedemeden durabilir. Lease süresi dolduğunda aynı delivery yeniden gönderilebilir. Tüketici sistemler tekrarları önlemek için sabit `X-RelayOps-Delivery` header değerini idempotency anahtarı olarak kullanmalıdır. Manuel replay mevcut delivery kaydını kullandığı için delivery ID ve header değeri değişmez. Receiver bu header değerini kalıcı olarak deduplicate ediyorsa replay isteğini daha önce işlenmiş sayıp atlayabilir. Receiver tarafındaki idempotency kontrolü manuel replay davranışını da hesaba katmalıdır. RelayOps replay için yeni bir delivery ID oluşturmaz.

| Ayar                            | Varsayılan | Davranış                                               |
| ------------------------------- | ---------: | ------------------------------------------------------ |
| Worker concurrency              |         10 | Bir batch içinde sahiplenilen maksimum delivery sayısı |
| Poll interval                   |   1.000 ms | İş bulunamadığında bekleme süresi                      |
| Lease süresi                    |  30.000 ms | Request timeout değerinden en az 5.000 ms uzun olmalı  |
| HTTP request timeout            |  10.000 ms | Her delivery isteği için                               |
| Webhook hedefi maksimum attempt |          8 | Oluşturulurken belirlenir; yeni teslimatlara aktarılır |
| Retry başlangıç gecikmesi       |   1.000 ms | Exponential backoff tabanı                             |
| Retry gecikme sınırı            |     1 saat | Jitter katsayısı: 0,5–1,5                              |

Bir event işlendiğinde endpoint için belirlenen maksimum deneme sayısı yeni oluşturulan her delivery kaydına kopyalanır. Endpoint ayarlarının düzenlenmesi mevcut teslimatları değiştirmez. Her delivery kendi limitini korur; manuel replay, ilgili delivery kaydının limitini replay bütçesi kadar artırır.

Varsayılan lease süresi HTTP timeout değerinden 20 saniye uzundur. Worker, sahiplenilen batch içindeki delivery kayıtlarını paralel işler ancak sonraki polling döngüsüne geçmeden önce batch içindeki tüm işlemlerin tamamlanmasını bekler. Endpoint başına ayrı bir concurrency sınırı bulunmamaktadır.

## 8. Lease Süresinin Dolması ve Fencing

`processing` durumundaki bir delivery, lease token ve bitiş zamanıyla ilişkilendirilir.

Worker bir attempt'i tamamlayamadan durursa başka bir Worker, lease süresi dolduktan sonra ilgili delivery'yi yeniden sahiplenebilir.

Kurtarma işlemi sırasında:

1. Önceki `started` durumundaki attempt başarısız olarak işaretlenir.
2. Hata kodu `LEASE_EXPIRED` olarak kaydedilir.
3. Maksimum attempt sayısına ulaşılmışsa delivery `dead_letter` durumuna geçirilir.
4. Aksi durumda yeni bir lease token ve attempt oluşturulur.

Worker, sonucu veritabanına kaydetmeden önce delivery'nin mevcut durumunu, lease token değerini, attempt numarasını ve lease bitiş zamanını doğrular.

Bu fencing kontrolü, eski bir Worker sürecinin yeni bir attempt tarafından oluşturulmuş sonucu geçersiz kılmasını önler.

Delivery durumu ve attempt geçmişi transaction içerisinde güncellenir.

## 9. Gözlemlenebilirlik ve Health Kontrolleri

### API

`GET /health`, PostgreSQL bağlantısını kontrol eder.

- `200`: API sağlıklı ve veritabanına erişilebiliyor.
- `503`: Veritabanı bağlantısı kullanılamıyor.

OpenAPI dokümanı `GET /openapi.json` adresinde sunulur.

### Worker

Worker, API'den bağımsız bir HTTP metrics sunucusu açar.

| Endpoint   | Açıklama                                   |
| ---------- | ------------------------------------------ |
| `/health`  | Worker metrics sunucusunun sağlık kontrolü |
| `/ready`   | Worker readiness kontrolü                  |
| `/metrics` | Prometheus metrikleri                      |

Metrics sunucusu mevcut yapılandırmada `127.0.0.1:9464` adresinde dinler.

Worker ayrıca zaman damgası, log seviyesi, servis kimliği ve bağlamsal alanları içeren yapılandırılmış JSON logları üretir.

## 10. Graceful Shutdown

### API

API, `SIGINT` veya `SIGTERM` sinyali aldığında Fastify uygulama yaşam döngüsü üzerinden kapanır. Veritabanı istemcisi `onClose` hook'u tarafından kapatılır.

### Worker

Worker, `SIGINT` veya `SIGTERM` sinyali aldığında:

1. Readiness durumunu başarısız olarak işaretler.
2. Aktif batch tamamlandıktan sonra yeni batch kabul etmeyi durdurur.
3. Metrics sunucusunu kapatır.
4. PostgreSQL istemcisini kapatır.

## 11. Yerel Geliştirme

Docker Compose, PostgreSQL servisini oluşturur.

API ve Worker bağımsız workspace uygulamaları olarak başlatılır. Web uygulaması Vite üzerinden çalışır ve geliştirme ortamındaki API isteklerini yerel API sürecine yönlendirir.

Root workspace, paket yönetimi için pnpm kullanır.

### Temel komutlar

```bash
pnpm install
docker compose up -d postgres
pnpm --filter @relayops/api dev
pnpm --filter @relayops/worker dev
pnpm --filter web dev
```

Workspace kontrollerini çalıştırmak için:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## 12. Mimari Sınırlar

- PostgreSQL, API ve Worker arasındaki ortak koordinasyon mekanizmasıdır.
- Event ingestion ve ilk delivery kayıtlarının oluşturulması atomiktir.
- Delivery işlemleri asenkron olarak gerçekleştirilir ve bağımsız şekilde ölçeklendirilebilir.
- Tenant sahipliği, tenant kapsamlı API işlemleri ve veritabanı ilişkileriyle korunur.
- Delivery attempt kayıtları, delivery durumundan ayrı olarak takip edilir.
- Endpoint secret değerleri diskte şifrelenmiş olarak saklanır ve gerektiğinde Worker tarafından çözülür.
- Delivery sonuçları lease-token fencing mekanizmasıyla korunur.
- API ve Worker bağımsız yaşam döngülerine ve gözlemlenebilirlik endpoint'lerine sahiptir.

## 13. Bilinen Sınırlamalar

### Veri Saklama

Event, delivery veya delivery attempt kayıtları için otomatik bir retention ya da temizleme politikası henüz uygulanmamıştır. Kayıtlar yaşlarına veya saklama sürelerine göre otomatik olarak silinmez.

### Kayıt Silme

Tenant silme işlemi, tenant'a ait API key, endpoint, event ve rate-limit kayıtlarına cascade uygular. Ancak endpoint foreign key ilişkisi `RESTRICT` kullandığından, delivery kayıtları hâlâ ilgili endpoint'lere referans veriyorsa tenant silme işlemi engellenebilir.

Event silme işlemi ilişkili delivery kayıtlarını cascade ile siler. Delivery silme işlemi de ilişkili delivery attempt kayıtlarını cascade ile siler.

Endpoint silme işlemi, ilişkili delivery kayıtları mevcut olduğu sürece engellenir. Böylece bağımlı delivery kayıtları silinene kadar endpoint ilişkisi korunur.

### Rate Limiting

API, tenant başına dakikada 120 kimliği doğrulanmış istekle sınırlı sabit pencereli rate limiting uygular. Aynı tenant'a ait tüm API key'ler ortak kotayı kullanır.

Geçersiz veya kimliği doğrulanmamış istekler bu kotayı tüketmez. Herkese açık tenant oluşturma endpoint'i, kimlik doğrulamalı rate-limiting akışının dışındadır.

Rate-limit durumu PostgreSQL üzerinde saklanır. Mevcut uygulama yapılandırılabilir bir limit veya veritabanından bağımsız dağıtık bir rate-limiting servisi sunmaz.

### PostgreSQL Bağımlılığı ve Deployment

PostgreSQL hem uygulama verilerini hem de kuyruk durumunu saklar. API ve Worker aynı veritabanına bağlıdır; PostgreSQL kullanılamadığında işler normal şekilde işlenemez.

Mevcut sürüm doğrudan public internete açılmak için değil, yerel geliştirme ve demo kullanımı için hazırlanmıştır. `POST /v1/tenants` endpointi kimlik doğrulaması olmadan tenant ve ilk API key değerini oluşturur. Bu endpoint authenticated rate-limiting akışının dışındadır. Public deployment öncesinde ek koruma gerekir.

### Circuit Breaker

Worker, webhook hedefleri için henüz circuit breaker mekanizması uygulamaz. Retry yönetimi, tek tek delivery attempt sonuçlarına ve yapılandırılmış retry politikasına dayanır.

### Endpoint Şifreleme Anahtarı Rotasyonu

Endpoint secret değerleri AES-256-GCM ile şifrelenir ve v1 ciphertext formatı kullanılır. Worker şu anda yalnızca secret key sürüm 1'i destekler ve tek bir `ENDPOINT_ENCRYPTION_KEY` yapılandırma değeri kullanır.

Birden fazla anahtarı destekleyen keyring veya otomatik yeniden şifreleme iş akışı bulunmamaktadır. Mevcut ciphertext kayıtları taşınmadan şifreleme anahtarının değiştirilmesi, daha önce saklanmış endpoint secret değerlerinin çözülememesine neden olabilir.

## 14. Mimari Kararlar

### Kuyruk Olarak PostgreSQL

- **Karar:** Kalıcı kuyruk durumu ve worker koordinasyonu için PostgreSQL kullanmak.
- **Neden:** Event ve delivery kayıtları zaten PostgreSQLde tutuluyor. Kuyruğu da aynı yerde tutunca event kabulü ve ilk delivery kayıtları tek transaction içinde oluşturulabiliyor; ikinci bir sistemi senkronize etmek gerekmiyor.
- **Alternatifler:** Redis tabanlı kuyruklar veya Kafka.
- **Takaslar:** Ek altyapı ve sistemler arası tutarlılık sorunları önleniyor. Buna karşılık kuyruk yükü uygulama veritabanıyla paylaşılıyor.

### Satır Kilitleme, Lease ve Fencing

- **Karar:** İşleri `FOR UPDATE SKIP LOCKED` ile sahiplenmek; işlem sürecini süreli lease ve lease-token fencing ile korumak.
- **Neden:** Workerlar birbirinden farklı kayıtları aynı anda alabilir. Bir Worker durursa lease süresi dolduğunda başka bir Worker teslimatı tekrar alabilir.
- **Alternatifler:** Tek worker, uygulama seviyesinde kilitleme veya ayrı kuyruk altyapısı.
- **Takaslar:** Recovery ve fencing karmaşıklık getirir. Eski workerların güncel olmayan sonuçları kaydetmesini önler, ancak harici HTTP işlemlerinin yinelenmesini engelleyemez.

### Tenant Kapsamlı Composite Foreign Key

- **Karar:** Delivery kayıtlarında `tenantId` ve ilgili kayıt ID değerini içeren composite foreign key kullanmak.
- **Neden:** Veritabanı, delivery kaydının bağlı olduğu event ve endpointin aynı tenant’a ait olduğunu kontrol eder.
- **Alternatifler:** Yalnızca uygulama seviyesinde sahiplik kontrolü veya tek kolonlu foreign key.
- **Takaslar:** Şema ve indeksler daha ayrıntılı olur; tenant ilişkilerinin bütünlüğü yalnızca uygulama koduna bırakılmaz.

### Retry Jitter

- **Karar:** Exponential backoff gecikmelerine rastgele jitter uygulamak.
- **Neden:** Jitter olmazsa aynı anda hata alan teslimatlar yine aynı anda retry yapabilir ve yeni bir trafik artışı oluşturabilir.
- **Alternatifler:** Sabit gecikme veya deterministik exponential backoff.
- **Takaslar:** Retry zamanlaması daha az öngörülebilir olur; eşzamanlı retry yükündeki ani artışlar azalır.

## İlgili Dokümantasyon

- [English README](./README.md)
- [Turkish README](./README.tr.md)
- [English Architecture](./ARCHITECTURE.md)
- [Turkish Architecture](./ARCHITECTURE.tr.md)
- [English Demo Guide](./docs/DEMO.md)
- [Turkish Demo Guide](./docs/DEMO.tr.md)

---

**English documentation:** [ARCHITECTURE.md](ARCHITECTURE.md)  
**Türkçe ana dokümantasyon:** [README.tr.md](README.tr.md)  
**Demo rehberi:** [docs/DEMO.tr.md](docs/DEMO.tr.md)

### Kullanıcı Hesapları Yerine API Key

- **Karar:** Dashboard ve API isteklerinde tenant kapsamlı API key kullanılır. Kullanıcı hesabı, parola veya rol sistemi bulunmaz.
- **Neden:** Bu yaklaşım kapsamı webhook teslimatı ve tenant izolasyonuna odaklar. API keyler ayrı ayrı etiketlenebilir ve iptal edilebilir; böylece farklı operatörler veya entegrasyonlar için ayrı kimlik bilgileri kullanılabilir.
- **Alternatifler:** Kullanıcı rolleriyle e-posta/parola hesapları veya yalnızca ingestion işlemlerinde API key kullanılan ayrı bir dashboard giriş sistemi.
- **Ödünleşimler:** Kaybolan API key kurtarılamaz; yenisini oluşturmak için başka bir aktif API key kullanılmalıdır. Son aktif key ve mevcut istekte kullanılan key iptal edilemez. Kullanıcı bazlı denetim izi veya salt okunur rol bulunmaz.
