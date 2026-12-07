# Design: Nền tảng tuyển dụng thông minh có AI (AI Job Matching)

Ngày: 2026-12-04 · Cập nhật: 2026-12-06 (tách nhiều repo, đổi Jest sang Vitest), 2026-12-07 (thêm giai đoạn phân tích nghiệp vụ; đồng bộ với requirements, architecture, erd sau review; chốt hạ tầng, nơi lưu tài liệu, công cụ) · Trạng thái: chờ duyệt

## 1. Mục đích và lý do
Project portfolio để ứng tuyển **Backend Developer (Fresher)**. Project phải chứng minh được kỹ năng backend với NestJS (thiết kế DB, auth, xử lý bất đồng bộ, test, CI/CD, deploy) và cách tích hợp AI một cách có trách nhiệm (chạy qua queue, retry, cache, validate output). Toàn bộ quá trình đi theo quy trình SDLC để có câu chuyện kể khi phỏng vấn.

**Tiêu chí thành công**
- Có link demo chạy thật, README kèm sơ đồ kiến trúc, Swagger, CI luôn xanh.
- Người xem hiểu project trong 2 phút và chạy được ở máy local: `docker compose up` trong `ai-job-infra`, sau đó chạy backend và frontend.
- Ứng viên giải thích được mọi quyết định kỹ thuật, nhất là câu hỏi "AI chậm hoặc lỗi thì xử lý ra sao?".

## 2. Mục tiêu, ngoài phạm vi, điều cần tránh
**Mục tiêu (MVP)**
- Auth bằng JWT access token + refresh token. Phân quyền theo 3 vai trò: CANDIDATE, RECRUITER, ADMIN.
- Recruiter thực hiện CRUD tin tuyển dụng. Candidate tìm việc (filter, phân trang), upload CV dạng PDF và nộp đơn.
- Recruiter xem danh sách ứng viên của từng tin, sắp xếp theo điểm AI.
- AI: (1) parse CV thành JSON có cấu trúc; (2) chấm điểm CV so với JD (0–100 kèm giải thích); (3) semantic search việc làm bằng embeddings + pgvector; (4) gợi ý sửa CV theo một JD cụ thể.
- Gửi email thông báo: recruiter khi có đơn mới, ứng viên khi nộp đơn thành công; nếu còn thời gian thì email khi đổi trạng thái đơn và email tổng hợp điểm AI mỗi ngày (epic NOTI trong requirements).

**Ngoài phạm vi:** xem danh sách đầy đủ ở requirements.md mục 1.2 (chat realtime, thanh toán, app mobile, microservices, đa ngôn ngữ, đăng nhập mạng xã hội, xác thực email, quên mật khẩu, phỏng vấn trực tuyến, nhiều recruiter một company, OCR).

**Điều cần tránh (coi là thất bại dù code vẫn chạy)**
- Gọi AI đồng bộ ngay trong request HTTP, khiến API bị treo nhiều giây.
- Viết logic nghiệp vụ trong Next.js (API routes, Server Actions gọi thẳng DB). Frontend gọi thẳng API, không có API routes.
- Không có test, hoặc README không chạy theo được.
- Lộ API key hoặc commit file `.env`.

## 3. Ràng buộc
- Stack: NestJS + TypeScript, Next.js (chỉ làm frontend), PostgreSQL + Prisma + pgvector, Redis + BullMQ, Vitest + Supertest, Docker Compose, GitHub Actions. Package manager: pnpm.
- Thời gian (giả định, có thể chỉnh): khoảng 18 giờ mỗi tuần, tổng 11 tuần (1 tuần phân tích nghiệp vụ, Sprint 0 và Sprint 1–9), không nghỉ Tết (plan.md mục 1.1).
- Làm một mình. Chi phí AI thấp: ưu tiên provider có free tier (Gemini), và thiết kế để đổi provider được.
- Deploy chi phí thấp (≤ 150.000 đ/tháng, NFR-17): web lên Vercel; api, worker, Redis trên một VPS nhỏ bằng Docker Compose + Caddy; Postgres managed (Neon hoặc Supabase); file trên Cloudflare R2; email qua Resend. Có tên miền riêng: `app.<domain>` cho web, `api.<domain>` cho API (architecture.md mục 9).

