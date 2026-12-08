# ADR-012: Deploy API, worker, Redis trên một VPS bằng Docker Compose + Caddy

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-07) · Liên quan: [architecture.md](../architecture.md) mục 9, 11 · [design.md](../design.md) mục 3 · requirements NFR-16, NFR-17 · plan.md S1-10 · `ai-job-infra/docs/deploy.md`

## Bối cảnh

Cần link demo chạy thật, chi phí ≤ 150.000 đ/tháng gồm VPS và tên miền (NFR-17). Hệ thống có API, worker chạy liên tục và Redis cho BullMQ (cần `noeviction` để không mất job). Làm một mình, không muốn tự vận hành và sao lưu database.

## Quyết định

| Thành phần | Chạy ở |
|---|---|
| Frontend | Vercel, `app.<domain>` |
| API, worker, Redis | Một VPS (khuyến nghị 2 GB RAM), Docker Compose; Caddy làm reverse proxy và tự cấp HTTPS cho `api.<domain>` |
| PostgreSQL + pgvector | Managed: Neon hoặc Supabase (có backup) |
| File CV | Cloudflare R2 |
| Email | Resend |

- API và worker cùng image từ GHCR, khác lệnh khởi động (ADR-002). Redis `noeviction` + AOF, không publish cổng ra ngoài.
- CD: merge `main` ở backend → build image → GHCR → SSH vào VPS chạy `prisma migrate deploy` (container chạy một lần) rồi `docker compose pull && docker compose up -d`.
- Secret nằm trong `.env` trên VPS (quyền 600) và GitHub Secrets. Chỉ mở cổng 22, 80, 443; SSH bằng khoá.
- `docker-compose.prod.yml`, `Caddyfile` và hướng dẫn dựng VPS nằm ở `ai-job-infra`.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Tự chạy Postgres trên VPS | Phải tự sao lưu và vận hành DB; dùng managed để giảm rủi ro mất dữ liệu |
| Redis managed | Có thể xoá key khi đầy bộ nhớ nếu không đặt được `noeviction`, làm mất job (architecture mục 11) |

## Hệ quả

- Một VPS là điểm hỏng duy nhất của API: `restart: unless-stopped`, theo dõi `/health/ready` bằng dịch vụ uptime miễn phí, có hướng dẫn dựng lại.
- Thiếu RAM: giới hạn `mem_limit` từng container, hoặc `RUN_WORKER_IN_API=true` và bỏ container `worker`.
- Tự dựng VPS lần đầu có thể tốn thời gian; nếu S1-10 quá 4 giờ thì dời CD tự động sang S2 (plan.md rủi ro).
