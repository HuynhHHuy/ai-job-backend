# ADR-003: Gọi LLM sinh văn bản qua queue; embedding câu truy vấn chạy đồng bộ

Ngày: 2026-12-08 · Trạng thái: **Đề xuất** · Liên quan: [architecture.md](../architecture.md) mục 3.3, 4, 5.3 · requirements quy tắc chung epic AI, NFR-02, NFR-04, AI-03

## Bối cảnh

LLM mất vài giây tới vài chục giây, có thể lỗi, trả sai schema hoặc vượt quota free tier. design.md mục 2 coi "gọi AI đồng bộ ngay trong request HTTP, khiến API bị treo nhiều giây" là thất bại. Riêng tìm việc theo ngữ nghĩa (AI-03) cần embedding câu truy vấn để trả kết quả ngay; embedding nhanh và rẻ, không sinh văn bản.

## Quyết định

- Mọi lệnh gọi LLM **sinh văn bản** (parse CV, chấm điểm, gợi ý sửa CV) và embedding CV, tin đều chạy trong worker qua queue BullMQ. API chỉ ghi bản ghi `ai_status = PENDING`, đẩy job id, rồi trả ngay. Client lấy kết quả bằng polling (ADR-007).
- Ngoại lệ duy nhất: embedding câu truy vấn khi tìm theo ngữ nghĩa chạy **đồng bộ** trong request, timeout 3 giây. Lỗi, quá giờ, hết giới hạn ngày hoặc khách vượt 20 lần/giờ/IP → trả kết quả tìm theo từ khoá kèm `fallback: true`.
- Mọi lệnh gọi, ở API hay worker, đi qua `AiService`: che email và số điện thoại, tra `ai_cache`, kiểm tra `AI_DAILY_LIMIT`, ghi `ai_calls`.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Gọi LLM trong request rồi trả kết quả | API treo nhiều giây, lỗi LLM thành lỗi HTTP; đúng điều design.md mục 2 yêu cầu tránh |
| Đưa cả embedding câu truy vấn vào queue (bổ sung khi viết ADR) | Tìm kiếm phải trả kết quả ngay; thêm polling cho tìm kiếm làm phức tạp giao diện mà không cần thiết |

## Hệ quả

- Request nộp đơn, upload CV trả trong < 500 ms (NFR-02); chức năng không phải AI vẫn chạy khi LLM hỏng.
- Cần retry, job id cố định, xử lý job kẹt và đảm bảo ghi DB rồi đẩy job (ADR-013).
- Giao diện phải hiển thị trạng thái `PENDING`, `PROCESSING`, `DONE`, `FAILED`.
- Tìm theo ngữ nghĩa luôn có đường dự phòng nên không bao giờ lỗi vì LLM.
