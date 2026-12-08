# ADR — Chung và backend

Ngày: 2026-12-08 · Liên quan: [architecture.md](../architecture.md) mục 10

Quyết định kiến trúc chung của dự án và của backend. ADR riêng của frontend nằm ở [`ai-job-frontend/docs/adr/`](https://github.com/HuynhHHuy/ai-job-frontend/tree/main/docs/adr).

Trạng thái lấy theo bảng ở architecture.md mục 10. Đổi quyết định thì viết ADR mới và ghi "Thay thế bởi ADR-xxx" ở ADR cũ, không sửa nội dung cũ.

Phương án ghi "(bổ sung khi viết ADR)" không có trong tài liệu nguồn (design, architecture, requirements, business-analysis, AGENTS.md); được thêm khi viết ADR để giải thích quyết định.

## Mẫu file

```markdown
# ADR-NNN: Tiêu đề quyết định

Ngày: YYYY-MM-DD · Trạng thái: **Đề xuất** | **Đã chốt** (ngày) · Liên quan: tài liệu, mục, mã yêu cầu

## Bối cảnh

Vấn đề cần quyết định, ràng buộc và yêu cầu liên quan.

## Quyết định

Đã chọn gì, cụ thể tới mức làm theo được.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| ... | ... |

## Hệ quả

Điều được, điều mất, việc phải làm thêm.
```

## Thêm ADR mới

1. Lấy mã tiếp theo (tăng dần, dùng chung cho cả hai repo; không dùng lại mã cũ).
2. Đặt tên file `ADR-NNN-short-english-title.md` (kebab-case tiếng Anh), viết theo mẫu trên.
3. ADR chung và backend đặt ở thư mục này; ADR riêng frontend đặt ở `ai-job-frontend/docs/adr/`.
4. Thêm một dòng vào bảng dưới đây và vào bảng ở [architecture.md](../architecture.md) mục 10.

## Danh sách

| Mã | Quyết định | Trạng thái |
|---|---|---|
| [ADR-001](ADR-001-multi-repo.md) | Mỗi thành phần một repo (backend, frontend, infra) | Đã chốt |
| [ADR-002](ADR-002-api-worker-shared-codebase.md) | API và worker chung codebase, khác entrypoint | Đã chốt |
| [ADR-003](ADR-003-llm-via-queue.md) | Gọi LLM sinh văn bản qua queue; embedding câu truy vấn chạy đồng bộ có timeout và dự phòng | Đề xuất |
| [ADR-004](ADR-004-prisma.md) | Prisma làm ORM, SQL thô cho truy vấn vector | Đã chốt (2026-12-07) |
| [ADR-005](ADR-005-zod.md) | Zod cho cả validate request lẫn validate output LLM | Đề xuất |
| [ADR-006](ADR-006-refresh-token.md) | Refresh token dạng chuỗi ngẫu nhiên lưu hash, rotation theo family | Đề xuất |
| [ADR-007](ADR-007-polling.md) | Polling thay vì WebSocket để lấy trạng thái AI | Đã chốt |
| [ADR-008](ADR-008-rustfs.md) | RustFS thay MinIO cho storage local | Đã chốt (2026-12-07) |
| [ADR-009](ADR-009-cv-upload-through-api.md) | File CV đi qua API (multipart) | Đề xuất |
| [ADR-010](ADR-010-custom-domain-cookie.md) | Tên miền riêng cho web và API; API tự đặt cookie refresh, không có BFF | Đã chốt (2026-12-07) |
| [ADR-011](ADR-011-shortlist-share-link.md) | Chia sẻ danh sách rút gọn bằng link chỉ đọc có token | Đề xuất (BA-07) |
| [ADR-012](ADR-012-vps-docker-compose.md) | Deploy API, worker, Redis trên một VPS bằng Docker Compose + Caddy | Đã chốt (2026-12-07) |
| [ADR-013](ADR-013-pending-record-as-outbox.md) | Bản ghi `PENDING` + job `maintenance` thay cho outbox | Đã chốt (2026-12-07) |
| ADR-014 | Frontend sinh client bằng orval | Ở [repo frontend](https://github.com/HuynhHHuy/ai-job-frontend/blob/main/docs/adr/ADR-014-orval.md) |
