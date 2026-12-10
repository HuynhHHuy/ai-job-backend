# AGENTS.md

Hướng dẫn cho AI coding agent làm việc trong repo này (định dạng [agents.md](https://agents.md)). Người đọc là con người thì xem `README.md` trước.

## Tổng quan

`ai-job-backend` là API REST và worker xử lý AI của AI Job Platform: nền tảng tuyển dụng dùng AI chấm mức phù hợp CV và tin tuyển dụng. Một trong ba repo:

| Repo | Vai trò |
|---|---|
| `ai-job-backend` (repo này) | API, worker, toàn bộ logic nghiệp vụ, **tài liệu chung của dự án** trong `docs/` |
| `../ai-job-frontend` | Next.js, sinh client từ `openapi.json` của repo này |
| `../ai-job-infra` | Docker Compose local (Postgres + pgvector, Redis, RustFS, Mailpit), cấu hình deploy |

Công nghệ: NestJS 12 (ESM), TypeScript strict, Prisma 7 (`@prisma/adapter-pg`), PostgreSQL + `citext`/`pg_trgm`/pgvector, Redis (ioredis, sau này BullMQ), Zod 4, argon2id, pino, Vitest + Supertest, oxlint, Prettier, pnpm 11, Node 22.

## Thiết lập

```bash
# Postgres, Redis... chạy từ ai-job-infra: cp .env.example .env && docker compose up -d
pnpm install          # postinstall chạy `prisma generate` → src/generated/prisma
cp .env.example .env  # biến được validate lúc khởi động bằng src/config/env.schema.ts
pnpm prisma:deploy
pnpm build && pnpm prisma:seed   # tạo admin từ SEED_ADMIN_*
pnpm start:dev        # http://localhost:3000/api/v1 · Swagger: /api/docs
```

- Thêm biến môi trường: khai báo trong `src/config/env.schema.ts` **và** `.env.example` (kèm chú thích), thêm vào `vitest.config.e2e.ts` nếu e2e cần, và vào `src/scripts/export-openapi.ts` nếu biến bắt buộc (script chạy trên CI không có `.env`).
- Không đọc, in hay commit `.env`. Giá trị mẫu trong `.env.example` phải lộ rõ là giả.

## Lệnh build và kiểm tra

Chạy trước khi báo xong việc, theo đúng thứ tự của CI (`.github/workflows/ci.yml`):

```bash
pnpm lint             # oxlint --type-aware; no-floating-promises là lỗi
pnpm test             # unit test (*.spec.ts cạnh code)
pnpm test:e2e         # e2e trong test/; cần TEST_DATABASE_URL (tên DB kết thúc _test) và TEST_REDIS_URL
pnpm build
pnpm openapi:export   # sau build; nếu openapi.json đổi thì commit nó
```

- Một file: `pnpm vitest run src/auth/auth.service.spec.ts`, `pnpm test:e2e test/auth.e2e-spec.ts`.
- Thiếu `TEST_DATABASE_URL`/`TEST_REDIS_URL` thì e2e cần DB/Redis bị **bỏ qua**, không phải đạt. Báo rõ điều này, đừng nói "e2e xanh".
- Sửa `prisma/schema.prisma`: `pnpm prisma:migrate --name <tên_snake_case>` tạo migration mới. **Không sửa migration đã có** trong `prisma/migrations/`. Prisma 7 không tự generate: chạy `pnpm prisma:generate` nếu cần.
- Sửa endpoint hoặc schema response: chạy lại `pnpm build && pnpm openapi:export`. `test/openapi.e2e-spec.ts` và CI báo lỗi khi `openapi.json` lệch code.

## Cấu trúc

```
src/
├── main.ts, setup-app.ts   # tạo app; setupApp() dùng chung cho main, e2e và export OpenAPI
├── app.module.ts
├── config/                 # env.schema.ts (Zod), ConfigModule
├── common/errors/          # AppError, HttpErrorFilter (định dạng lỗi api-spec 1.5)
├── common/validation/      # SchemaValidationPipe, thông báo Zod tiếng Việt
├── auth/, users/, health/, prisma/, redis/, ...   # mỗi thư mục một module
├── scripts/                # seed.ts, export-openapi.ts (chạy từ dist/)
└── generated/prisma/       # Prisma Client sinh ra, không sửa, không commit
test/                       # *.e2e-spec.ts, global-setup, truncate-tables, flush-redis
prisma/                     # schema.prisma, migrations/
docs/                       # đặc tả của cả dự án (xem bên dưới)
```

## Tài liệu là nguồn sự thật

Đọc phần liên quan **trước khi code**; code phải khớp tài liệu, lệch thì sửa một trong hai và nói rõ trong PR.

| File | Dùng khi |
|---|---|
| `docs/plan.md` | Mã task `S{n}-{số}`, phạm vi, phụ thuộc. Xong task thì gạch và ghi `**Xong dd/mm**` |
| `docs/requirements.md` | User story và tiêu chí chấp nhận (`AUTH-02 AC4`), quy tắc nghiệp vụ `BR-xx`, `NFR-xx` |
| `docs/api-spec.md` | Path, body, response, mã lỗi, thứ tự kiểm tra; mục cuối là câu hỏi mở `OQ-xx` |
| `docs/erd.md` | Bảng, cột, ràng buộc, `ON DELETE` |
| `docs/architecture.md` | Module, phân lớp, luồng chính, các vấn đề xuyên suốt |
| `docs/test-plan.md` | Cách viết test, cách ly dữ liệu, story → e2e |
| `docs/adr/ADR-NNN-*.md` | Quyết định đã chốt; muốn đi ngược thì đề xuất ADR mới, không tự đổi |

`OQ-xx` chưa có dấu ✔ là **chưa chốt**: làm theo đề xuất trong bảng nếu task cần, ghi rõ trong PR là đang chờ quyết định, không tự đánh dấu ✔.

## Quy ước code

- **ESM:** import tương đối kết thúc bằng `.js`; không có `__dirname` (dùng `import.meta.dirname`).
- **Phân lớp** (architecture 3.2): controller → service → repository. Controller không gọi Prisma; service không biết HTTP, ném `AppError` (gom theo module, ví dụ `auth.errors.ts`), không ném `HttpException`. `HttpErrorFilter` chuyển sang định dạng `{ statusCode, code, message, details, requestId, meta? }`.
- **Validation:** schema Zod, `@Body({ schema })` / `@Param('id', { schema })`; dùng `z.strictObject` cho body; đặt `.meta({ id: 'TênSchema' })` để có tên trong OpenAPI. Response khai báo bằng `@ApiOkResponse({ standardSchema })`. Không dùng class-validator.
- **Response:** dựng từng trường từ row (xem `toUserResponse`), không trả nguyên entity Prisma. Không bao giờ trả `passwordHash` hay hash token.
- **Auth:** mọi route mặc định cần JWT (guard toàn app). Route công khai đánh dấu `@Public()`; giới hạn vai trò bằng `@Roles(...)`; lấy người gọi bằng `@CurrentUser()`. Quyền sở hữu tài nguyên kiểm tra trong service, trả `404` cho tài nguyên của người khác.
- **Ngôn ngữ:** tên định danh, comment và commit message tiếng Anh; `message` lỗi trả cho người dùng tiếng Việt. Comment giải thích *vì sao* và dẫn mã yêu cầu (`AUTH-02 AC4`, `api-spec.md section 3.1`, `OQ-01`).
- **Định dạng:** Prettier (`singleQuote`, `trailingComma: all`), `pnpm format`.
- **Thư viện:** ưu tiên gói first-party của Nest trước khi thêm thư viện ngoài (`@nestjs/jwt`, `@nestjs/throttler`, `@nestjs/bullmq`, `@nestjs/terminus`, `@nestjs/swagger`...). Tài liệu Nest 12 mới hơn kiến thức có sẵn của model: tra https://docs.nestjs.com/llms.txt và các skill trong `.agents/skills/` (cập nhật bằng `npx @nestjs/skills add --agent all`).

## Quy ước test

Chi tiết ở `docs/test-plan.md` mục 4. Tóm tắt:

- Unit test (`*.spec.ts`) cho service: mock repository, không mock Prisma client. Mock bằng `vi.fn()`.
- E2E (`test/*.e2e-spec.ts`) cho endpoint: DB và Redis thật, không mock Prisma. Bọc bằng `describe.runIf(process.env.HAS_DATABASE)` (thêm `HAS_REDIS` nếu cần Redis). Bảng và Redis DB được xoá trước mỗi file; các file chạy tuần tự.
- Tên test ghi mã yêu cầu; kiểm tra mã HTTP và `code`, không so `message`.
- Endpoint cần đăng nhập: có ít nhất một ca `401` (thiếu token) và một ca `403` (sai vai trò).
- Kiểm tra cả điều **không** được xảy ra (không lộ `passwordHash`, không lộ email trong link chia sẻ...).
- Sửa bug: viết test tái hiện trước, rồi sửa.

## Git và pull request

- **Mỗi task một nhánh**, tách từ `origin/main` mới nhất: `feat/S1-03-login`, `fix/...`, `chore/...`, `docs/...`. Không làm nhiều task trên một nhánh, không commit thẳng vào `main`.
- Commit theo Conventional Commits, tiếng Anh, kèm mã task: `feat: add login with access and refresh tokens (S1-04)`.
- Commit bằng cấu hình git sẵn có của người dùng. Không đổi author, không thêm trailer `Co-Authored-By` của AI agent.
- Mô tả PR **tiếng Việt**, theo `.github/pull_request_template.md`: tóm tắt, task và story, thay đổi chính, cách kiểm tra, checklist Definition of Done.
- Tên file mới bằng tiếng Anh (ADR: `ADR-NNN-short-english-title.md`).
- Chỉ stage file của task đang làm. Không xoá file lạ chưa track, không dùng `git reset --hard`, `git clean`, `git checkout -- .` trên working tree của người dùng.
- Không merge PR, không push `--force` lên nhánh đã có PR trừ khi được yêu cầu.

## Bảo mật

- Không commit secret; CI chạy gitleaks. Secret thật chỉ ở biến môi trường của server.
- Mật khẩu hash argon2id (`src/auth/password.ts`); refresh token chỉ lưu SHA-256.
- Endpoint đọc cookie refresh phải qua `OriginGuard` (NFR-10).
- Email và số điện thoại phải được che trước khi gửi tới LLM; không dùng tuổi, giới tính, ảnh, quê quán khi chấm điểm.
- Log bằng logger của Nest/pino, không `console.log` trong code app (script trong `src/scripts/` được phép). Không log mật khẩu, token, nội dung CV.
