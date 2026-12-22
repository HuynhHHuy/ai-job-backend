# Architecture: AI Job Platform

Ngày: 2026-12-10 · Phiên bản: 0.7 (chốt api-spec OQ-03, OQ-05: thứ tự kiểm tra khi đăng nhập và `Origin` thiếu, mục 5.4) · Trạng thái: chờ duyệt · Liên quan: [design.md](design.md), [requirements.md](requirements.md), [erd.md](erd.md)

Tài liệu mô tả hệ thống được ghép từ những thành phần nào, chúng nói chuyện với nhau ra sao, và các luồng quan trọng chạy thế nào. Mã yêu cầu (`AUTH-01`, `NFR-04`...) tham chiếu tới `requirements.md`.

## 1. Bối cảnh hệ thống

```mermaid
flowchart LR
    C([Ứng viên]):::actor --> W
    R([Nhà tuyển dụng]):::actor --> W
    A([Admin]):::actor --> W
    W[AI Job Platform]:::app --> LLM[(LLM API<br/>Gemini)]:::ai
    W --> M[(Dịch vụ email<br/>Resend)]:::ext
    M -.-> C
    M -.-> R

    classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef app fill:#dcfce7,stroke:#16a34a,color:#14532d,font-weight:bold
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef ext fill:#fef3c7,stroke:#d97706,color:#78350f
```

| Hệ thống ngoài | Dùng để | Nếu hỏng thì |
|---|---|---|
| LLM API (Gemini, đổi được) | Parse CV, chấm điểm, embedding, gợi ý | Job AI retry rồi `FAILED`; mọi chức năng không phải AI vẫn chạy |
| Dịch vụ email | Gửi thông báo | Job email retry; không ảnh hưởng nghiệp vụ |

## 2. Các thành phần (container)

```mermaid
flowchart LR
    U([Trình duyệt]):::actor -->|HTTPS · app.domain| WEB[ai-job-frontend<br/>Next.js]:::fe
    U -->|HTTPS · api.domain<br/>REST/JSON + JWT, cookie refresh, upload CV| API[API<br/>NestJS · main.ts]:::be
    API -->|Prisma| PG[(PostgreSQL<br/>+ pgvector)]:::data
    API -->|lưu file, ký URL tải| S3[(Object storage<br/>RustFS / R2)]:::data
    API -->|embed câu truy vấn, timeout 3s| LLM[(LLM API)]:::ai
    API -->|enqueue| RQ[(Redis<br/>BullMQ)]:::data
    API -->|rate limit| RQ
    RQ -->|consume| WK[Worker<br/>NestJS · worker.ts]:::ai
    WK -->|Prisma| PG
    WK -->|đọc PDF| S3
    WK --> LLM
    WK --> MAIL[(Email)]:::ext
    U -.->|tải file qua presigned URL| S3

    classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef fe fill:#e0e7ff,stroke:#4f46e5,color:#312e81
    classDef be fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef data fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef ext fill:#fce7f3,stroke:#db2777,color:#831843
```

| Thành phần | Repo | Vai trò | Scale |
|---|---|---|---|
| Web | `ai-job-frontend` | Giao diện; không có logic nghiệp vụ, không truy cập DB, không có API routes. Gọi thẳng API | Vercel, tên miền `app.<domain>` |
| API | `ai-job-backend` (`src/main.ts`) | Nhận request, xác thực, kiểm tra quyền, đọc/ghi DB, đẩy job vào queue. **Không gọi LLM sinh văn bản**; ngoại lệ duy nhất là embedding câu truy vấn khi tìm theo ngữ nghĩa (mục 5.3) | Container trên VPS, sau Caddy (`api.<domain>`); stateless nên thêm bản sao được |
| Worker | `ai-job-backend` (`src/worker.ts`) | Xử lý job: parse PDF, gọi LLM, embedding, gửi email, job định kỳ | Container riêng trên VPS; giới hạn concurrency theo quota LLM |
| PostgreSQL + pgvector | `ai-job-infra` (local) | Dữ liệu chính, vector cho semantic search | Managed (Neon hoặc Supabase) khi deploy, có backup |
| Redis | `ai-job-infra` (local và VPS) | Hàng đợi BullMQ, bộ đếm rate limit. Không dùng làm cache AI (cache AI nằm ở bảng `ai_cache`) | Container trên VPS, `maxmemory-policy noeviction` và AOF, chỉ mở trong mạng Docker |
| Object storage | `ai-job-infra` (local) | File CV PDF | RustFS local; Cloudflare R2 khi deploy |

API và worker dùng chung codebase, chung module nghiệp vụ, chỉ khác module gốc được nạp: API nạp controller, worker nạp processor. Nhờ vậy logic không bị lặp, mà vẫn deploy và scale riêng được. Biến `RUN_WORKER_IN_API=true` cho phép tiến trình API nạp thêm processor để chạy cả hai trong một container, dùng khi VPS thiếu RAM (mục 9).

