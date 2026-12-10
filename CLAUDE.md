@AGENTS.md

## Riêng cho Claude Code

- Quy ước chung nằm ở `AGENTS.md` (được import ở trên). File này chỉ thêm phần riêng cho Claude Code; sửa quy ước thì sửa `AGENTS.md`.
- Skill NestJS nằm trong `.claude/skills/` (`nestjs`, `nestjs-auth`, `nestjs-data`, `nestjs-feature`, `nestjs-production`, `nestjs-testing`). Nạp skill khớp với việc đang làm trước khi viết code Nest.
- Bắt đầu một task trong `docs/plan.md`: đọc dòng task, các mục tài liệu cột "Liên quan" dẫn tới, rồi mới lên kế hoạch.
- Trước khi sửa lỗi người review nêu ra: phản biện từng lỗi (Chấp nhận / Bác bỏ kèm bằng chứng `file:dòng`), chỉ sửa lỗi đã chấp nhận.
- Báo cáo kết quả bằng tiếng Việt: lệnh đã chạy và kết quả thật (số test đạt, bỏ qua), việc chưa làm hoặc chưa kiểm được.
- Máy dev là Windows; lệnh trong tài liệu viết cho bash (Git Bash) và chạy được trên CI Ubuntu.
