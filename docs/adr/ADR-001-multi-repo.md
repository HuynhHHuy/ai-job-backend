# ADR-001: Mỗi thành phần một repo

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-06, design.md) · Liên quan: [design.md](../design.md) mục 4, 7 · [architecture.md](../architecture.md) mục 2

## Bối cảnh

Hệ thống có ba phần: backend NestJS (API và worker), frontend Next.js, và hạ tầng (Docker Compose local, compose production, Caddy). Project dùng làm portfolio xin việc Backend Developer, nên ranh giới giữa các phần phải rõ khi người xem đọc code. Frontend chỉ làm UI, không chứa nghiệp vụ.

## Quyết định

Tách ba repo đặt cạnh nhau trong `ai-job-platform/`: `ai-job-backend`, `ai-job-frontend`, `ai-job-infra`. Mỗi repo có CI, CD và thư mục `docs/` riêng. Backend là nguồn sự thật của API contract: xuất `openapi.json`, frontend sinh client từ file đó (ADR-014). Tài liệu chung của dự án nằm ở `ai-job-backend/docs`.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Monorepo pnpm workspaces | Chia sẻ type trực tiếp và một CI, nhưng ranh giới giữa các thành phần kém rõ |
| Next.js đảm nhận cả backend | Ít code hơn, nhưng làm mờ vai trò của NestJS |

## Hệ quả

- CI/CD và deploy độc lập: frontend lên Vercel, backend lên VPS (ADR-012).
- Phải đồng bộ API contract qua OpenAPI thay cho package `api-client` dùng chung; đổi API thì backend commit lại `openapi.json`, frontend chạy `pnpm gen:api`.
- Backlog chung cho ba repo nằm trên một GitHub Project (S0-05).