## 3. Cấu trúc backend

### 3.1. Module

```mermaid
flowchart TB
    subgraph HTTP[Chỉ API]
        AUTHC[auth controller]:::fe & JOBC[jobs controller]:::fe & CVC[cvs controller]:::fe & APPC[applications controller]:::fe & SHC[shortlists controller]:::fe & SRC[search controller]:::fe & ADMC[admin controller]:::fe
    end
    subgraph DOMAIN[Dùng chung]
        AUTH[auth]:::be --> USERS[users]:::be
        JOBS[jobs]:::be --> COMP[companies]:::be
        CVS[cvs]:::be --> STORAGE[storage]:::data
        APPS[applications]:::be --> JOBS & CVS
        SHARE[shortlists]:::be --> APPS
        SEARCH[search]:::be --> JOBS & AI
        AI[ai<br/>AiProvider]:::ai
        NOTI[notifications]:::be
        QUEUE[queue]:::data
    end
    subgraph WORKER[Chỉ worker]
        P1[cv-parse processor]:::ai & P2[application-score processor]:::ai & P3[embed processor]:::ai & P4[cv-suggest processor]:::ai & P5[email processor]:::ai & P6[maintenance processor]:::ai
    end
    subgraph CORE[Hạ tầng]
        PRISMA[prisma]:::core & CONFIG[config]:::core & LOGGER[logger]:::core & HEALTH[health]:::core
    end
    HTTP --> DOMAIN
    WORKER --> DOMAIN
    DOMAIN --> CORE

    classDef fe fill:#e0e7ff,stroke:#4f46e5,color:#312e81
    classDef be fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef data fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef core fill:#f1f5f9,stroke:#64748b,color:#1e293b
```

| Module | Trách nhiệm |
|---|---|
| `config` | Đọc biến môi trường, validate bằng Zod lúc khởi động; thiếu hoặc sai thì dừng app ngay |
| `prisma` | `PrismaService`, transaction helper |
| `logger` | pino, log JSON, gắn `request_id` / `job_id` |
| `health` | `/health` (liveness), `/health/ready` (DB, Redis, storage) — NFR-12. Dùng `@nestjs/terminus`; hai endpoint nằm ngoài tiền tố `/api/v1` |
| `auth` | Đăng ký, đăng nhập, refresh rotation, đăng xuất, guard JWT, guard vai trò |
| `users` | Hồ sơ cá nhân, đổi mật khẩu, khoá tài khoản |
| `companies`, `jobs` | Company và vòng đời tin (BR-04) |
| `cvs` | Upload, danh sách, tải, xoá/ẩn CV; tạo job parse |
| `applications` | Nộp, rút, đổi trạng thái (BR-05) từng đơn và hàng loạt (APP-06), lịch sử; tạo job chấm điểm, chấm lại tất cả (JOB-03 AC6); lọc kết quả AI theo người xem (recruiter thấy đủ, ứng viên chỉ thấy mức phù hợp và kỹ năng thiếu — APP-02 AC2) |
| `shortlists` | Tạo, liệt kê, thu hồi link chỉ đọc; endpoint công khai đọc danh sách `SHORTLISTED` theo token (APP-07) |
| `search` | Tìm từ khoá, semantic search, "việc hợp với CV" |
| `ai` | Interface `AiProvider` + các cài đặt (`GeminiProvider`, `FakeAiProvider`), prompt có version, schema Zod cho output, che dữ liệu cá nhân trước khi gửi, cache, ghi `ai_calls`, giới hạn mỗi ngày |
| `storage` | Interface `StorageService` trên S3 API (RustFS/R2 dùng chung code) |
| `notifications` | Template email, đẩy job email |
| `queue` | Khai báo queue và tuỳ chọn job dùng chung |
| `admin` | Quản lý người dùng, gỡ tin, thống kê |

### 3.2. Phân lớp trong một module

```
controller  → nhận request, validate DTO, gọi service, map response
service     → nghiệp vụ, kiểm tra quyền sở hữu, transaction
repository  → truy vấn Prisma (và SQL thô cho pgvector)
processor   → (worker) nhận job từ queue, gọi service
```

Quy tắc: controller không gọi Prisma trực tiếp; service không biết HTTP (không ném `HttpException` mà ném lỗi nghiệp vụ, một exception filter chuyển sang mã HTTP).

### 3.3. Interface AI

```ts
interface AiProvider {
  parseCv(text: string): Promise<ParsedCv>;
  matchCvToJob(cv: ParsedCv, job: JobText): Promise<MatchResult>;
  suggestCvEdits(cv: ParsedCv, job: JobText): Promise<CvSuggestion>;
  embed(texts: string[]): Promise<number[][]>;
}
```