## 4. Các phương án đã cân nhắc
| Phương án | Đánh đổi | Kết quả |
|---|---|---|
| Waterfall tuần tự | Sát giáo trình, nhưng đến tuần 6–7 mới có sản phẩm chạy được và phát hiện rủi ro AI muộn | Loại |
| **Iterative / Scrum rút gọn** (1 tuần phân tích nghiệp vụ, Sprint 0 làm nền, sau đó các sprint 1 tuần, mỗi sprint là một vòng SDLC nhỏ) | Luôn có bản chạy được, phát hiện rủi ro sớm, giống quy trình thực tế; đổi lại cần ghi chép đều đặn | **Đã chọn** |
| Mức tài liệu SDLC đầy đủ (SRS, UML đầy đủ) | Trông chuyên nghiệp nhưng tốn thêm 2–3 tuần | Loại, chọn mức nhẹ |
| Next.js đảm nhận cả backend | Ít code hơn, nhưng làm mờ vai trò của NestJS | Loại; Next.js chỉ làm UI |
| Monorepo pnpm workspaces | Chia sẻ type trực tiếp, một CI, nhưng ranh giới giữa các thành phần kém rõ | Loại |
| **Mỗi thành phần một repo** (backend, frontend, infra) | Ranh giới rõ, CI/CD và deploy độc lập, giống cách nhiều công ty tổ chức; đổi lại phải đồng bộ API contract qua OpenAPI | **Đã chọn** |

## 5. Quyết định đã chốt
- Quy trình Scrum rút gọn, sprint 1 tuần. Tài liệu SDLC ở mức nhẹ.
- Next.js cho frontend, NestJS chứa toàn bộ logic.
- Mỗi thành phần một repo riêng; backend là nguồn sự thật của API contract (OpenAPI).
- CI chạy từ Sprint 0 ở từng repo; deploy bản đầu tiên ở Sprint 1.

## 6. Kiến trúc
```
[Next.js web] --REST/JSON--> [NestJS API] --Prisma--> [PostgreSQL + pgvector]
                                  |--embed câu truy vấn (đồng bộ, 3s)--> [LLM API]
                                  |  \--> [S3/RustFS: file CV]
                                  |--enqueue--> [Redis/BullMQ] --> [NestJS Worker] --> [LLM API]
                                                                         \--> email (Resend)
```
- `api` và `worker` dùng chung codebase NestJS, chỉ khác entrypoint (`main.ts` và `worker.ts`), nhờ vậy scale độc lập được.
- Module nghiệp vụ: `auth`, `users`, `companies`, `jobs`, `cvs`, `applications`, `shortlists`, `ai` (có interface `AiProvider`, dễ đổi Gemini/OpenAI/Claude), `search`, `notifications`, `storage`, `queue`, `admin`; hạ tầng: `config`, `prisma`, `logger`, `health`. Chi tiết ở architecture.md mục 3.
- Luồng AI: nộp đơn hoặc upload CV → tạo bản ghi trạng thái `PENDING` → đẩy job vào queue → worker gọi LLM → validate kết quả bằng Zod → lưu và chuyển sang `DONE` hoặc `FAILED`. Retry 3 lần với exponential backoff. Cache theo hash nội dung đầu vào. Email và số điện thoại được che trước khi gửi LLM. Frontend polling để lấy trạng thái. Ngoại lệ duy nhất: embedding câu truy vấn khi semantic search chạy đồng bộ, có timeout 3 giây và dự phòng tìm theo từ khoá. Chi tiết ở [architecture.md](architecture.md).

**Dữ liệu chính:** User(role, status), Company, Job(status, deadline, embedding), Cv(file_key, raw_text, parsed, embedding, ai_status), Application(job, candidate, cv, status, match_score, match_result, ai_status), AiCache, AiCall. Schema đầy đủ ở [erd.md](erd.md).

## 7. Cấu trúc repo
Mỗi thành phần là một git repo riêng, đặt cạnh nhau trong thư mục `ai-job-platform/`. **Mỗi repo có thư mục `docs/` riêng** (chốt 2026-12-07, S0-01):

```
ai-job-platform/
├── ai-job-backend/    # NestJS: api (main.ts) + worker (worker.ts), Prisma, Vitest
│   └── docs/          # tài liệu chung của dự án + tài liệu backend
├── ai-job-frontend/   # Next.js (App Router, src/, Tailwind), chỉ làm UI
│   └── docs/          # ADR frontend
└── ai-job-infra/      # docker-compose local + prod, Caddyfile
    └── docs/          # hướng dẫn dựng VPS và deploy
```

| Repo | Tài liệu trong `docs/` |
|---|---|
| `ai-job-backend` | Tài liệu chung: `requirements.md`, `business-analysis.md`, `design.md`, `plan.md`, `wireframes/`, `sprints/`. Tài liệu backend: `architecture.md`, `erd.md`, `api-spec.md`, `test-plan.md`, `adr/` (ADR chung và backend) |
| `ai-job-frontend` | `adr/` (ADR frontend, ví dụ ADR-014 orval) |
| `ai-job-infra` | `deploy.md` (dựng VPS, Caddy, CD qua SSH, sao lưu) |

