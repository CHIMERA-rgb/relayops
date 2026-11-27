export const docsEn = {
  "docs.001": "CONTENTS",
  "docs.002": "API reference",
  "docs.003": "DEVELOPER RESOURCES",
  "docs.004": "RelayOps API Documentation",
  "docs.005":
    "Create events, manage webhook destinations, and oversee delivery workflows through the HTTP API.",
  "docs.006": "Getting started",
  "docs.007": "The essentials for integrating with the RelayOps API.",
  "docs.008":
    "RelayOps accepts events and creates delivery records for active webhook endpoints. Deliveries are processed by a separate worker process. The API uses JSON requests and responses.",
  "docs.009": "API PREFIX",
  "docs.010": "CONTENT TYPE",
  "docs.011": "AUTHENTICATION",
  "docs.012": "In the local development environment, frontend requests to",
  "docs.013": "are routed through the Vite proxy to",
  "docs.014": "When accessing the API directly, use the",
  "docs.015": "prefix.",
  "docs.016": "Health check",
  "docs.017": "Checks API and database connectivity.",
  "docs.018": "This endpoint does not require authentication. It returns",
  "docs.019": "when the database connection succeeds, and",
  "docs.020": "when the database connection fails.",
  "docs.021": "Successful response · 200 OK",
  "docs.022": "Database connection failure · 503",
  "docs.023": "Create a tenant",
  "docs.024": "Creates a tenant and its initial API key.",
  "docs.025": "Creating a tenant does not require an API key.",
  "docs.026":
    "is required and must contain between 2 and 120 characters. The generated API key is returned only in this response.",
  "docs.027": "Response · 201 Created",
  "docs.028":
    "The API key is displayed only in the creation response. Store it securely; it is not included in subsequent responses.",
  "docs.029": "Authentication",
  "docs.030": "Access tenant-scoped resources using an API key.",
  "docs.031":
    "All API endpoints except the health check and tenant creation require Bearer token authentication.",
  "docs.032": "API key format",
  "docs.033": "API keys",
  "docs.034":
    "followed by a 43-character token. After validating the key format, the API verifies the key against its stored database hash.",
  "docs.035": "Example request",
  "docs.036": "Example request",
  "docs.037":
    "Never expose API keys in public client-side code or commit them to source control. Anyone with an API key can access the associated tenant resources.",
  "docs.038": "Authentication errors",
  "docs.039": "The Authorization header is missing or is not in Bearer format.",
  "docs.040": "The API key is invalid, malformed, or revoked.",
  "docs.041": "Tenant and API key management",
  "docs.042": "Manage the tenant profile and API keys.",
  "docs.043": "View tenant details",
  "docs.044": "Returns the tenant profile.",
  "docs.045": "Update tenant name",
  "docs.046": "Updates the tenant display name.",
  "docs.047":
    "The name field is required and must contain 2–120 characters after trimming.",
  "docs.048": "List API keys",
  "docs.049": "Lists all API keys belonging to the tenant.",
  "docs.050":
    "The key value itself is never returned. Revoked keys are also included. Records are sorted by creation date, newest first.",
  "docs.051": "Create an API key",
  "docs.052": "Creates a new API key.",
  "docs.053":
    "The name field is required and must contain 1–80 characters after trimming.",
  "docs.054":
    "The API key is shown only in the creation response and cannot be viewed again. Store it securely.",
  "docs.055": "Revoke an API key",
  "docs.056": "Revokes a tenant API key.",
  "docs.057": "The API key ID is not a valid UUID.",
  "docs.058": "The API key was not found or does not belong to this tenant.",
  "docs.059": "The key used for the current request cannot revoke itself.",
  "docs.060": "The API key has already been revoked.",
  "docs.061": "The tenant’s last active API key cannot be revoked.",
  "docs.062":
    "The API key used for the current request cannot revoke itself. The tenant’s last active key also cannot be revoked.",
  "docs.063": "Send events",
  "docs.064": "Create and list events, and learn how idempotency is handled.",
  "docs.065":
    "Creates an event and generates delivery records for active endpoints.",
  "docs.066": "When sending an event, include",
  "docs.067": "and an object-valued",
  "docs.068": "field. Every request must include a unique",
  "docs.069": "header.",
  "docs.070": "Request body",
  "docs.071": "Field requirements",
  "docs.072": "Required string. 1–200 characters after trimming.",
  "docs.073": "Required JSON object.",
  "docs.074": "Required header. 1–200 characters after trimming.",
  "docs.075": "New event response · 202 Accepted",
  "docs.076": "Duplicate event response · 200 OK",
  "docs.077":
    "The event was accepted and delivery records were created for active endpoints.",
  "docs.078": "Duplicate",
  "docs.079": "A request previously processed with the same key and payload.",
  "docs.080": "Conflict",
  "docs.081":
    "The same idempotency key was used with a different request payload.",
  "docs.082": "Requests made with the same",
  "docs.083":
    "and an identical payload do not create a new event. The API compares request contents using the event type and canonical JSON payload. If the same key is used with different content, it returns",
  "docs.084": ".",
  "docs.085": "List events",
  "docs.086": "Lists events belonging to the tenant.",
  "docs.087": "The supported query parameters are",
  "docs.088": ". The default limit is 25, with an allowed range of 1–100.",
  "docs.089": "List response",
  "docs.090": "Endpoint management",
  "docs.091": "Create, list, and manage webhook destinations.",
  "docs.092": "Create an endpoint",
  "docs.093": "Creates a new webhook destination.",
  "docs.094": "are required.",
  "docs.095": "is optional and defaults to 8. Unknown fields are rejected.",
  "docs.096": "1–120 characters. Leading and trailing whitespace is trimmed.",
  "docs.097":
    "Must contain 1–2048 characters and be a valid HTTP or HTTPS URL.",
  "docs.098": "Must be an integer between 1 and 20. Defaults to 8.",
  "docs.099":
    "The signing secret generated when an endpoint is created is returned only in the creation response. Store it securely. List and update responses do not include the secret.",
  "docs.100": "URL validation rules",
  "docs.101":
    "The endpoint URL is validated before it is saved. Only HTTP and HTTPS protocols are supported.",
  "docs.102": "Only http:// and https:// are accepted.",
  "docs.103": "The URL must not contain a username or password.",
  "docs.104": "URL fragments are not accepted.",
  "docs.105":
    "localhost, localhost.localdomain, .localhost, .local, and .internal addresses are blocked.",
  "docs.106": "Private or reserved IP addresses are not accepted.",
  "docs.107":
    "The hostname must resolve to one or more public unicast IP addresses. DNS resolution has a maximum timeout of 5 seconds.",
  "docs.108":
    "The API rejects local network and localhost addresses as endpoint destinations. Invalid URLs or unsafe destinations result in",
  "docs.109": ". Temporary DNS failures or timeouts result in",
  "docs.110": "List endpoints",
  "docs.111": "Lists endpoints belonging to the tenant.",
  "docs.112": "List response · 200 OK",
  "docs.113":
    "List responses do not include the signing secret. Records are sorted by creation date, newest first.",
  "docs.114": "Update an endpoint",
  "docs.115": "Updates the endpoint name or URL.",
  "docs.116": "An update request must include at least one of these fields:",
  "docs.117":
    ". An updated URL is subject to the same validation rules as a newly created endpoint.",
  "docs.118": "Response · 200 OK",
  "docs.119":
    "Updating an endpoint does not return or change its signing secret. The endpoint status and maxAttempts value cannot be changed through this endpoint.",
  "docs.120": "Change endpoint status",
  "docs.121": "Disables the endpoint.",
  "docs.122": "Re-enables the endpoint.",
  "docs.123": "Status update response · 200 OK",
  "docs.124": "sets the status to",
  "docs.125": "sets the status to",
  "docs.126": ".",
  "docs.127":
    "Disabled endpoints are not selected as delivery destinations for new events. Re-enabled endpoints can receive deliveries for new events.",
  "docs.128": "Deliveries",
  "docs.129":
    "Monitor webhook deliveries, inspect their details, and replay them.",
  "docs.130": "List deliveries",
  "docs.131": "Lists deliveries scoped to the authenticated tenant.",
  "docs.132":
    "Deliveries are sorted from newest to oldest. Results can be filtered by status, endpoint, and event ID. Unknown query parameters are rejected.",
  "docs.133":
    "Number of records per page. Default: 25; minimum: 1; maximum: 100.",
  "docs.134":
    "Opaque cursor returned in pagination.nextCursor in the previous response.",
  "docs.135": "pending, processing, succeeded, or dead_letter.",
  "docs.136": "Filter by endpoint UUID.",
  "docs.137": "Filter by event UUID.",
  "docs.138": "For the next page, send",
  "docs.139": "as a URL-encoded value in the",
  "docs.140": "parameter.",
  "docs.141": "is false,",
  "docs.142": "is null. Do not depend on the internal structure of the cursor.",
  "docs.143": "Delivery details",
  "docs.144":
    "Returns the delivery record, related event and endpoint details, and attempt history.",
  "docs.145":
    "The data field contains the delivery record, related event and endpoint details, and attempt history. Attempts are returned in descending attemptNumber order.",
  "docs.146": "Retry policy",
  "docs.147":
    "HTTP 2xx responses indicate success. HTTP 408, 425, 429, and 5xx responses may be retried. Other HTTP responses are not retried. Transient transport errors, such as network failures and timeouts, may also be retried; permanent errors, such as SSRF violations and invalid URLs, are not.",
  "docs.148":
    "Retries use exponential backoff with jitter. The base delay is 1 second, increases exponentially with each attempt, and is capped at 1 hour. The jitter multiplier ranges from 0.5 to 1.5. A retry occurs only when the error is retryable and attemptCount is lower than maxAttempts.",
  "docs.149":
    "When a delivery lease expires while being processed by a worker, its in-flight attempt is closed with the",
  "docs.150": "Replay is available only for deliveries in the",
  "docs.151": "The API key used for the current request cannot revoke itself.",
  "docs.152":
    "error. A new attempt starts if retry budget remains; otherwise the delivery moves to",
  "docs.153": "status.",
  "docs.154": "Replay a dead-letter delivery",
  "docs.155": "Queues a delivery in the dead_letter state again.",
  "docs.156": "Successful response · 202 Accepted",
  "docs.157":
    "state. The associated endpoint must exist and be enabled. The operation preserves the current",
  "docs.158": "value and attempt history, increases",
  "docs.159":
    " by 8, queues the delivery immediately, and clears lease information. Last-error details and historical attempt records are not reset.",
  "docs.160": "Replay error responses",
  "docs.161": "The delivery ID is not a valid UUID.",
  "docs.162":
    "The delivery was not found or does not belong to the authenticated tenant.",
  "docs.163": "The endpoint associated with the delivery was not found.",
  "docs.164": "The delivery is not in the dead_letter state.",
  "docs.165": "The associated endpoint is disabled.",
  "docs.166": "Delivery states",
  "docs.167": "Waiting to be processed or retried.",
  "docs.168": "Currently being processed by a worker.",
  "docs.169":
    "The webhook was delivered successfully with a 2xx HTTP response.",
  "docs.170":
    "A non-retryable error occurred or the retry budget was exhausted.",
  "docs.171": "Dashboard metrics",
  "docs.172":
    "View tenant-scoped statistics for endpoints, events, deliveries, and the queue.",
  "docs.173": "Returns dashboard metrics for the selected period.",
  "docs.174":
    "The dashboard endpoint returns operational metrics for the authenticated tenant in a single response. All metrics are scoped to the tenant associated with the API key.",
  "docs.175": "Query parameters",
  "docs.176": "Statistics period. Allowed values:",
  "docs.177": ". Default:",
  "docs.178": "Response fields",
  "docs.179": "The selected period used to calculate statistics.",
  "docs.180": "Timestamp when the response was generated, in ISO 8601 format.",
  "docs.181": "Total number of endpoints belonging to the tenant.",
  "docs.182": "Number of active endpoints.",
  "docs.183": "Number of disabled endpoints.",
  "docs.184": "Number of events created during the selected period.",
  "docs.185":
    "Number of deliveries created during the selected period whose current status is succeeded.",
  "docs.186":
    "Number of deliveries created during the selected period whose current status is dead_letter.",
  "docs.187":
    "Percentage of succeeded deliveries among all succeeded and dead_letter deliveries. Returns 0 when the denominator is zero. The value is expressed as a percentage with two decimal places.",
  "docs.188": "Current number of pending deliveries for the tenant.",
  "docs.189": "Current number of processing deliveries for the tenant.",
  "docs.190": " section shows the tenant’s current endpoint states.",
  "docs.191": " are calculated for the selected time range. In contrast,",
  "docs.192":
    "show the entire current queue regardless of the selected period.",
  "docs.193": "Supported periods",
  "docs.194": "Last 24 hours.",
  "docs.195": "Last 7 days.",
  "docs.196": "Last 30 days.",
  "docs.197": "Invalid period response · 400 Bad Request",
  "docs.198": "is not one of the supported values, the API returns",
  "docs.199":
    ". This endpoint requires authentication; access is denied without an API key.",
  "docs.200": "Pagination",
  "docs.201": "Navigate large datasets using cursor-based pagination.",
  "docs.202":
    "Event and delivery listing endpoints use cursor-based pagination. The first request does not include",
  "docs.203": ". Use the",
  "docs.204": "value from the response in the next request.",
  "docs.205": "Supported parameters",
  "docs.206": "Integer between 1 and 100. Default: 25.",
  "docs.207": "Opaque pagination cursor returned in the previous response.",
  "docs.208": "Example response",
  "docs.209": "Next page",
  "docs.210":
    "Treat the cursor as opaque. Do not parse its contents or attempt to generate one yourself.",
  "docs.211":
    "is false, no further pages are available. If an invalid cursor is provided, the API returns",
  "docs.212": "Error codes",
  "docs.213":
    "HTTP statuses and error codes you may encounter in API responses.",
  "docs.214":
    "When request validation or resource operations fail, the API returns an error response with the appropriate HTTP status code. Error responses include the fields",
  "docs.215": ". Validation errors may also include the",
  "docs.216": "field.",
  "docs.217": "The request body or query parameters are invalid.",
  "docs.218": "The Idempotency-Key header is missing or invalid.",
  "docs.219": "The pagination cursor is invalid.",
  "docs.220": "The endpoint ID is not a valid UUID.",
  "docs.221": "The endpoint URL or destination failed validation.",
  "docs.222": "The endpoint was not found.",
  "docs.223": "The delivery was not found.",
  "docs.224": "The tenant was not found.",
  "docs.225":
    "The same idempotency key was used with a different request payload.",
  "docs.226": "The delivery is not in a replayable state.",
  "docs.227": "The endpoint for the delivery to be replayed is disabled.",
  "docs.228":
    "DNS resolution failed temporarily or did not complete within 5 seconds. The request can be retried.",
  "docs.229": "An unexpected server error occurred.",
  "docs.230": "Idempotency conflict response",
  "docs.231": "Validation error example",
  "docs.232": "HTTP status summary",
  "docs.233": "Success",
  "docs.234": "The request was processed or accepted successfully.",
  "docs.235": "Client error",
  "docs.236": "The request was rejected due to validation or resource state.",
  "docs.237": "Server error",
  "docs.238": "An error occurred in the API or a dependent service.",
  "docs.239":
    "During integration, evaluate the HTTP status and error code together. In particular, for",
  "docs.240":
    "responses, check the relevant resource state before retrying the request without changes.",
  "docs.241": "Developer documentation",
  "docs.242":
    "UTC time buckets containing the number of events created in each bucket.",
  "docs.243":
    "UTC time buckets containing completed successful HTTP delivery attempts.",
  "docs.244":
    "UTC time buckets containing completed failed HTTP delivery attempts.",
  "docs.245":
    "UTC time buckets containing started retry attempts. Attempts after the first are counted.",
  "docs.246":
    "50th percentile duration in milliseconds across completed HTTP attempts. Null when no samples exist.",
  "docs.247":
    "95th percentile duration in milliseconds across completed HTTP attempts. Null when no samples exist.",
  "docs.248":
    "Number of completed HTTP attempts included in the latency percentile calculation.",
  "docs.249":
    "Timestamps in analytics time series mark UTC bucket boundaries. Latency percentiles are calculated from completed attempts within the selected rolling period and exclude lease-expiration records.",
  "docs.250": "View the OpenAPI 3.1 contract (JSON)",
  "docs.251": "and",
  "docs.252": "or",
  "docs.253": "Rate limiting",
  "docs.254":
    "The API allows 120 authenticated requests per minute per tenant. All API keys belonging to the same tenant share this quota. Unauthenticated and invalid API key requests do not consume it. Tenant creation is excluded from this limit.",
  "docs.255":
    "Requests exceeding the limit receive 429 RATE_LIMIT_EXCEEDED. The Retry-After response header specifies the number of seconds until the current rate-limit window resets.",
} as const;

