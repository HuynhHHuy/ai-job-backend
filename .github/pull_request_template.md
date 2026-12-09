## Tóm tắt

<!-- Thay đổi gì và vì sao, 1–3 câu -->

Closes #<!-- số issue -->

- Task: <!-- S?-?? -->
- Story / NFR: <!-- AUTH-02, NFR-09 -->

## Thay đổi chính

-

## Cách kiểm tra

<!-- Lệnh đã chạy, request mẫu, ca e2e mới -->

## Checklist (Definition of Done, design.md mục 8)

- [ ] Có test cho hành vi mới hoặc hành vi đã sửa (unit cho service, e2e cho endpoint)
- [ ] CI xanh: lint → unit → e2e → build
- [ ] Swagger cập nhật nếu API thay đổi; api-spec.md khớp
- [ ] Migration Prisma kèm theo nếu schema thay đổi; erd.md khớp
- [ ] Tài liệu liên quan đã cập nhật (requirements, architecture, ADR, test-plan)
- [ ] Không có secret trong diff