- Chọn cài đặt bằng biến `AI_PROVIDER` (`gemini` | `fake`). Test và CI luôn dùng `fake` (NFR-13, NFR-14).
- Mỗi hàm có prompt riêng mang `PROMPT_VERSION`; output được validate bằng schema Zod trước khi trả về. Sai schema → ném lỗi để BullMQ retry.
- Lớp `AiService` bọc provider: che email và số điện thoại trong text đầu vào (NFR-11), tra `ai_cache` trước, kiểm tra giới hạn cứng mỗi ngày `AI_DAILY_LIMIT` (NFR-17), gọi provider, lưu cache, ghi `ai_calls`. Mọi lệnh gọi AI, ở API hay worker, đều đi qua `AiService`.
- Vượt giới hạn ngày: `AiService` ném `AiQuotaExceededError`; processor để bản ghi ở `PENDING` và đẩy lại job với delay tới 00:05 giờ Việt Nam ngày hôm sau; API tìm kiếm chuyển sang tìm từ khoá.
- `matchCvToJob` nhận JD có hai danh sách kỹ năng (bắt buộc, cộng điểm). Prompt yêu cầu trừ điểm nặng hơn khi thiếu kỹ năng bắt buộc và trả điểm thành phần `skills`, `experience`, `education`, `level` cùng điểm tổng (AI-02 AC1, cấu trúc ở erd.md `match_result`). Đổi prompt thì tăng `PROMPT_VERSION` (cache cũ tự hết hiệu lực).
- Embedding: model `gemini-embedding-001` với `outputDimensionality = 768`; vector trả về được chuẩn hoá L2 trước khi lưu (model chỉ chuẩn hoá sẵn ở 3072 chiều). Tên model lưu cùng vector (erd.md mục 5).

## 4. Hàng đợi

| Queue | Job tạo bởi | Việc làm | Tuỳ chọn |
|---|---|---|---|
| `cv-parse` | Upload CV (CV-01), parse lại (AI-01 AC4) | Tải PDF → trích text → trích email/SĐT bằng regex rồi che → `parseCv` → lưu `parsed` → `embed` CV → đẩy chấm lại các đơn `FAILED` do CV lỗi | 3 lần, backoff 5s → 10s → 20s |
| `application-score` | Nộp đơn (APP-01), chấm lại (AI-02 AC3), chấm lại tất cả (JOB-03 AC6) | Chờ CV parse xong → `matchCvToJob` → lưu điểm | 3 lần, backoff mũ. Chấm lại tất cả đẩy từng đơn chưa ở trạng thái cuối thành một job riêng, priority thấp hơn job từ nộp đơn mới |
| `job-embed` | Tin chuyển `OPEN` hoặc sửa nội dung | `embed` nội dung tin → lưu `embedding` | 3 lần |
| `cv-suggest` | Ứng viên xin gợi ý (AI-04) | `suggestCvEdits` → lưu `cv_suggestions` | 3 lần |
| `email` | Các sự kiện NOTI | Render template → gửi | 5 lần |
| `maintenance` | Job lặp (repeatable) | Dọn bản ghi AI kẹt, token hết hạn, cache cũ; đẩy lại `job-embed` cho tin `OPEN` chưa có embedding (tối đa 20 tin mỗi lượt, mỗi tin 1 lần/giờ) | Mỗi 5 phút / mỗi ngày |

Nguyên tắc:
- **Job id cố định** theo thực thể (ví dụ `score-{application_id}`, `parse-{cv_id}`) để không xếp trùng một việc hai lần trong lúc job còn chờ hoặc đang chạy. Không dùng dấu `:` trong id (BullMQ dùng nó làm dấu phân cách key). Các queue AI đặt `removeOnComplete: true` và `removeOnFail: true` để lần chấm lại hoặc parse lại sau đó thêm được job cùng id; lịch sử chạy đã có ở `ai_calls` và log.
- **Idempotent:** processor đọc lại trạng thái trong DB trước khi làm; đã `DONE` thì bỏ qua, trừ khi job mang cờ `force` (chấm lại, parse lại).
- **Chờ phụ thuộc:** `application-score` gặp CV chưa parse xong thì hoãn chính job đó bằng `job.moveToDelayed(now + 30s)` rồi ném `DelayedError` (không `add` lại cùng id). Hoãn tối đa 30 lần (15 phút); quá thì đơn `FAILED` (AI-02 AC2).
- **Dữ liệu trong job chỉ là id**, không nhét nội dung CV hay JD vào Redis.
- **Ghi DB và đẩy queue:** ghi DB trong transaction trước, commit xong mới đẩy job. Nếu đẩy job lỗi, bản ghi vẫn ở `PENDING` và job `maintenance` (mỗi 5 phút) sẽ đẩy lại (NFR-04). Đã chọn cách tự làm này thay cho `@nestjs/outbox` vì đơn giản, đủ cho quy mô demo và trạng thái AI đã đóng vai trò "outbox" (ADR-013). Riêng job `email` không có bản ghi trạng thái nên chấp nhận mất email nếu Redis lỗi đúng lúc đẩy job (email chỉ là thông báo).
- **Job kẹt:** bản ghi ở `PROCESSING` quá 10 phút (worker chết giữa chừng) → `maintenance` chuyển về `PENDING` và đẩy lại; quá số lần thì `FAILED` (NFR-04, NFR-05).
- **Concurrency** của queue AI giới hạn theo quota free tier của LLM; vượt quota (`429` từ LLM) thì retry với backoff dài hơn.