export const docsTr = {
  "docs.001": "İÇİNDEKİLER",
  "docs.002": "API referansı",
  "docs.003": "GELİŞTİRİCİ KAYNAKLARI",
  "docs.004": "RelayOps API Dokümantasyonu",
  "docs.005":
    "Olay oluşturma, webhook hedeflerini yönetme ve teslimat süreçlerini HTTP API üzerinden kontrol et.",
  "docs.006": "Başlangıç",
  "docs.007": "RelayOps API ile entegrasyon kurmak için temel bilgiler.",
  "docs.008":
    "RelayOps, olayları kabul eder ve etkin webhook hedefleri için teslimat kayıtları oluşturur. Teslimat işlemleri ayrı bir worker sürecinde yürütülür. API, JSON istek ve yanıtları kullanır.",
  "docs.009": "API ÖN EKİ",
  "docs.010": "İÇERİK TÜRÜ",
  "docs.011": "KİMLİK DOĞRULAMA",
  "docs.012": "Yerel geliştirme ortamında ön yüz istekleri",
  "docs.013": "üzerinden Vite proxy aracılığıyla",
  "docs.014": "adresine yönlendirilir. API adresine doğrudan erişirken",
  "docs.015": "ön ekini kullan.",
  "docs.016": "Sağlık kontrolü",
  "docs.017": "API ve veritabanı bağlantısını kontrol eder.",
  "docs.018":
    "Bu API uç noktası kimlik doğrulama gerektirmez. Veritabanı bağlantısı başarılıysa",
  "docs.019": ", başarısızsa",
  "docs.020": "döndürür.",
  "docs.021": "Başarılı yanıt · 200 OK",
  "docs.022": "Veritabanı bağlantı hatası · 503",
  "docs.023": "Çalışma alanı oluşturma",
  "docs.024": "Yeni çalışma alanı ve başlangıç API anahtarı oluşturur.",
  "docs.025": "Çalışma alanı oluşturma işlemi API anahtarı gerektirmez.",
  "docs.026":
    "alanı zorunludur ve 2–120 karakter arasında olmalıdır. Oluşturulan API anahtarı yalnızca bu yanıt içinde döndürülür.",
  "docs.027": "Yanıt · 201 Created",
  "docs.028":
    "API anahtarı oluşturma yanıtında yalnızca bir kez gösterilir. Anahtarı güvenli şekilde sakla. Sonraki isteklerde anahtar tekrar döndürülmez.",
  "docs.029": "Kimlik doğrulama",
  "docs.030": "API anahtarı ile çalışma alanı kapsamındaki kaynaklara erişim.",
  "docs.031":
    "Sağlık kontrolü ve çalışma alanı oluşturma dışındaki API uç noktaları Bearer Token kimlik doğrulaması gerektirir.",
  "docs.032": "API anahtarı biçimi",
  "docs.033": "API anahtarları",
  "docs.034":
    "ön ekini izleyen 43 karakterden oluşan bir token içerir. API, anahtar biçimini doğruladıktan sonra anahtarı veritabanında saklanan hash değeriyle karşılaştırır.",
  "docs.035": "Örnek istek",
  "docs.036": "İstek örneği",
  "docs.037":
    "API anahtarlarını herkese açık istemci tarafı kodlarında kullanma veya kaynak kod deposuna ekleme. API anahtarına sahip olan herkes ilgili çalışma alanının kaynaklarına erişebilir.",
  "docs.038": "Kimlik doğrulama hataları",
  "docs.039": "Authorization başlığı eksik veya Bearer biçiminde değil.",
  "docs.040": "API anahtarı geçersiz, biçimi hatalı veya iptal edilmiş.",
  "docs.041": "Çalışma alanı ve API anahtarı yönetimi",
  "docs.042": "Çalışma alanı profilini ve API anahtarlarını yönet.",
  "docs.043": "Çalışma alanı bilgilerini görüntüleme",
  "docs.044": "Çalışma alanı profilini döndürür.",
  "docs.045": "Çalışma alanı adını güncelleme",
  "docs.046": "Çalışma alanının görünen adını günceller.",
  "docs.047":
    "name alanı zorunludur. Başındaki ve sonundaki boşluklar temizlendikten sonra 2–120 karakter arasında olmalıdır.",
  "docs.048": "API anahtarlarını listeleme",
  "docs.049": "Çalışma alanına ait API anahtarlarını listeler.",
  "docs.050":
    "Anahtarın kendisi döndürülmez. İptal edilmiş anahtarlar da listelenir. Kayıtlar oluşturulma tarihine göre yeniden eskiye sıralanır.",
  "docs.051": "API anahtarı oluşturma",
  "docs.052": "Yeni API anahtarı oluşturur.",
  "docs.053":
    "name alanı zorunludur. Başındaki ve sonundaki boşluklar temizlendikten sonra 1–80 karakter arasında olmalıdır.",
  "docs.054":
    "API anahtarı yalnızca oluşturma yanıtında gösterilir. Daha sonra tekrar görüntülenemez. Anahtarı güvenli şekilde sakla.",
  "docs.055": "API anahtarını iptal etme",
  "docs.056": "Çalışma alanının API anahtarını iptal eder.",
  "docs.057": "API anahtarı kimliği geçerli bir UUID değil.",
  "docs.058": "API anahtarı bulunamadı veya çalışma alanına ait değil.",
  "docs.059": "Mevcut istekte kullanılan anahtar kendisini iptal edemez.",
  "docs.060": "API anahtarı daha önce iptal edilmiş.",
  "docs.061": "Çalışma alanının son aktif API anahtarı iptal edilemez.",
  "docs.062":
    "Mevcut istekte kullanılan API anahtarı kendisini iptal edemez. Çalışma alanının son aktif anahtarı da iptal edilemez.",
  "docs.063": "Olay gönderimi",
  "docs.064":
    "Olay oluşturma, listeleme ve yinelenen isteklerin nasıl tekilleştirildiğini (idempotency) açıklama.",
  "docs.065":
    "Olay oluşturur ve etkin webhook hedefleri için teslimat kayıtları üretir.",
  "docs.066": "Bir olay gönderirken",
  "docs.067": "alanı ve nesne türünde bir",
  "docs.068": "alanı gönderilmelidir. Her istekte benzersiz bir",
  "docs.069": "başlığı bulunmalıdır.",
  "docs.070": "İstek gövdesi",
  "docs.071": "Alan gereksinimleri",
  "docs.072": "Zorunlu string. Trim sonrası 1–200 karakter.",
  "docs.073": "Zorunlu JSON object.",
  "docs.074": "Zorunlu header. Trim sonrası 1–200 karakter.",
  "docs.075": "Yeni olay yanıtı · 202 Accepted",
  "docs.076": "Tekrarlanan olay yanıtı · 200 OK",
  "docs.077":
    "Olay kabul edildi ve etkin webhook hedefleri için teslimat kayıtları oluşturuldu.",
  "docs.078": "Duplicate",
  "docs.079": "Aynı anahtar ve aynı içerikle daha önce işlenmiş istek.",
  "docs.080": "Conflict",
  "docs.081":
    "Aynı idempotency anahtarı farklı bir istek gövdesiyle kullanıldı.",
  "docs.082": "Aynı",
  "docs.083":
    "anahtar ve aynı içerikle yapılan tekrar istekleri yeni bir olay oluşturmaz. API, istek içeriğini olay türü ve kanonik JSON payload üzerinden karşılaştırır. Aynı anahtar farklı içerikle kullanılırsa",
  "docs.084": "döner.",
  "docs.085": "Olayları listeleme",
  "docs.086": "Çalışma alanına ait olay kayıtlarını listeler.",
  "docs.087": "Desteklenen sorgu parametreleri:",
  "docs.088": ". Varsayılan limit 25, izin verilen aralık 1–100 arasındadır.",
  "docs.089": "Liste yanıtı",
  "docs.090": "Webhook hedefi yönetimi",
  "docs.091": "Webhook hedeflerini oluşturma, listeleme ve yönetme.",
  "docs.092": "Webhook hedefi oluşturma",
  "docs.093": "Yeni bir webhook hedefi oluşturur.",
  "docs.094": "zorunludur.",
  "docs.095":
    "isteğe bağlıdır; varsayılan değeri 8'dir. Bilinmeyen alanlar kabul edilmez.",
  "docs.096": "1–120 karakter. Başındaki ve sonundaki boşluklar temizlenir.",
  "docs.097": "1–2048 karakter. HTTP veya HTTPS adresi olmalıdır.",
  "docs.098": "1–20 arasında tam sayı. Varsayılan 8.",
  "docs.099":
    "Webhook hedefi oluşturulurken üretilen imzalama gizli anahtarı yalnızca oluşturma yanıtında döndürülür. Bu değeri güvenli şekilde sakla. Listeleme ve güncelleme yanıtlarında secret alanı bulunmaz.",
  "docs.100": "URL doğrulama kuralları",
  "docs.101":
    "Webhook hedefinin URL adresi kaydedilmeden önce doğrulanır. Yalnızca HTTP ve HTTPS protokolleri desteklenir.",
  "docs.102": "Yalnızca http:// ve https:// adresleri kabul edilir.",
  "docs.103": "URL kullanıcı adı veya parola içeremez.",
  "docs.104": "URL parçaları (fragment) kabul edilmez.",
  "docs.105":
    "localhost, localhost.localdomain, .localhost, .local ve .internal adresleri engellenir.",
  "docs.106": "Özel veya ayrılmış IP adresleri kabul edilmez.",
  "docs.107":
    "Ana bilgisayar adı çözümlenmeli ve çözümlenen tüm IP adresleri genel kullanıma açık unicast adresleri olmalıdır. DNS çözümlemesi en fazla 5 saniye sürebilir.",
  "docs.108":
    "Yerel ağdaki veya localhost üzerindeki adresler webhook hedefi olarak kullanılamaz. Geçersiz URL veya güvenli olmayan hedef için",
  "docs.109": ", geçici DNS hataları veya zaman aşımları için",
  "docs.110": "Webhook hedeflerini listeleme",
  "docs.111": "Çalışma alanına ait webhook hedeflerini listeler.",
  "docs.112": "Liste yanıtı · 200 OK",
  "docs.113":
    "Listeleme yanıtında imzalama gizli anahtarı bulunmaz. Kayıtlar oluşturulma tarihine göre yeniden eskiye sıralanır.",
  "docs.114": "Webhook hedefini güncelleme",
  "docs.115": "Webhook hedefinin adını veya URL adresini günceller.",
  "docs.116": "Güncelleme isteğinde",
  "docs.117":
    "alanlarından en az biri gönderilmelidir. Güncellenen URL, webhook hedefi oluşturma işlemindeki URL doğrulama kurallarına tabidir.",
  "docs.118": "Yanıt · 200 OK",
  "docs.119":
    "Webhook hedefi güncellendiğinde imzalama gizli anahtarı döndürülmez veya değiştirilmez. Bu API uç noktası üzerinden hedefin durumu ya da maxAttempts değeri değiştirilemez.",
  "docs.120": "Webhook hedefinin durumunu değiştirme",
  "docs.121": "Webhook hedefini devre dışı bırakır.",
  "docs.122": "Webhook hedefini yeniden etkinleştirir.",
  "docs.123": "Durum değiştirme yanıtı · 200 OK",
  "docs.124": "yanıtı status değerini",
  "docs.125": "yanıtı ise status değerini",
  "docs.126": "olur.",
  "docs.127":
    "Devre dışı bırakılan webhook hedefleri yeni olaylar için teslimat hedefi olarak seçilmez. Yeniden etkinleştirilen hedefler yeni olayların teslimatlarını alabilir.",
  "docs.128": "Teslimatlar",
  "docs.129":
    "Webhook teslimatlarını izleme, detaylarını inceleme ve yeniden oynatma.",
  "docs.130": "Teslimat listeleme",
  "docs.131":
    "Kimliği doğrulanmış çalışma alanı kapsamındaki teslimatları listeler.",
  "docs.132":
    "Teslimatlar yeniden eskiye doğru sıralanır. Sonuçlar duruma, webhook hedefine ve olay kimliğine göre filtrelenebilir. Bilinmeyen sorgu parametreleri reddedilir.",
  "docs.133":
    "Sayfa başına kayıt sayısı. Varsayılan 25, minimum 1, maksimum 100.",
  "docs.134":
    "Önceki yanıttaki pagination.nextCursor alanından alınan opak sayfalama belirteci.",
  "docs.135": "pending, processing, succeeded veya dead_letter.",
  "docs.136": "Webhook hedefi UUID değerine göre filtreleme.",
  "docs.137": "Olay UUID değerine göre filtreleme.",
  "docs.138": "Sonraki sayfa için",
  "docs.139": "değerini URL kodlaması uygulayarak",
  "docs.140": "parametresiyle gönder.",
  "docs.141": "false olduğunda",
  "docs.142": "null olur. Sayfalama belirtecinin iç yapısına bağımlı olma.",
  "docs.143": "Teslimat detayları",
  "docs.144":
    "Teslimat kaydını, ilişkili olay ve webhook hedefi bilgilerini ve deneme geçmişini döndürür.",
  "docs.145":
    "data alanı teslimat kaydını, ilişkili olay ve webhook hedefi ayrıntılarını ve deneme geçmişini içerir. Denemeler, attemptNumber değerine göre azalan sırada döndürülür.",
  "docs.146": "Yeniden deneme politikası",
  "docs.147":
    "HTTP 2xx yanıtları başarılı kabul edilir. HTTP 408, 425, 429 ve 5xx yanıtları yeniden denenebilir. Diğer HTTP yanıtları yeniden denenmez. Ağ hataları ve zaman aşımları gibi geçici aktarım hataları da yeniden denenebilir; SSRF ihlalleri ve geçersiz URL gibi kalıcı hatalar yeniden denenmez.",
  "docs.148":
    "Yeniden denemelerde üstel gecikme (exponential backoff) ve rastgele sapma (jitter) kullanılır. Temel gecikme 1 saniyedir, her denemede üstel olarak artar ve en fazla 1 saat olabilir. Rastgele sapma çarpanı 0,5 ile 1,5 arasındadır. Yalnızca hata yeniden denenebilir olduğunda ve attemptCount değeri maxAttempts değerinden küçük olduğunda yeniden deneme yapılır.",
  "docs.149":
    "Worker tarafından işlenirken lease süresi dolan bir teslimatın açık denemesi",
  "docs.150": "Yeniden oynatma yalnızca",
  "docs.151": "Mevcut istekte kullanılan API anahtarı kendisini iptal edemez.",
  "docs.152":
    "hatasıyla kapatılır. Deneme bütçesi devam ediyorsa yeni bir attempt başlatılır; bütçe dolmuşsa teslimat",
  "docs.153": "durumuna geçer.",
  "docs.154": "Dead letter teslimatını yeniden oynatma",
  "docs.155": "Dead letter durumundaki teslimatı yeniden kuyruğa alır.",
  "docs.156": "Başarılı yanıt · 202 Accepted",
  "docs.157":
    "durumundaki teslimatlar için kullanılabilir. İlişkili webhook hedefi mevcut ve etkin olmalıdır. İşlem mevcut",
  "docs.158": "değerini ve deneme geçmişini korur, maxAttempts değerini",
  "docs.159":
    " artırır, teslimatı hemen kuyruğa alır ve lease bilgilerini temizler. Son hata bilgileri ve geçmiş deneme kayıtları sıfırlanmaz.",
  "docs.160": "Yeniden oynatma hata yanıtları",
  "docs.161": "Teslimat kimliği geçerli bir UUID değil.",
  "docs.162":
    "Teslimat bulunamadı veya kimliği doğrulanmış çalışma alanına ait değil.",
  "docs.163": "Teslimatla ilişkili webhook hedefi bulunamadı.",
  "docs.164": "Teslimat dead_letter durumunda değil.",
  "docs.165": "İlişkili webhook hedefi devre dışı.",
  "docs.166": "Teslimat durumları",
  "docs.167": "İşlenmek veya yeniden denenmek üzere bekliyor.",
  "docs.168": "Worker tarafından işleniyor.",
  "docs.169":
    "Webhook hedefi 2xx HTTP yanıtıyla başarıyla teslimatı tamamladı.",
  "docs.170":
    "Yeniden denenemeyen bir hata oluştu veya deneme bütçesi tükendi.",
  "docs.171": "Dashboard metrikleri",
  "docs.172":
    "Webhook hedefleri, olaylar, teslimatlar ve kuyruk için çalışma alanı kapsamındaki istatistikleri görüntüler.",
  "docs.173": "Seçilen dönem için dashboard metriklerini döndürür.",
  "docs.174":
    "Dashboard API uç noktası, kimliği doğrulanmış çalışma alanının operasyonel metriklerini tek bir yanıtta döndürür. Tüm metrikler API anahtarıyla ilişkili çalışma alanıyla sınırlıdır.",
  "docs.175": "Query parametreleri",
  "docs.176": "İstatistik dönemi. İzin verilen değerler:",
  "docs.177": ". Varsayılan",
  "docs.178": "Yanıt alanları",
  "docs.179": "İstatistiklerin hesaplandığı seçili dönem.",
  "docs.180": "Yanıtın oluşturulduğu ISO 8601 zaman damgası.",
  "docs.181": "Çalışma alanına ait toplam webhook hedefi sayısı.",
  "docs.182": "Etkin webhook hedefi sayısı.",
  "docs.183": "Devre dışı webhook hedefi sayısı.",
  "docs.184": "Seçilen dönemde oluşturulan olay sayısı.",
  "docs.185":
    "Seçilen dönemde oluşturulmuş ve mevcut durumu succeeded olan teslimat sayısı.",
  "docs.186":
    "Seçilen dönemde oluşturulmuş ve mevcut durumu dead_letter olan teslimat sayısı.",
  "docs.187":
    "Başarılı teslimatların, başarılı ve dead_letter durumundaki teslimatların toplamına oranı. Payda sıfırsa 0 döndürülür. Sonuç, iki ondalık basamakla yüzde olarak ifade edilir.",
  "docs.188": "Çalışma alanının mevcut pending teslimat sayısı.",
  "docs.189": "Çalışma alanının mevcut processing teslimat sayısı.",
  "docs.190":
    " alanı, çalışma alanındaki webhook hedeflerinin mevcut durumlarını gösterir.",
  "docs.191":
    " alanları seçilen zaman aralığına göre hesaplanır. Buna karşılık",
  "docs.192":
    "dönem filtresinden bağımsız olarak mevcut kuyruğun tamamını gösterir.",
  "docs.193": "Desteklenen dönemler",
  "docs.194": "Son 24 saat.",
  "docs.195": "Son 7 gün.",
  "docs.196": "Son 30 gün.",
  "docs.197": "Geçersiz dönem yanıtı · 400 Bad Request",
  "docs.198": "değeri desteklenen seçeneklerden biri değilse API",
  "docs.199":
    "döner. Bu API uç noktası kimlik doğrulaması gerektirir; API anahtarı olmadan erişim reddedilir.",
  "docs.200": "Sayfalama",
  "docs.201":
    "Büyük veri kümelerini sayfalama belirteci tabanlı sayfalama ile dolaş.",
  "docs.202":
    "Olay ve teslimat listeleme API uç noktaları sayfalama belirteci tabanlı sayfalama kullanır. İlk istekte",
  "docs.203": "gönderilmez. Yanıttaki",
  "docs.204": "değeri sonraki istekte kullanılır.",
  "docs.205": "Desteklenen parametreler",
  "docs.206": "1–100 arasında tam sayı. Varsayılan 25.",
  "docs.207": "Önceki yanıtta döndürülen opak sayfalama belirteci.",
  "docs.208": "Örnek yanıt",
  "docs.209": "Sonraki sayfa",
  "docs.210":
    "Sayfalama belirtecini opak kabul et. İçeriğini ayrıştırmaya veya kendin üretmeye çalışma.",
  "docs.211":
    "false olduğunda başka sayfa bulunmaz. Geçersiz bir belirteç gönderilirse API",
  "docs.212": "Hata kodları",
  "docs.213":
    "API yanıtlarında karşılaşabileceğin HTTP durumları ve hata kodları.",
  "docs.214":
    "İstek doğrulaması veya kaynak işlemleri başarısız olduğunda API uygun HTTP durum koduyla hata yanıtı döndürür. Hata yanıtları şu alanları içerir:",
  "docs.215": ". Doğrulama hatalarında ayrıca",
  "docs.216": "alanı bulunabilir.",
  "docs.217": "İstek gövdesi veya sorgu parametreleri geçersiz.",
  "docs.218": "Idempotency-Key başlığı eksik veya geçersiz.",
  "docs.219": "Sayfalama belirteci geçersiz.",
  "docs.220": "Webhook hedefi kimliği geçerli bir UUID değil.",
  "docs.221":
    "Webhook hedefinin URL biçimi veya hedef adresi doğrulamadan geçemedi.",
  "docs.222": "Webhook hedefi bulunamadı.",
  "docs.223": "Teslimat bulunamadı.",
  "docs.224": "Çalışma alanı bulunamadı.",
  "docs.225": "Aynı idempotency anahtarı farklı bir içerikle kullanıldı.",
  "docs.226": "Teslimat yeniden oynatma için uygun durumda değil.",
  "docs.227": "Yeniden oynatılacak teslimatın webhook hedefi devre dışı.",
  "docs.228":
    "DNS çözümlemesi geçici olarak başarısız oldu veya 5 saniye içinde tamamlanamadı. İstek yeniden denenebilir.",
  "docs.229": "Beklenmeyen bir sunucu hatası oluştu.",
  "docs.230": "Idempotency conflict yanıtı",
  "docs.231": "Doğrulama hatası örneği",
  "docs.232": "HTTP status özeti",
  "docs.233": "Başarılı",
  "docs.234": "İstek başarıyla işlendi veya kabul edildi.",
  "docs.235": "İstemci hatası",
  "docs.236":
    "İstek, doğrulama hatası veya kaynak durumu nedeniyle reddedildi.",
  "docs.237": "Sunucu hatası",
  "docs.238": "API veya bağımlı bir hizmette hata oluştu.",
  "docs.239":
    "Entegrasyon sırasında HTTP durum kodunu ve hata kodunu birlikte değerlendir. Özellikle",
  "docs.240":
    "yanıtlarında isteği değiştirmeden yeniden göndermek yerine ilgili kaynağın durumunu kontrol et.",
  "docs.241": "GELİŞTİRİCİ DOKÜMANTASYONU",
  "docs.242": "Her UTC zaman diliminde oluşturulan olay sayısı.",
  "docs.243":
    "Her UTC zaman diliminde tamamlanan başarılı HTTP teslimat denemesi sayısı.",
  "docs.244":
    "Her UTC zaman diliminde tamamlanan başarısız HTTP teslimat denemesi sayısı.",
  "docs.245":
    "Başlatılan yeniden denemelerin UTC zaman dilimlerine göre sayısı. İlk denemeler sayılmaz.",
  "docs.246":
    "Tamamlanmış HTTP denemelerinin milisaniye cinsinden 50. yüzdelik süresi. Örnek yoksa null döner.",
  "docs.247":
    "Tamamlanmış HTTP denemelerinin milisaniye cinsinden 95. yüzdelik süresi. Örnek yoksa null döner.",
  "docs.248":
    "Gecikme yüzdeliklerinin hesaplanmasında kullanılan tamamlanmış HTTP denemesi sayısı.",
  "docs.249":
    "Analitik zaman serilerindeki zaman damgaları UTC zaman dilimlerinin başlangıçlarını gösterir. Gecikme yüzdelikleri, seçilen kayan zaman aralığındaki tamamlanmış denemeler üzerinden hesaplanır ve lease süresi dolan kayıtları içermez.",
  "docs.250": "OpenAPI 3.1 sözleşmesini görüntüle (JSON)",
  "docs.251": "ve",
  "docs.252": "veya",
  "docs.253": "İstek sınırlandırma",
  "docs.254":
    "API, çalışma alanı başına dakikada 120 kimliği doğrulanmış isteğe izin verir. Aynı çalışma alanına ait tüm API anahtarları bu kotayı paylaşır. Kimlik doğrulaması yapılmamış veya geçersiz API anahtarıyla gönderilen istekler kotayı tüketmez. Çalışma alanı oluşturma API uç noktası bu sınırın dışındadır.",
  "docs.255":
    "Limiti aşan istekler 429 RATE_LIMIT_EXCEEDED yanıtı alır. Yanıttaki Retry-After başlığı, mevcut istek penceresinin sıfırlanmasına kalan saniye sayısını belirtir.",
} as const;
