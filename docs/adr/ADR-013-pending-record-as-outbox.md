# ADR-013: Bản ghi `PENDING` + job `maintenance` thay cho outbox

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-07) · Liên quan: [architecture.md](../architecture.md) mục 4 · requirements NFR-04, NFR-05 · ADR-003

## Bối cảnh

API ghi DB (CV, đơn, gợi ý) rồi đẩy job vào Redis. Hai bước không nằm trong một transaction: DB commit xong mà đẩy job lỗi thì bản ghi nằm chờ mãi; đẩy job trước khi commit thì worker có thể đọc bản ghi chưa tồn tại. Worker cũng có thể chết giữa chừng.

## Quyết định

- Ghi DB trong transaction, commit xong mới đẩy job. Job chỉ mang id.
- Bản ghi có `ai_status = PENDING` chính là "outbox": job `maintenance` (repeatable, mỗi 5 phút) tìm bản ghi `PENDING` lâu chưa được xử lý và đẩy lại; bản ghi `PROCESSING` quá 10 phút được đưa về `PENDING` rồi đẩy lại, quá số lần thì `FAILED`.
- Job id cố định theo thực thể (`parse-{cvId}`, `score-{applicationId}`) để đẩy lại không tạo việc trùng; processor idempotent, đọc lại trạng thái trước khi làm.
- Job `email` không có bản ghi trạng thái: chấp nhận mất email nếu Redis lỗi đúng lúc đẩy job.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| `@nestjs/outbox` (transactional outbox) | Thêm bảng và tiến trình chuyển tiếp; trạng thái AI đã đóng vai trò outbox, đủ cho quy mô demo |

## Hệ quả

- Không mất tác vụ AI khi Redis hoặc worker lỗi; phục hồi chậm vài phút (chu kỳ 5 phút của `maintenance`, ngưỡng kẹt 10 phút).
- Job định kỳ dùng repeatable job của BullMQ, không cần `@nestjs/schedule` hay `@nestjs/locks`.
- Email thông báo có thể mất trong trường hợp hiếm; chấp nhận vì email chỉ là thông báo.