## 5. Các luồng chính

### 5.1. Upload CV và parse (CV-01, AI-01)

```mermaid
sequenceDiagram
    autonumber
    actor U as Ứng viên
    participant W as Web
    participant A as API
    participant S as Storage
    participant DB as PostgreSQL
    participant Q as Redis/BullMQ
    participant K as Worker
    participant L as LLM

    rect rgb(239, 246, 255)
        Note over U,Q: Đồng bộ — nhận file và trả về ngay (< 500 ms)
        U->>W: Chọn file PDF
        W->>A: POST /cvs (multipart)
        A->>A: Kiểm tra quyền, loại file (magic bytes), ≤ 5 MB, ≤ 5 CV
        A->>S: Lưu file cvs/{candidate}/{cv}.pdf
        A->>DB: INSERT cvs (ai_status = PENDING)
        A->>Q: add cv-parse {cvId}
        A-->>W: 201 {id, ai_status: PENDING}
    end
    loop Polling mỗi 2–3 giây
        W->>A: GET /cvs/{id}
        A-->>W: ai_status
    end
    rect rgb(245, 243, 255)
        Note over Q,L: Bất đồng bộ — Worker trích text, gọi LLM và embed
        Q->>K: cv-parse {cvId}
        K->>DB: ai_status = PROCESSING
        K->>S: Tải PDF
        K->>K: Trích text (không có text → FAILED)
        K->>K: Regex lấy email, SĐT → che trong text
        K->>DB: Tra ai_cache theo file_sha256
        alt Cache miss
            K->>L: parseCv(text đã che)
            L-->>K: JSON
            K->>K: Validate Zod (sai → ném lỗi, retry)
            K->>DB: Lưu ai_cache
        end
        K->>L: embed(CV)
        K->>DB: Lưu raw_text, parsed (+ email, SĐT từ regex), embedding, ai_status = DONE
    end
```

File đi qua API (multipart) cho đơn giản và để API kiểm tra nội dung file. Nếu sau này cần giảm tải API, có thể chuyển sang upload thẳng lên storage bằng presigned URL rồi để worker kiểm tra file.

### 5.2. Nộp đơn và chấm điểm (APP-01, AI-02, NOTI-01)

```mermaid
sequenceDiagram
    autonumber
    actor U as Ứng viên
    participant A as API
    participant DB as PostgreSQL
    participant Q as Redis/BullMQ
    participant K as Worker
    participant L as LLM

    rect rgb(239, 246, 255)
        Note over U,Q: Đồng bộ — lưu đơn và đẩy vào hàng đợi
        U->>A: POST /jobs/{jobId}/applications {cvId, coverLetter}
        A->>DB: Kiểm tra tin OPEN còn hạn, CV thuộc ứng viên
        A->>DB: Transaction: INSERT applications (SUBMITTED, ai PENDING) + history
        Note over A,DB: Trùng (job, candidate) → 409
        A->>Q: add application-score {appId}, add email {new-application, application-received}
        A-->>U: 201 (< 500 ms)
    end
    rect rgb(245, 243, 255)
        Note over Q,L: Bất đồng bộ — Worker chấm điểm CV so với JD
        Q->>K: application-score {appId}
        K->>DB: Đọc đơn, CV, tin
        alt CV chưa parse xong (tối đa 30 lần)
            K->>Q: moveToDelayed +30s, DelayedError
        else CV FAILED
            K->>DB: application ai_status = FAILED
        else CV DONE
            K->>DB: Tra ai_cache (hash CV + JD)
            K->>L: matchCvToJob (nếu cache miss)
            K->>K: Validate Zod, điểm 0–100
            K->>DB: Lưu match_score, match_result, DONE
        end
    end
```

### 5.3. Tìm việc theo ngữ nghĩa (AI-03)

Đây là tính năng AI duy nhất chạy **đồng bộ** trong request (ADR-003), vì chỉ cần embedding câu truy vấn (nhanh, rẻ), không cần sinh văn bản.

