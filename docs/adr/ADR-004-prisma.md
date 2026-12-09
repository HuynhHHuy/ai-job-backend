# ADR-004: Prisma làm ORM, SQL thô cho truy vấn vector

Ngày: 2026-12-08 · Trạng thái: **Đã chốt** (2026-12-07) · Liên quan: [design.md](../design.md) mục 10 · [architecture.md](../architecture.md) mục 3.2 · [erd.md](../erd.md) mục 5

## Bối cảnh

Dữ liệu nằm trong PostgreSQL có pgvector (embedding 768 chiều cho CV và tin) và pg_trgm. Cần ORM có migration rõ ràng, type an toàn và quen thuộc với nhà tuyển dụng Backend Fresher. Prisma chưa hỗ trợ trực tiếp kiểu `vector` và toán tử `<=>`.

## Quyết định

- Dùng **Prisma** cho schema, migration và truy vấn thường. Tên bảng, cột `snake_case` qua `@@map`/`@map`.
- Cột `vector(768)` Prisma không hỗ trợ trực tiếp: đọc, ghi vector và truy vấn tương đồng (`embedding <=> $query`) dùng SQL thô trong repository.
- Migration chạy bằng `prisma migrate deploy` trong bước CD, không chạy trong worker.

## Phương án đã cân nhắc

| Phương án | Lý do không chọn |
|---|---|
| Drizzle | Hỗ trợ SQL tốt hơn, nhưng Prisma phổ biến hơn và migration đơn giản hơn với người làm một mình |

## Hệ quả

- Truy vấn vector nằm trong repository, không lọt ra service (architecture 3.2).
- Extension pgvector và index HNSW cho vector viết bằng SQL trong file migration (erd.md mục 5).
- AGENTS.md của repo liệt kê `@nestjs/typeorm`, `@nestjs/drizzle` là tích hợp chính thức; Prisma không có tích hợp chính thức nên tự viết `PrismaService`.
- Cài đặt ở S0-08: Prisma **7.10.1** (bản 8 lúc đó mới là RC), generator `prisma-client` sinh client vào `src/generated/prisma` (không commit), kết nối qua driver adapter `@prisma/adapter-pg`; URL cho CLI nằm trong `prisma.config.ts`. Migration đầu tiên chỉ bật `citext`, `pg_trgm`, `vector`.
