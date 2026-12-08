# ADR-006: Refresh token dạng chuỗi ngẫu nhiên lưu hash, rotation theo family

Ngày: 2026-12-08 · Trạng thái: **Đề xuất** · Liên quan: [architecture.md](../architecture.md) mục 5.4 · [erd.md](../erd.md) `refresh_tokens` · [api-spec.md](../api-spec.md) mục 1.2, 3.1, OQ-01 · requirements AUTH-02, AUTH-03, AUTH-04, NFR-10

## Bối cảnh

Access token JWT sống 15 phút. Cần một refresh token sống 7 ngày, thu hồi được (đăng xuất, đổi mật khẩu, admin khoá tài khoản) và phát hiện được token bị đánh cắp rồi dùng lại (AUTH-03 AC2).

## Quyết định

- Refresh token là chuỗi ngẫu nhiên 32 byte, **không phải JWT**. DB chỉ lưu hash SHA-256.
- Token chỉ nằm trong cookie `__Secure-refresh` (`HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`, không đặt `Domain`, 7 ngày), không trả trong body (ADR-010).
- **Rotation:** mỗi lần `POST /auth/refresh` thu hồi token cũ, cấp token mới cùng `family_id` (mọi token sinh từ một lần đăng nhập).
- **Dùng lại token đã bị thay:** thu hồi **mọi** refresh token của người dùng, trả `401` và xoá cookie (AUTH-03 AC2, đã chốt 2026-12-07 ở api-spec.md OQ-01). `family_id` giữ để truy vết rotation.
- Đăng xuất thu hồi token hiện tại; đổi mật khẩu thu hồi các token **khác** của người dùng, giữ phiên đang dùng (AUTH-06 AC1). Endpoint đặt ở `/auth/password` để cookie được gửi kèm (tạm, api-spec OQ-06); admin khoá tài khoản thu hồi mọi token.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Refresh token là JWT (bổ sung khi viết ADR) | Không thu hồi được nếu không lưu DB; khi đã lưu DB thì chuỗi ngẫu nhiên đơn giản hơn |
| Khi dùng lại token chỉ thu hồi family | Cách ghi ở architecture 5.4 trước bản 0.5; AUTH-03 AC2 yêu cầu thu hồi mọi phiên (api-spec OQ-01) |

## Hệ quả

- Lộ DB không lộ token dùng được.
- Bản ghi hết hạn quá 30 ngày được job `maintenance` xoá.