1. API nhận câu truy vấn và bộ lọc.
2. `AiService.embed(query)`: tra cache trước; timeout 3 giây; có ghi `ai_calls` và tính vào giới hạn ngày.
3. Một câu SQL: lọc bằng điều kiện thường (tin hiển thị, địa điểm, cấp bậc, lương), sắp xếp bằng `embedding <=> $query` (cosine), giới hạn theo trang.
4. **Dự phòng:** embedding lỗi, quá 3 giây hoặc hết giới hạn ngày → trả kết quả tìm theo từ khoá kèm cờ `fallback: true` (AI-03 AC4). Tin chưa có embedding vẫn xuất hiện trong kết quả từ khoá.
5. **Khách chưa đăng nhập** dùng được (AI-03 AC0): endpoint là `@Public()`; trước bước 2 kiểm tra bộ đếm Redis 20 lần/giờ theo IP, vượt thì bỏ bước 2–3 và trả luôn kết quả từ khoá kèm `fallback: true`. Người đã đăng nhập: 20 câu khác nhau mỗi giờ, để một tài khoản không dùng hết giới hạn LLM ngày.

"Việc hợp với CV của tôi" dùng sẵn embedding của CV mặc định, không gọi LLM.

### 5.4. Đăng nhập và làm mới token (AUTH-02, AUTH-03)

```mermaid
sequenceDiagram
    autonumber
    participant W as Web (app.domain)
    participant A as API (api.domain)
    participant DB as PostgreSQL

    rect rgb(239, 246, 255)
        Note over W,DB: Đăng nhập (AUTH-02)
        W->>A: POST /api/v1/auth/login {email, password}
        A->>DB: Tìm user, verify argon2id, chỉ khi mật khẩu đúng mới kiểm tra LOCKED (403)
        A->>DB: INSERT refresh_tokens (hash, family mới)
        A-->>W: access token (15 phút) trong body + Set-Cookie refresh (7 ngày)
    end
    Note over W,A: Các request khác gửi Authorization: Bearer
    Note over W,A: Access token hết hạn hoặc tải lại trang
    W->>A: POST /api/v1/auth/refresh (credentials: include, kiểm tra Origin)
    A->>DB: Tìm theo hash
    alt Token hợp lệ, chưa thu hồi
        rect rgb(240, 253, 244)
            A->>DB: Thu hồi token cũ, tạo token mới cùng family
            A-->>W: access token mới + Set-Cookie refresh mới
        end
    else Token đã bị thay trước đó (dùng lại)
        rect rgb(254, 242, 242)
            A->>DB: Thu hồi mọi refresh token của user (AUTH-03 AC2)
            A-->>W: 401 + xoá cookie
        end
    end
```

- Đăng nhập verify mật khẩu **trước** khi xem trạng thái `LOCKED` (api-spec OQ-03): sai mật khẩu luôn là `401`, dù tài khoản có tồn tại hay bị khoá, nên người không biết mật khẩu không dò được email nào bị khoá (AUTH-02 AC2).
- Access token là JWT (HS256), payload chỉ gồm `sub`, `role`, `iat`, `exp`. Gửi qua header `Authorization: Bearer`; frontend giữ trong bộ nhớ.
- Refresh token là chuỗi ngẫu nhiên 32 byte (không phải JWT), DB chỉ lưu hash. **Không** trả trong body, chỉ nằm trong cookie.
- Web (`app.<domain>`) và API (`api.<domain>`) dùng chung tên miền riêng nên cùng *site*: cookie do API đặt là cookie cùng site, trình duyệt gửi kèm khi frontend gọi `fetch(..., { credentials: 'include' })` (ADR-010).
- Cookie: `__Secure-refresh`, `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`, không đặt `Domain` (chỉ gửi về `api.<domain>`), `Max-Age` 7 ngày.
- CORS: chỉ cho phép đúng origin `https://app.<domain>` (local: `http://localhost:3001`) và bật `credentials`. Chống CSRF: các endpoint dùng cookie (`/auth/refresh`, `/auth/logout`) từ chối request có header `Origin` không nằm trong danh sách cho phép, **kể cả khi thiếu** `Origin` (NFR-10, api-spec OQ-05). Trình duyệt luôn gửi `Origin` với `POST`, nên chỉ curl và Swagger UI (origin `api.<domain>`) bị chặn ở các endpoint này.
- Local: `localhost:3001` và `localhost:3000` là cùng site (khác cổng vẫn cùng site), trình duyệt chấp nhận cookie `Secure` trên `localhost`.
- Frontend không cần API routes hay Server Actions; quy tắc "frontend chỉ làm UI" không có ngoại lệ.

### 5.5. Link chỉ đọc cho danh sách rút gọn (APP-07)

1. Recruiter tạo link cho một tin: API sinh token ngẫu nhiên 32 byte, lưu SHA-256 vào `shortlist_shares` với hạn 7 ngày, ghi `audit_logs`, trả URL dạng `https://<web>/shared/shortlist/<token>`.
2. Người mở link (không đăng nhập) gọi endpoint công khai `GET /api/v1/shared/shortlists/:token`: tra theo hash; không có, hết hạn hoặc đã thu hồi → `404`.
3. API trả các đơn `SHORTLISTED` hiện tại của tin: họ tên, điểm, điểm thành phần, tóm tắt, điểm mạnh, còn thiếu; **không** có email, số điện thoại. Link xem CV là presigned URL 15 phút sinh mới mỗi lần mở trang (NFR-11).
4. Tăng `view_count`, ghi `last_viewed_at`. Endpoint chịu giới hạn chung 100 request/phút/IP và đặt header `X-Robots-Tag: noindex`.

