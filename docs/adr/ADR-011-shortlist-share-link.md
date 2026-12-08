# ADR-011: Chia sẻ danh sách rút gọn bằng link chỉ đọc có token

Ngày: 2026-12-08 · Trạng thái: **Đề xuất** (BA-07) · Liên quan: [architecture.md](../architecture.md) mục 5.5 · [erd.md](../erd.md) `shortlist_shares` · [api-spec.md](../api-spec.md) mục 3.8, OQ-18 · requirements APP-07 · business-analysis CR-05

## Bối cảnh

Nhà tuyển dụng cần gửi danh sách ứng viên `SHORTLISTED` cho trưởng nhóm kỹ thuật, người không có tài khoản trên hệ thống (CR-05, APP-07). Dữ liệu ứng viên nhạy cảm (NFR-11).

## Quyết định

- Recruiter tạo **link chỉ đọc** cho một tin. Token ngẫu nhiên 32 byte; DB chỉ lưu SHA-256 trong `shortlist_shares`. Token chỉ trả một lần lúc tạo.
- Link hết hạn sau 7 ngày, recruiter thu hồi được bất cứ lúc nào. Không có, hết hạn hoặc đã thu hồi → `404`.
- Endpoint công khai `GET /api/v1/shared/shortlists/:token` đọc các đơn **đang** `SHORTLISTED` mỗi lần mở (không chụp lại lúc tạo). Trả họ tên, điểm, điểm thành phần, tóm tắt, điểm mạnh, còn thiếu, link CV presigned 15 phút; **không** trả email, số điện thoại. Đặt `X-Robots-Tag: noindex`.
- Một tin có nhiều link cùng lúc; link vẫn mở được khi tin bị admin ẩn (đã chốt, api-spec OQ-18).
- Tạo, thu hồi link ghi `audit_logs`; mỗi lần mở tăng `view_count`.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Tạo tài khoản cho trưởng nhóm | Cần thêm vai trò hoặc nhiều recruiter một company, đang ngoài phạm vi MVP |
| Xuất file (PDF) | File gửi đi không thu hồi được, không hết hạn |

## Hệ quả

- Ai có link đều xem được trong 7 ngày; giảm rủi ro bằng token khó đoán, hạn ngắn, thu hồi được và không lộ liên hệ.
- Endpoint công khai chịu giới hạn chung 100 request/phút/IP.
