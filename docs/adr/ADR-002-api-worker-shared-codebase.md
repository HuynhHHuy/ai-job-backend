# ADR-002: API và worker chung codebase, khác entrypoint

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** · Liên quan: [architecture.md](../architecture.md) mục 2, 3.1, 9 · plan.md S3-05

## Bối cảnh

Các tác vụ AI (parse CV, chấm điểm, embedding, gợi ý sửa CV) và gửi email chạy nền qua BullMQ (ADR-003). Phần xử lý nền dùng lại đúng các module nghiệp vụ của API (`cvs`, `applications`, `jobs`, `ai`...). MVP không làm microservices (requirements mục 1.2). VPS demo nhỏ, RAM có hạn (NFR-17).

## Quyết định

API và worker nằm trong cùng repo `ai-job-backend`, dùng chung module nghiệp vụ, chỉ khác module gốc được nạp:

- `src/main.ts`: nạp controller, nhận HTTP.
- `src/worker.ts`: nạp processor, nhận job từ queue.

Hai tiến trình dùng chung một image Docker, khác lệnh khởi động. Biến `RUN_WORKER_IN_API=true` cho tiến trình API nạp thêm processor để chạy cả hai trong một container khi VPS thiếu RAM.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Tách worker thành service riêng (repo hoặc codebase riêng) | Microservices nằm ngoài phạm vi MVP (requirements mục 1.2); worker dùng lại đúng các module nghiệp vụ của API nên tách ra sẽ lặp logic |
| Chỉ một tiến trình: API tự chạy luôn processor | Không deploy, scale và giới hạn concurrency riêng được (architecture mục 2); giữ làm chế độ dự phòng `RUN_WORKER_IN_API=true` khi VPS thiếu RAM (architecture mục 9) |

## Hệ quả

- Logic không bị lặp; API và worker vẫn deploy, scale và giới hạn concurrency riêng.
- Quy tắc phân lớp (architecture 3.2): processor chỉ gọi service, không chứa nghiệp vụ.
- Worker không chạy migration; migration chạy một lần trong CD trước `compose up`.
- Khi `RUN_WORKER_IN_API=true`, job chạy chung tiến trình với API; chỉ dùng khi VPS thiếu RAM (architecture mục 9).