## 6. Thiết kế API

- REST, JSON, tiền tố `/api/v1`. Tài liệu Swagger tại `/api/docs`; file `openapi.json` sinh ra trong CI và commit vào repo backend để frontend sinh client.
- Validate request bằng Zod (cùng thư viện với validate output AI), qua `StandardSchemaValidationPipe` của Nest. Swagger phải sinh được schema từ chính các schema Zod đó (không viết DTO hai lần); đã chốt ở S0-07: dùng hỗ trợ Standard Schema có sẵn của `@nestjs/swagger` 12, vốn đọc JSON Schema do Zod 4 cung cấp, nên schema trong `@Body({ schema })`, `@Param(..., { schema })` tự hiện trong Swagger mà không cần thư viện thêm (test e2e `test/app.e2e-spec.ts` kiểm tra). `nestjs-zod` 5.6 chưa hỗ trợ Nest 12.
- Phân trang: `?page=1&pageSize=20` (tối đa 100) → `{ data: [...], meta: { page, pageSize, total } }`.
- `/health` và `/health/ready` nằm ngoài tiền tố `/api/v1` để nền tảng deploy gọi trực tiếp.
- Định dạng lỗi thống nhất:

```json
{
  "statusCode": 422,
  "code": "JOB_NOT_OPEN",
  "message": "Tin tuyển dụng không còn nhận hồ sơ",
  "details": [{ "field": "deadline", "message": "..." }],
  "requestId": "01J...",
  "meta": { "currentStatus": "CLOSED" }
}
```

- `details` chỉ dùng cho lỗi theo từng trường. `meta` là field tuỳ chọn mang dữ liệu máy đọc được của riêng một mã lỗi, ví dụ `INVALID_STATUS_TRANSITION` trả `meta.currentStatus` (danh mục mã lỗi ở [api-spec.md](api-spec.md) mục 2).

- Mã trạng thái: `400` input sai, `401` chưa xác thực, `403` sai vai trò hoặc tài khoản bị khoá, `404` không có hoặc không có quyền xem, `409` trùng, `413` file quá lớn, `422` vi phạm quy tắc nghiệp vụ, `429` vượt giới hạn.
- Danh sách endpoint chi tiết nằm ở [api-spec.md](api-spec.md).

## 7. Các vấn đề xuyên suốt

| Vấn đề | Cách làm |
|---|---|
| Xác thực | Guard JWT global; endpoint công khai đánh dấu `@Public()` |
| Phân quyền | Guard vai trò `@Roles(...)`; quyền sở hữu kiểm tra trong service (lọc theo `owner_id` / `candidate_id` ngay trong câu query), không có thì trả `404` (AUTH-05 AC2) |
| Rate limit | `@nestjs/throttler` lưu trong Redis cho giới hạn chung 100 request/phút/IP. Các giới hạn theo nghiệp vụ dùng bộ đếm Redis riêng (`INCR` + `EXPIRE`) trong service, vì throttler đếm mọi request chứ không chỉ lần thất bại: đăng nhập sai 5 lần/15 phút theo IP + email (xoá khi đăng nhập đúng); AI-04 10 lần/ngày/người; chấm lại 3 lần/đơn/ngày; chấm lại tất cả 1 lần/tin/ngày; parse lại 3 lần/CV/ngày; tìm theo mô tả của khách 20 lần/giờ/IP. "Ngày" tính theo giờ Việt Nam (NFR-09, BR-08) |
| Bảo mật HTTP | `helmet`, CORS chỉ cho origin frontend kèm `credentials`, giới hạn kích thước body JSON 1 MB và multipart 5 MB; endpoint cookie kiểm tra `Origin` (NFR-10). HTTPS do Caddy cấp chứng chỉ tự động; API tin header `X-Forwarded-*` từ Caddy (`trust proxy`) để lấy đúng IP cho rate limit |
| Cấu hình | Biến môi trường validate bằng Zod lúc khởi động; mỗi repo có `.env.example` |
| Log | pino JSON; mỗi request có `requestId` (nhận từ header `x-request-id` hoặc tự sinh), worker log kèm `jobId`; không log mật khẩu, token, nội dung CV |
| Riêng tư dữ liệu gửi LLM | Mọi text gửi LLM (kể cả text CV thô khi parse) đi qua hàm che email, số điện thoại bằng regex; email và SĐT trong `parsed` lấy từ regex, không từ LLM. Prompt chấm điểm cấm dùng tuổi, giới tính, ảnh, quê quán (AI-01 AC1, AI-02 AC4, NFR-11) |
| Thời gian | Lưu UTC; hiển thị theo `Asia/Ho_Chi_Minh` ở frontend. Các phép so sánh theo ngày (hạn nộp, giới hạn "mỗi ngày") tính ngày hiện tại theo `Asia/Ho_Chi_Minh` ở backend rồi truyền vào query (BR-08) |
| Graceful shutdown | API ngừng nhận request rồi đóng kết nối; worker chờ job đang chạy xong (tối đa 30 giây) rồi đóng |

