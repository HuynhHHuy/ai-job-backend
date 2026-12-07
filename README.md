# ai-job-backend
[![CI](https://github.com/HuynhHHuy/ai-job-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/HuynhHHuy/ai-job-backend/actions/workflows/ci.yml)

Backend của **AI Job Platform**: nền tảng tuyển dụng có AI giúp parse CV, chấm điểm CV so với JD, tìm việc theo ngữ nghĩa và gợi ý sửa CV.

Repo này chứa toàn bộ logic nghiệp vụ. Frontend ([ai-job-frontend](https://github.com/HuynhHHuy/ai-job-frontend)) chỉ gọi API; hạ tầng local nằm ở [ai-job-infra](https://github.com/HuynhHHuy/ai-job-infra).

## Công nghệ

- NestJS 12, TypeScript (strict)
- PostgreSQL + pgvector qua Prisma
- Redis + BullMQ cho hàng đợi xử lý AI
- Vitest + Supertest cho test, oxlint cho lint
- pnpm

## Kiến trúc

```
[Next.js web] --REST/JSON--> [API] --Prisma--> [PostgreSQL + pgvector]
                               |  \--> [S3/RustFS: file CV]
                               |--enqueue--> [Redis/BullMQ] --> [Worker] --> [LLM API]
                                                                    \--> email
```

- `api` và `worker` dùng chung codebase, khác entrypoint (`src/main.ts`, `src/worker.ts`), nên scale độc lập được.
- Mọi lệnh gọi AI chạy trong worker, không gọi trong request HTTP. Kết quả được validate bằng Zod, retry 3 lần với exponential backoff và cache theo hash nội dung.
- Module dự kiến: `auth`, `users`, `jobs`, `cvs`, `applications`, `ai`, `search`, `notifications`, `storage`.
- Backend là nguồn của API contract: Swagger xuất `openapi.json` để frontend sinh client.

## Chạy local

Yêu cầu: Node 22+, pnpm, Docker.

```bash
# 1. Bật Postgres, Redis, RustFS (repo ai-job-infra)
git clone https://github.com/HuynhHHuy/ai-job-infra.git
cd ai-job-infra && cp .env.example .env && docker compose up -d

# 2. Cài và chạy backend
cd ../ai-job-backend
pnpm install
pnpm start:dev        # http://localhost:3000
```

## Scripts

| Lệnh | Mô tả |
|---|---|
| `pnpm start:dev` | Chạy API ở chế độ watch |
| `pnpm build` | Build ra `dist/` |
| `pnpm start:prod` | Chạy bản build |
| `pnpm lint` | Lint bằng oxlint |
| `pnpm format` | Format bằng Prettier |
| `pnpm test` | Unit test |
| `pnpm test:e2e` | E2E test |
| `pnpm test:cov` | Test kèm coverage |

## Cấu trúc thư mục

```
src/
├── main.ts          # entrypoint API
├── app.module.ts    # root module
└── ...              # các module nghiệp vụ (thêm dần theo sprint)
test/                # e2e test
```

## Trạng thái

Sprint 0: mới khởi tạo khung NestJS. Lộ trình: S1 auth + phân quyền, S2 job, S3 CV + nộp đơn, S4–S7 các tính năng AI, S8 hoàn thiện.
