# ADR-008: RustFS thay MinIO cho storage local

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-07) · Liên quan: [design.md](../design.md) mục 10 · [architecture.md](../architecture.md) mục 2, 9

## Bối cảnh

File CV PDF lưu trên object storage tương thích S3: Cloudflare R2 khi deploy, một dịch vụ chạy bằng Docker khi phát triển local. Ban đầu chọn MinIO, nhưng MinIO đã ngừng phát hành Docker image.

## Quyết định

Dùng **RustFS** (tương thích S3) trong `docker compose` local của `ai-job-infra`. Module `storage` chỉ nói chuyện qua S3 API, nên RustFS và R2 dùng chung code, chỉ khác endpoint và khoá trong biến môi trường.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| MinIO | Ngừng phát hành Docker image (2026-12-07) |

## Hệ quả

- Không đổi code khi chuyển giữa local và production.
- Nếu RustFS gặp vấn đề tương thích, chỉ cần thay dịch vụ trong compose local, không đụng backend.