## 8. Kiểm thử

| Mức | Công cụ | Phạm vi |
|---|---|---|
| Unit | Vitest | Service, quy tắc nghiệp vụ, validate schema output AI, hàm tính toán |
| E2E | Vitest + Supertest + Postgres/Redis thật (service container trong CI) | Mỗi story Must ít nhất 1 test; phân quyền; luồng nộp đơn → chấm điểm với `FakeAiProvider` |
| Hợp đồng AI | Vitest | Bộ CV/JD mẫu → output provider giả qua schema; test riêng (không chạy trong CI) gọi LLM thật để kiểm tra prompt |
| Frontend | Lint, typecheck, build | Thêm test component khi có logic hiển thị phức tạp |

`FakeAiProvider` có chế độ: trả kết quả cố định, chạy chậm, lỗi ngẫu nhiên, trả sai schema, để kiểm tra NFR-02 và NFR-04.

## 9. Triển khai

```mermaid
flowchart LR
    DEV[Push / merge main]:::core --> GH[GitHub Actions]:::core
    GH -->|frontend| VC[Vercel<br/>app.domain]:::fe
    GH -->|backend: image Docker| REG[(GHCR)]:::core
    GH -->|SSH: migrate, compose pull + up| VPS
    subgraph VPS[VPS · Docker Compose · ai-job-infra]
        CADDY[Caddy<br/>HTTPS api.domain]:::be --> API2[api]:::be
        WK2[worker]:::ai
        RD2[(Redis<br/>noeviction + AOF)]:::data
        API2 & WK2 --> RD2
    end
    REG -.pull.-> API2 & WK2
    API2 & WK2 --> PG2[(Postgres managed<br/>Neon / Supabase, pgvector)]:::data
    API2 & WK2 --> R2[(Cloudflare R2)]:::data
    WK2 --> RS[(Resend)]:::ext

    classDef core fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef fe fill:#e0e7ff,stroke:#4f46e5,color:#312e81
    classDef be fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef data fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef ext fill:#fce7f3,stroke:#db2777,color:#831843
```

| Môi trường | Mô tả |
|---|---|
| Local | `docker compose up` trong `ai-job-infra` (Postgres, Redis, RustFS, Mailpit); backend và frontend chạy bằng `pnpm` trên máy; `AI_PROVIDER=gemini` hoặc `fake` |
| CI | Postgres và Redis chạy bằng service container; luôn `AI_PROVIDER=fake` |
| Production (demo) | Frontend trên Vercel ở `app.<domain>`. Một VPS nhỏ (khuyến nghị 2 GB RAM) chạy bằng Docker Compose: Caddy (reverse proxy, HTTPS tự động cho `api.<domain>`), `api`, `worker` (cùng image, khác lệnh khởi động) và Redis. Postgres có pgvector trên Neon hoặc Supabase (có backup, không tự vận hành DB). File trên Cloudflare R2. Email qua Resend (xác thực tên miền gửi bằng bản ghi DNS) |

- File `docker-compose.prod.yml`, `Caddyfile` và hướng dẫn dựng VPS nằm trong repo `ai-job-infra` (`docs/deploy.md`).
- CD: merge `main` ở backend → build image, đẩy lên GHCR → SSH vào VPS chạy `prisma migrate deploy` (container chạy một lần) rồi `docker compose pull && docker compose up -d`. Migration không chạy trong worker.
- Secret đặt trong file `.env` trên VPS (quyền 600) và GitHub Secrets (khoá SSH, token GHCR), không nằm trong repo.
- Chỉ mở cổng 22, 80, 443; SSH bằng khoá, tắt đăng nhập mật khẩu; Redis không publish cổng ra ngoài.
- Thiếu RAM thì đặt `RUN_WORKER_IN_API=true` và bỏ container `worker`.
- Tên miền (`.com` hoặc `.id.vn`) và nhà cung cấp VPS chọn ở S1-10, trong ngân sách NFR-17 (≤ 150.000 đ/tháng gồm VPS và tên miền chia theo tháng).

## 10. Quyết định kiến trúc (ADR)

Mỗi quyết định lớn được ghi thành một file trong `docs/adr/` (mục lục ở [adr/README.md](adr/README.md)). Danh sách hiện tại:

