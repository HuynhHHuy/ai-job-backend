# ADR-009: File CV đi qua API (multipart)

Ngày: 2026-12-08 · Trạng thái: **Đề xuất** · Liên quan: [architecture.md](../architecture.md) mục 5.1, 7 · [api-spec.md](../api-spec.md) mục 1.7, 3.6 · requirements CV-01, NFR-11

## Bối cảnh

Ứng viên upload CV PDF tối đa 5 MB, tối đa 5 CV. Hệ thống phải kiểm tra file thật là PDF (magic bytes), không chỉ dựa vào đuôi file.

## Quyết định

Frontend gửi file lên `POST /cvs` dạng `multipart/form-data`. API kiểm tra quyền, kích thước, magic bytes `%PDF-` và giới hạn số CV, lưu file vào storage, tạo bản ghi `PENDING` rồi đẩy job parse. Tải file về dùng presigned URL 15 phút do API ký.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Upload thẳng lên storage bằng presigned URL, worker kiểm tra file sau | Giảm tải API, nhưng file sai được lưu trước rồi mới bị loại, luồng phức tạp hơn; để dành khi cần giảm tải |

## Hệ quả

- Lỗi file trả ngay trong request (`413 FILE_TOO_LARGE`, `400 INVALID_FILE_TYPE`).
- API chịu băng thông upload; giới hạn multipart 5 MB ở tầng HTTP.
