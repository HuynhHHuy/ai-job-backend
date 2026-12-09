# ADR-005: Zod cho cả validate request lẫn validate output LLM

Ngày: 2026-12-08 · Trạng thái: **Đề xuất** · Liên quan: [architecture.md](../architecture.md) mục 3.3, 6, 7 · [api-spec.md](../api-spec.md) mục 1 · plan.md S0-07

## Bối cảnh

Hai chỗ cần validate dữ liệu: request HTTP và JSON do LLM trả về (có thể sai schema hoặc bịa nội dung). Biến môi trường cũng cần kiểm tra lúc khởi động. NestJS bản hiện tại hỗ trợ Standard Schema qua `StandardSchemaValidationPipe`, không cần class hay decorator metadata.

## Quyết định

Dùng **Zod** cho:

- Body, query, param của request, qua `StandardSchemaValidationPipe` (`@Body({ schema })`). Schema strict: field lạ → `400 VALIDATION_ERROR`.
- Output của `AiProvider`: sai schema thì ném lỗi để BullMQ retry; `match_result` có `promptVersion`.
- Biến môi trường trong module `config`: thiếu hoặc sai thì dừng app ngay.

Swagger phải sinh schema từ chính các schema Zod (không viết DTO hai lần). Đã kiểm tra ở S0-07: dùng hỗ trợ Standard Schema có sẵn của `@nestjs/swagger` 12 (Zod 4 tự cung cấp JSON Schema), không cần thư viện thêm.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| `class-validator` + `ValidationPipe` | Vẫn dùng được, nhưng không validate được output LLM theo cùng một cách; phải viết hai loại schema |
| `nestjs-zod` để sinh Swagger (S0-07) | Bản 5.6.0 chưa hỗ trợ Nest 12 (peer dependency `@nestjs/common` ^10 \|\| ^11); `@nestjs/swagger` 12 đã đọc được schema Zod |

## Hệ quả

- Một thư viện, một kiểu schema cho mọi ranh giới dữ liệu.
- Rủi ro Swagger không sinh được schema từ Zod đã được loại bỏ ở S0-07: test e2e `test/app.e2e-spec.ts` kiểm tra schema của body và path param trong `/api/docs-json`.
