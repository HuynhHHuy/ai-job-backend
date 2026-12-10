# AI Job Platform — Backend

[![CI](https://github.com/HuynhHHuy/ai-job-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/HuynhHHuy/ai-job-backend/actions/workflows/ci.yml)

Nền tảng tuyển dụng dùng AI để rút ngắn khâu sàng lọc hồ sơ cho nhà tuyển dụng và giúp ứng viên tìm đúng việc, hiểu CV của mình còn thiếu gì. Repo này chứa API và worker xử lý AI, toàn bộ logic nghiệp vụ của hệ thống.

| Repo | Vai trò |
|---|---|
| **ai-job-backend** | API REST, worker xử lý AI, logic nghiệp vụ |
| [ai-job-frontend](https://github.com/HuynhHHuy/ai-job-frontend) | Giao diện web (Next.js) |
| [ai-job-infra](https://github.com/HuynhHHuy/ai-job-infra) | Môi trường chạy local (Docker Compose), cấu hình deploy |

## Vấn đề

Ở các công ty vừa và nhỏ, một tin tuyển dụng thường nhận 50–200 CV. Khâu tuyển dụng đầu vào gặp các vấn đề lặp lại ở cả hai phía:

**Nhà tuyển dụng**
- **Sàng lọc thủ công tốn thời gian:** HR đọc từng CV, ước tính 3–7 giờ cho mỗi tin. Phản hồi chậm khiến ứng viên tốt nhận việc ở nơi khác.
- **Đánh giá thiếu nhất quán:** tiêu chí không được ghi ra, kết quả phụ thuộc thứ tự đọc và độ mệt; khó giải thích vì sao chọn hay loại một người.
- **Dữ liệu phân tán:** CV đến từ nhiều kênh, nhiều định dạng; trạng thái ứng viên theo dõi bằng bảng tính.
- **Danh sách rút gọn không kèm lý do:** trưởng nhóm kỹ thuật phải đọc lại toàn bộ CV trước khi duyệt.

**Ứng viên**
- **Tìm theo từ khoá bỏ sót việc phù hợp** khi tin tuyển dụng dùng cách diễn đạt khác.
- **Không biết CV hợp với vị trí đến đâu** và cần bổ sung gì, nên nộp đại trà.
- **Không nhận được phản hồi** và không biết hồ sơ đang ở bước nào.

## Giải pháp

| Vấn đề | Cách hệ thống giải quyết |
|---|---|
| Sàng lọc thủ công, thiếu nhất quán | AI chấm mức phù hợp giữa CV và mô tả công việc (0–100), kèm điểm thành phần (kỹ năng, kinh nghiệm, học vấn, cấp bậc), điểm mạnh, điểm thiếu. Nhà tuyển dụng xem danh sách ứng viên xếp theo điểm, lọc theo trạng thái và khoảng điểm |
| CV nhiều định dạng | AI trích xuất CV PDF về một cấu trúc chung (kỹ năng, kinh nghiệm, học vấn) để so sánh ứng viên với nhau |
| Theo dõi bằng bảng tính | Quy trình trạng thái đơn rõ ràng, có lịch sử, thao tác hàng loạt; email tự động khi có đơn mới hoặc đổi trạng thái |
| Duyệt danh sách rút gọn | Link chỉ đọc, có hạn, chia sẻ danh sách rút gọn kèm lý do cho trưởng nhóm mà không lộ thông tin liên hệ |
| Tìm việc bỏ sót | Tìm việc theo ngữ nghĩa bằng embedding (pgvector) và gợi ý "việc hợp với CV của tôi" |
| Không biết CV thiếu gì | Gợi ý sửa CV theo từng tin; khi bị từ chối, ứng viên thấy mức phù hợp và các kỹ năng còn thiếu |

**Nguyên tắc dùng AI**
- AI chỉ hỗ trợ, **không tự loại ứng viên**; mọi quyết định do người thực hiện.
- Không dùng tuổi, giới tính, ảnh, quê quán khi chấm điểm; email và số điện thoại được che trước khi gửi tới LLM. Có test kiểm tra điều này.
- Mọi tính năng AI có đường dự phòng: LLM lỗi thì đánh dấu và cho thử lại, tìm theo ngữ nghĩa lỗi thì chuyển sang tìm từ khoá.

## Vai trò người dùng

| Vai trò | Chức năng chính |
|---|---|
| Ứng viên | Upload CV, tìm việc (từ khoá và ngữ nghĩa), nộp đơn, theo dõi trạng thái, nhận gợi ý sửa CV |
| Nhà tuyển dụng | Quản lý công ty và tin tuyển dụng, sàng lọc ứng viên theo điểm AI, cập nhật trạng thái, chia sẻ danh sách rút gọn |
| Quản trị | Quản lý người dùng, gỡ tin vi phạm, xem thống kê và chi phí AI |

## Kiến trúc

```
[Next.js web] --REST/JSON--> [API] --Prisma--> [PostgreSQL + pgvector]
                               |  \--> [S3/RustFS: file CV]
                               |--enqueue--> [Redis/BullMQ] --> [Worker] --> [LLM API]
                                                                    \--> email (Resend)
```

- **API và worker dùng chung codebase**, khác entrypoint (`src/main.ts`, `src/worker.ts`), scale độc lập.
- **Xử lý AI bất đồng bộ:** parse CV, chấm điểm và gợi ý sửa CV chạy trong worker qua BullMQ, không chặn request HTTP; client lấy kết quả bằng polling. Ngoại lệ duy nhất là embedding câu truy vấn khi tìm theo ngữ nghĩa: chạy đồng bộ, timeout 3 giây, quá hạn thì chuyển sang tìm từ khoá.
- **Kết quả AI tin cậy được:** output của LLM được validate bằng Zod, retry với exponential backoff, cache theo hash nội dung, ghi log từng lần gọi và giới hạn số lần gọi mỗi ngày để kiểm soát chi phí.
- **Tách nhà cung cấp AI** sau interface `AiProvider` (Gemini cho môi trường thật, bản giả lập cho test), đổi provider không ảnh hưởng nghiệp vụ.
- **Bảo mật:** JWT access token ngắn hạn, refresh token xoay vòng theo family và phát hiện dùng lại; phân quyền theo vai trò; rate limit cho đăng nhập và các API tốn chi phí AI.
- **API contract:** Swagger xuất `openapi.json`; frontend sinh client từ file này bằng orval.
- **Triển khai:** một image Docker chạy API hoặc worker, trên VPS bằng Docker Compose sau Caddy (HTTPS `api.<domain>`); Postgres managed, file trên Cloudflare R2, email qua Resend. CI/CD bằng GitHub Actions: build image, đẩy GHCR, deploy qua SSH.

## Công nghệ

| Thành phần | Công nghệ |
|---|---|
| Framework | NestJS, TypeScript (strict) |
| Cơ sở dữ liệu | PostgreSQL + pgvector, Prisma |
| Hàng đợi | Redis + BullMQ |
| AI | Gemini (sinh văn bản có cấu trúc, embedding 768 chiều) |
| Lưu file | S3 API (RustFS khi chạy local, Cloudflare R2 khi deploy) |
| Email | Resend (Mailpit khi chạy local) |
| Triển khai | Docker, VPS + Docker Compose + Caddy, GHCR, GitHub Actions |
| Kiểm thử, chất lượng | Vitest, Supertest, oxlint, Prettier, GitHub Actions |

## Chạy local

Yêu cầu: Node 22+, pnpm, Docker.

```bash
# 1. Bật Postgres, Redis, RustFS
git clone https://github.com/HuynhHHuy/ai-job-infra.git
cd ai-job-infra && cp .env.example .env && docker compose up -d

# 2. Cài và chạy backend
cd ../ai-job-backend
pnpm install          # postinstall chạy `prisma generate`
cp .env.example .env  # biến môi trường được validate lúc khởi động (src/config/env.schema.ts)
pnpm prisma:deploy    # áp các migration vào Postgres local
pnpm build && pnpm prisma:seed  # tạo tài khoản admin từ SEED_ADMIN_* trong .env
pnpm start:dev        # API: http://localhost:3000/api/v1 · Swagger: http://localhost:3000/api/docs
```

## Docker image

`Dockerfile` build một image dùng cho mọi tiến trình (ADR-002). Docker Compose ở `ai-job-infra` chọn lệnh chạy. Image không chứa `.env`: mọi cấu hình truyền qua biến môi trường.

```bash
docker build -t ai-job-backend .
docker run --rm -e DATABASE_URL ai-job-backend prisma migrate deploy   # áp migration (chạy một lần trước khi bật API)
docker run -p 3000:3000 -e DATABASE_URL -e REDIS_URL -e JWT_SECRET ai-job-backend   # API (lệnh mặc định: node dist/main.js)
docker run --rm -e DATABASE_URL -e SEED_ADMIN_EMAIL -e SEED_ADMIN_PASSWORD ai-job-backend node dist/scripts/seed.js   # tạo admin
```

Worker sẽ chạy bằng `node dist/worker.js` khi có entrypoint ở S3-05. Chạy trên máy với Postgres/Redis của `ai-job-infra` thì dùng `host.docker.internal` thay cho `localhost` trong chuỗi kết nối.

## Scripts

| Lệnh | Mô tả |
|---|---|
| `pnpm start:dev` | Chạy API ở chế độ watch |
| `pnpm build` | Build ra `dist/` |
| `pnpm start:prod` | Chạy bản build |
| `pnpm openapi:export` | Ghi tài liệu OpenAPI ra `openapi.json` (frontend sinh client từ file này); chạy từ `dist/` nên cần `pnpm build` trước. Sửa endpoint thì chạy lại và commit file: CI và `pnpm test:e2e` báo lỗi nếu file lệch với code |
| `pnpm lint` | Lint bằng oxlint |
| `pnpm format` | Format bằng Prettier |
| `pnpm test` | Unit test |
| `pnpm test:e2e` | E2E test trên DB test riêng `TEST_DATABASE_URL` (tên phải kết thúc bằng `_test`) và Redis DB riêng `TEST_REDIS_URL` (xem `.env.example`); tự chạy `prisma migrate deploy` trước, xoá dữ liệu mọi bảng (`TRUNCATE`) và Redis DB đó (`FLUSHDB`) trước mỗi file. Thiếu biến thì bỏ qua test cần DB/Redis, trừ trên CI |
| `pnpm prisma:migrate` | Tạo và áp migration mới khi sửa `prisma/schema.prisma` (`prisma migrate dev`) |
| `pnpm prisma:deploy` | Áp các migration đã có (`prisma migrate deploy`) |
| `pnpm prisma:generate` | Sinh lại Prisma Client vào `src/generated/prisma` (Prisma 7 không tự sinh khi migrate) |
| `pnpm prisma:seed` | Tạo tài khoản admin từ `SEED_ADMIN_*` (không ai tự đăng ký được ADMIN); chạy từ `dist/` nên cần `pnpm build` trước. Chạy lại không đổi gì nếu admin đã có |
| `pnpm test:cov` | Unit test kèm coverage của `*.service.ts`, `*.processor.ts` (CI báo số, chưa chặn merge) |

## Cấu trúc thư mục

```
src/
├── main.ts          # entrypoint API
├── worker.ts        # entrypoint worker
├── app.module.ts    # root module
└── <module>/        # auth, users, companies, jobs, cvs, applications, shortlists,
                     # ai, search, notifications, storage, queue, admin, ...
test/                # e2e test
docs/                # tài liệu chung của dự án + tài liệu backend
```

## Tài liệu

Thư mục [`docs/`](docs/) chứa tài liệu chung của cả dự án (yêu cầu, phân tích nghiệp vụ, thiết kế, kế hoạch, wireframe, sprint) và tài liệu backend (kiến trúc, ERD, API spec, test plan, ADR).

## Trạng thái

Dự án đang được phát triển. Phần phân tích nghiệp vụ, đặc tả yêu cầu, kiến trúc và thiết kế dữ liệu đã hoàn thành; các tính năng ở trên đang được hiện thực dần.