Repo backend là nơi người xem bắt đầu; README của frontend và infra link sang `ai-job-backend/docs`.

| Repo | Trách nhiệm | CI |
|---|---|---|
| `ai-job-backend` | API, worker, migration DB, sinh `openapi.json` | lint → test (unit + e2e) → build image → đẩy GHCR → deploy lên VPS qua SSH |
| `ai-job-frontend` | Giao diện, gọi API qua client sinh từ OpenAPI | lint → build → deploy Vercel |
| `ai-job-infra` | Môi trường local, `docker-compose.prod.yml`, `Caddyfile`, hướng dẫn VPS | kiểm tra `docker compose config` (local và prod) |

**Đồng bộ API contract:** backend xuất `openapi.json` (Swagger) và lưu kèm trong repo. Frontend sinh type, client và hook TanStack Query từ file đó bằng **orval** (lệnh `pnpm gen:api`, ADR-014), đặt trong `src/lib/api/`. Thay thế cho `packages/api-client` của phương án monorepo.

## 8. Quy trình SDLC áp dụng
| Giai đoạn | Sản phẩm đầu ra (mức nhẹ) |
|---|---|
| Phân tích nghiệp vụ | `docs/business-analysis.md`: quy trình as-is/to-be, phân tích cạnh tranh, use case, sơ đồ trạng thái, kết quả phỏng vấn người dùng; `docs/wireframes/`: luồng màn hình và wireframe |
| Yêu cầu | `docs/requirements.md`: personas, user stories kèm tiêu chí chấp nhận, quy tắc nghiệp vụ, yêu cầu phi chức năng |
| Thiết kế | `docs/architecture.md` (sơ đồ), ERD, danh sách API, ADR cho các quyết định lớn |
| Phát triển | GitHub Issues/Projects làm backlog chung cho các repo, nhánh feature, Pull Request, Conventional Commits |
| Kiểm thử | `docs/test-plan.md`; unit test bằng Vitest (service), e2e test (Vitest + Supertest + DB test), mock AI provider |
| Triển khai | CI: lint → test → build; CD tự deploy khi merge vào `main` |
| Bảo trì | Health check, log có cấu trúc (pino), CHANGELOG, sprint review và retro ghi trong `docs/sprints/` |

**Definition of Done cho mỗi story:** code đã merge qua PR, có test, CI xanh, cập nhật Swagger, đã deploy và demo được.

## 9. Lộ trình sprint (dự kiến)
Lịch và task chi tiết ở [plan.md](plan.md).
- **BA (phân tích nghiệp vụ):** quy trình as-is/to-be, cạnh tranh, use case, sơ đồ trạng thái, wireframe; chốt requirements 1.0.
- **Sprint 0:** kiến trúc, ERD, API spec, dựng 3 repo (backend, frontend, infra), Docker Compose, CI cho từng repo; chuyển docs vào repo; phỏng vấn người dùng.
- **S1:** auth + phân quyền + deploy bản đầu tiên.
- **S2:** Company, CRUD Job, tìm kiếm thường; khung Next.js + đăng nhập.
- **S3:** upload CV (storage), nộp đơn, hàng đợi + worker, email.
- **S4:** hạ tầng AI, AI parse CV; giao diện nhà tuyển dụng.
- **S5:** AI chấm điểm matching (điểm thành phần); API sàng lọc ứng viên, loại nhiều đơn.
- **S6:** giao diện nộp đơn và sàng lọc; embeddings.
- **S7:** semantic search; gợi ý sửa CV; rate limit.
- **S8:** admin, link chia sẻ danh sách rút gọn, bảo mật, hoàn thiện UI.
- **S9:** tăng độ phủ test, xử lý lỗi, README, sơ đồ kiến trúc, viết kịch bản demo.

## 10. Các quyết định để người thực hiện tự chọn (mặc định đã đề xuất)
- ORM: **Prisma** (đã chốt 2026-12-07, ADR-004): hỗ trợ pgvector qua raw SQL, migration đơn giản, phổ biến hơn Drizzle.
- Provider AI mặc định: Gemini (có free tier), chạy sau interface `AiProvider`.
- Lưu file: RustFS (tương thích S3) khi chạy local, Cloudflare R2 hoặc S3 khi deploy. Ban đầu chọn MinIO nhưng MinIO đã ngừng phát hành Docker image (2026-12-07).
- Frontend lấy kết quả AI bằng polling (không dùng WebSocket, để giữ MVP đơn giản).
- UI: Tailwind + shadcn/ui, TanStack Query, client sinh bằng orval.
- Email: **Resend** khi deploy (xác thực tên miền gửi), Mailpit khi chạy local.
- Hạ tầng: **VPS + Docker Compose + Caddy**, tên miền riêng (ADR-010, ADR-012).
