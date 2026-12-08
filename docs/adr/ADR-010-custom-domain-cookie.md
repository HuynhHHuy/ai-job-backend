# ADR-010: Tên miền riêng cho web và API; API tự đặt cookie refresh, không có BFF

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-07) · Liên quan: [architecture.md](../architecture.md) mục 5.4, 7, 9 · [api-spec.md](../api-spec.md) mục 1.2 · requirements NFR-10 · ADR-006

## Bối cảnh

Refresh token nằm trong cookie `HttpOnly` (ADR-006). Frontend chạy trên Vercel, API trên VPS (ADR-012). Nếu hai bên khác *site* (ví dụ `*.vercel.app` và một tên miền khác), trình duyệt coi cookie của API là cookie bên thứ ba: cần `SameSite=None` và dễ bị chặn, hoặc phải thêm lớp BFF trong Next.js để chuyển tiếp. design.md yêu cầu frontend chỉ làm UI, không có API routes.

## Quyết định

- Mua tên miền riêng: web ở `app.<domain>`, API ở `api.<domain>`. Hai bên cùng *site*.
- API tự đặt cookie `__Secure-refresh; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`, không đặt `Domain` (chỉ gửi về `api.<domain>`).
- Frontend gọi thẳng API bằng `fetch(..., { credentials: 'include' })`; không có API routes, Server Actions hay BFF.
- CORS chỉ cho đúng origin web và bật `credentials`. Endpoint dùng cookie (`/auth/refresh`, `/auth/logout` theo architecture 5.4; `/auth/password` (tạm, api-spec OQ-06)) từ chối `Origin` lạ (`403 ORIGIN_NOT_ALLOWED`) để chống CSRF.
- Local: `localhost:3001` (web) và `localhost:3000` (API) cùng site; trình duyệt chấp nhận cookie `Secure` trên `localhost`.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Lớp BFF trong Next.js giữ cookie và chuyển tiếp request | Đưa logic vào frontend, trái quy tắc "frontend chỉ làm UI"; thêm một chặng mạng |
| Không mua tên miền, dùng tên miền mặc định của nền tảng (bổ sung khi viết ADR) | Web và API khác site, cookie refresh thành cookie bên thứ ba |

## Hệ quả

- Tốn tiền tên miền, tính vào ngân sách NFR-17 (≤ 150.000 đ/tháng); chọn `.com` hoặc `.id.vn` ở S1-10.
- Quy tắc "frontend chỉ làm UI" không có ngoại lệ.
- Phải cấu hình DNS cho Vercel, VPS và xác thực tên miền gửi email Resend.