| Mã | Quyết định | Trạng thái |
|---|---|---|
| [ADR-001](adr/ADR-001-multi-repo.md) | Mỗi thành phần một repo (backend, frontend, infra) | Đã chốt (design.md) |
| [ADR-002](adr/ADR-002-api-worker-shared-codebase.md) | API và worker chung codebase, khác entrypoint | Đã chốt |
| [ADR-003](adr/ADR-003-llm-via-queue.md) | Mọi lệnh gọi LLM sinh văn bản chạy qua queue; riêng embedding câu truy vấn chạy đồng bộ có timeout và dự phòng | Đề xuất |
| [ADR-004](adr/ADR-004-prisma.md) | Prisma làm ORM, SQL thô cho truy vấn vector (đã so với Drizzle: giữ Prisma vì phổ biến hơn và migration đơn giản) | Đã chốt (2026-12-07) |
| [ADR-005](adr/ADR-005-zod.md) | Zod cho cả validate request lẫn validate output LLM | Đề xuất |
| [ADR-006](adr/ADR-006-refresh-token.md) | Refresh token dạng chuỗi ngẫu nhiên lưu hash, rotation theo family | Đề xuất |
| [ADR-007](adr/ADR-007-polling.md) | Polling thay vì WebSocket để lấy trạng thái AI | Đã chốt (design.md) |
| [ADR-008](adr/ADR-008-rustfs.md) | RustFS thay MinIO cho storage local | Đã chốt (2026-12-07) |
| [ADR-009](adr/ADR-009-cv-upload-through-api.md) | File CV đi qua API (multipart) thay vì upload thẳng bằng presigned URL | Đề xuất |
| [ADR-010](adr/ADR-010-custom-domain-cookie.md) | Tên miền riêng cho web (`app.`) và API (`api.`); API tự đặt cookie refresh `SameSite=Lax`, frontend không cần lớp BFF | Đã chốt (2026-12-07) |
| [ADR-011](adr/ADR-011-shortlist-share-link.md) | Chia sẻ danh sách rút gọn bằng link chỉ đọc có token (lưu hash, hết hạn, thu hồi được) thay vì tạo tài khoản cho trưởng nhóm hay xuất file | Đề xuất (BA-07) |
| [ADR-012](adr/ADR-012-vps-docker-compose.md) | Deploy API, worker, Redis trên một VPS bằng Docker Compose + Caddy; Postgres managed; frontend trên Vercel | Đã chốt (2026-12-07) |
| [ADR-013](adr/ADR-013-pending-record-as-outbox.md) | Đảm bảo ghi DB rồi đẩy job bằng bản ghi trạng thái `PENDING` + job `maintenance` đẩy lại, không dùng `@nestjs/outbox` | Đã chốt (2026-12-07) |
| [ADR-014](https://github.com/HuynhHHuy/ai-job-frontend/blob/main/docs/adr/ADR-014-orval.md) | Frontend sinh client và hook TanStack Query từ `openapi.json` bằng orval | Đã chốt (2026-12-07) |

File ADR nằm ở `ai-job-backend/docs/adr/` (ADR chung và backend) và `ai-job-frontend/docs/adr/` (ADR-014). Job định kỳ dùng repeatable job của BullMQ (đã có Redis), không cần `@nestjs/schedule`/`@nestjs/locks`; health dùng `@nestjs/terminus`.

## 11. Rủi ro kỹ thuật

| Rủi ro | Ảnh hưởng | Giảm thiểu |
|---|---|---|
| Free tier LLM giới hạn số request/phút | Job AI chậm hoặc lỗi hàng loạt | Concurrency thấp, cache, backoff dài khi gặp `429`, giới hạn cứng mỗi ngày |
| VPS tự vận hành (một máy, tự cập nhật, tự bảo mật) | Demo chết khi VPS lỗi; lộ dịch vụ nếu cấu hình sai | Postgres để managed; `restart: unless-stopped`; chỉ mở 22/80/443; theo dõi bằng `/health/ready` qua dịch vụ uptime miễn phí; hướng dẫn dựng lại VPS trong `ai-job-infra` |
| VPS thiếu RAM khi chạy đủ container | Container bị kill (OOM) | VPS 2 GB; giới hạn `mem_limit` từng container; `RUN_WORKER_IN_API=true` khi cần |
| LLM trả JSON sai hoặc bịa nội dung | Dữ liệu sai trong DB | Validate Zod, dùng chế độ structured output của provider, test hợp đồng với CV mẫu |
| PDF dạng ảnh scan | Không parse được | Báo `FAILED` rõ ràng; OCR để sau MVP |
| Redis managed bị xoá key khi đầy bộ nhớ | Mất job | Bắt buộc `noeviction`; job `maintenance` đẩy lại bản ghi `PENDING` |
| Đổi model embedding | Vector cũ không dùng được | Lưu tên model và số chiều (`embedding_model`); có script embed lại toàn bộ |
