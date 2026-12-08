# ADR-007: Polling thay vì WebSocket để lấy trạng thái AI

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (design.md) · Liên quan: [design.md](../design.md) mục 10 · [api-spec.md](../api-spec.md) mục 1.9, OQ-30 · requirements AI-01 AC3

## Bối cảnh

Tác vụ AI chạy nền (ADR-003) nên giao diện cần biết khi nào CV parse xong, đơn được chấm điểm, gợi ý sửa CV có kết quả. Chat realtime nằm ngoài phạm vi MVP.

## Quyết định

Frontend gọi lại `GET` bản ghi mỗi 2–3 giây tới khi `aiStatus` là `DONE` hoặc `FAILED`. Dừng polling khi tab ẩn và khi mọi bản ghi trên màn hình đã ở trạng thái cuối. API không có endpoint trạng thái riêng.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| WebSocket | Giữ MVP đơn giản (design.md mục 10): không cần gateway, xác thực kết nối, đường đẩy sự kiện từ worker tới API |

## Hệ quả

- API giữ stateless, không cần sticky session khi thêm bản sao.
- Một màn hình đang chờ tốn khoảng 20–30 request/phút, nằm trong giới hạn chung 100/phút/IP; theo dõi `429` khi nhiều người dùng chung IP (api-spec OQ-30).
- Độ trễ hiển thị tối đa 2–3 giây sau khi xong, chấp nhận được.
