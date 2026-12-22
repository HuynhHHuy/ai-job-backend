# Kế hoạch dự án: AI Job Platform

Ngày: 2026-12-10 · Phiên bản: 0.6 (hoãn S1-10 tới khi hoàn thành trên local; bản 0.5 chốt nơi lưu docs, hạ tầng VPS + tên miền, Resend, orval; thêm phỏng vấn người dùng) · Liên quan: [design.md](design.md), [requirements.md](requirements.md), [architecture.md](architecture.md), [erd.md](erd.md)

## 1. Tổng quan

- **Quy trình:** mở đầu bằng 1 tuần **phân tích nghiệp vụ (BA)**, sau đó Scrum rút gọn với sprint 1 tuần (thứ Hai → Chủ nhật). Mỗi sprint là một vòng nhỏ: lập kế hoạch → làm → test → deploy → review.
- **Thứ tự giai đoạn:** Phân tích nghiệp vụ (BA) → Nền tảng và thiết kế (S0) → Phát triển theo sprint (S1 → S8) → Hoàn thiện và demo (S9).
- **Năng lực:** khoảng 18 giờ/tuần, một người, chừa ~1 giờ cho lập kế hoạch và review/retro. Mục tiêu ~17 giờ task mỗi sprint; các sprint vượt mức này (S0, S1, S2, S3, S4, S5) đã ghi task được dời nếu trễ ở mục 5.
- **Kích thước task:** ≤ 4 giờ. Task lớn hơn thì tách. Ước lượng **đã gồm viết test** cho phần đó.
- **Quy ước làm FE trễ một nhịp:** phần backend của một tính năng làm trước, giao diện của nó thường làm ở sprint kế tiếp khi API đã ổn định. Riêng các luồng chính có thể làm FE cùng sprint nếu còn giờ.

### 1.1. Lịch

| Sprint | Thời gian | Mục tiêu | Mốc |
|---|---|---|---|
| BA | 07/12 – 13/12/2026 | Phân tích nghiệp vụ: quy trình, use case, trạng thái, luồng màn hình, cạnh tranh; chốt yêu cầu | **M0:** requirements 1.0 được duyệt |
| S0 | 14/12 – 20/12 | Nền tảng: tài liệu kỹ thuật còn lại, quản lý dự án, khung backend | |
| S1 | 21/12 – 27/12 | Auth, phân quyền, deploy bản đầu tiên | **M1:** API có auth chạy trên Internet |
| S2 | 28/12 – 03/01/2027 | Company, tin tuyển dụng, tìm việc; khung frontend + đăng nhập | |
| S3 | 04/01 – 10/01 | CV, nộp đơn, hàng đợi, email | **M2:** luồng tuyển dụng không AI chạy trọn vẹn qua API (Swagger); giao diện đủ luồng ở S6 |
| S4 | 11/01 – 17/01 | Hạ tầng AI, parse CV; giao diện nhà tuyển dụng | |
| S5 | 18/01 – 24/01 | Chấm điểm CV so với JD, sàng lọc ứng viên (backend) | |
| S6 | 25/01 – 31/01 | Giao diện nộp đơn và sàng lọc; embedding | **M3:** tính năng AI cốt lõi dùng được trên giao diện |
| S7 | 01/02 – 07/02 | Tìm việc theo ngữ nghĩa, gợi ý sửa CV | |
| S8 | 08/02 – 14/02 | Admin, chia sẻ danh sách rút gọn, bảo mật, hoàn thiện UI | |
| S9 | 15/02 – 21/02 | Test, hiệu năng, tài liệu, kịch bản demo | **M4:** sẵn sàng đưa vào CV xin việc |

> Bản 0.4 thêm **S9** vì các quyết định BA-07 thêm khoảng 16 giờ việc (requirements.md mục 8), vượt năng lực 9 sprint. **Đã chốt ngày 07/12/2026:** thêm S9, M4 lùi sang 21/02, không cắt phần Should. Thứ tự cắt ở mục 4 chỉ dùng khi trễ tiến độ.

Một phần việc BA và S0 đã làm sớm từ 04/12 (design, repo, CI, requirements 0.1, architecture, ERD). Kết quả BA có thể làm thay đổi các tài liệu đó; task BA-08 cập nhật lại cho khớp.

> **Nơi lưu tài liệu (S0-01, xong 07/12/2026):** mỗi repo có `docs/` riêng; tài liệu chung và backend nằm ở `ai-job-backend/docs`, ADR frontend ở `ai-job-frontend/docs/adr`, tài liệu deploy ở `ai-job-infra/docs` (design.md mục 7).

### 1.2. Quy ước

- **Mã task:** `S{sprint}-{số}`, ví dụ `S1-03`; giai đoạn phân tích nghiệp vụ dùng `BA-{số}`. Mỗi task là một GitHub issue; tiêu đề issue có mã task và mã story nếu có.
- **Nhánh:** `feat/S1-03-login`, `fix/...`, `chore/...`. Commit theo Conventional Commits.
- **Board và label (S0-05):** một GitHub Project chung cho 3 repo ([AI Job Platform](https://github.com/users/HuynhHHuy/projects/2)), cột Backlog → Todo → Doing → Review → Done; trường Sprint (BA, S0 → S9) và Giờ. Label giống nhau ở 3 repo, tạo bằng `ai-job-infra/scripts/github-labels.sh`: loại (`feat`, `fix`, `docs`, `chore`, `test`), ưu tiên (`prio: must|should|could`, theo requirements mục 1.4), epic (`epic: AUTH` …), `blocked`. Mẫu issue (Task, Lỗi) và mẫu PR nằm trong `.github/` của từng repo.
- **Repo:** `BE` = ai-job-backend, `FE` = ai-job-frontend, `INF` = ai-job-infra, `DOC` = thư mục `docs/` của repo liên quan (mặc định `ai-job-backend/docs`).
- **Definition of Done** (design.md mục 8): code merge qua PR, có test, CI xanh, cập nhật Swagger, đã deploy và demo được.
- **Mỗi sprint kết thúc bằng** file `ai-job-backend/docs/sprints/S{n}.md`: việc đã xong, việc trễ, demo, retro (giữ/bỏ/thử).

## 2. Kế hoạch từng giai đoạn

### Giai đoạn BA — Phân tích nghiệp vụ

**Mục tiêu:** hiểu rõ bài toán tuyển dụng trước khi xây: ai tham gia, quy trình hiện tại vướng ở đâu, hệ thống thay đổi bước nào, mỗi vai trò đi qua những màn hình nào. Kết thúc bằng bản yêu cầu đã duyệt (requirements 1.0).

**Sản phẩm:** `docs/business-analysis.md` (quy trình, cạnh tranh, use case, trạng thái), `docs/wireframes/` (luồng màn hình và wireframe), `requirements.md` bản 1.0.

Đã có từ trước: persona, user story kèm tiêu chí chấp nhận, quy tắc nghiệp vụ BR-01 → BR-07 (requirements 0.1).

| Mã | Task | Sản phẩm | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| BA-01 | Quy trình tuyển dụng **hiện tại** (as-is): các bước từ đăng tin đến tuyển, ai làm, mất bao lâu, điểm nghẽn | Sơ đồ swimlane + mô tả | Persona | 1.5 | |
| BA-02 | Quy trình **tương lai** (to-be) với hệ thống: bước nào tự động, bước nào AI hỗ trợ, bước nào vẫn do người quyết định | Sơ đồ swimlane + bảng so sánh as-is/to-be | BR-06 | 1.5 | BA-01 |
| BA-03 | Phân tích cạnh tranh: TopCV, ITviec, VietnamWorks, LinkedIn — tính năng, điểm mạnh, điểm thiếu; rút ra điểm khác biệt của dự án | Bảng so sánh + 3–5 điểm khác biệt | | 2 | |
| BA-04 | Sơ đồ use case cho 3 vai trò; đặc tả chi tiết 3 use case chính: nộp đơn, sàng lọc ứng viên bằng điểm AI, tìm việc theo ngữ nghĩa (luồng chính, luồng thay thế, ngoại lệ) | Sơ đồ + 3 đặc tả | Epic APP, AI | 2.5 | BA-02 |
| BA-05 | Sơ đồ trạng thái: tin tuyển dụng, đơn ứng tuyển, tác vụ AI; ai được chuyển trạng thái nào | 3 sơ đồ trạng thái | BR-04, BR-05 | 1 | |
| BA-06 | Luồng màn hình (sitemap) theo từng vai trò + wireframe mức thấp cho ~10 màn hình chính | `docs/wireframes/` | Mọi epic | 3 | BA-04 |
| BA-07 | Chốt 3 câu hỏi mở (requirements mục 8); bổ sung story hoặc quy tắc nghiệp vụ còn thiếu phát hiện qua BA-01 → BA-06 | Ghi quyết định vào requirements | | 1 | BA-06 |
| BA-08 | Duyệt yêu cầu: rà từng story theo checklist (có tiêu chí đo được, không mâu thuẫn, truy vết được tới sprint); cập nhật `erd.md`, `architecture.md`, wireframe, `plan.md` theo BA-07; ra requirements 1.0 | requirements 1.0 | | 2.5 | BA-07 |
| | | | **Tổng** | **15** | |

**Tiêu chí xong giai đoạn:** người khác đọc `business-analysis.md` và wireframe hiểu được sản phẩm làm gì, cho ai, khác các trang tuyển dụng hiện có ở đâu; mọi story Must có tiêu chí chấp nhận và có màn hình tương ứng.

### Sprint 0 — Nền tảng

**Mục tiêu:** đủ tài liệu kỹ thuật và khung kỹ thuật để từ S1 chỉ việc viết tính năng.

Đã xong (làm sớm từ 04/12): `design.md`, 3 repo trên GitHub, khởi tạo NestJS/Next.js, Docker Compose (Postgres + pgvector, Redis, RustFS), CI cho 3 repo, `architecture.md`, `erd.md`, `plan.md`.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S0-01 | ~~Chuyển tài liệu chung và backend vào `ai-job-backend/docs`, tạo `docs/` cho frontend và infra, sửa link chéo, README các repo link sang~~ **Xong 07/12** | DOC | design.md mục 7 | 0.5 | |
| S0-02 | ~~Viết `api-spec.md`: danh sách endpoint, request/response, mã lỗi~~ **Xong 07/12** ([api-spec.md](api-spec.md) bản 0.2: 54 endpoint) | DOC | Mục 6 architecture | 3 | |
| S0-03 | ~~Viết các file ADR từ bảng ADR (architecture.md mục 10) vào `docs/adr/` của repo tương ứng~~ **Xong 08/12** | DOC | | 1.5 | S0-01 |
| S0-04 | ~~Viết `test-plan.md`~~ **Xong 08/12** | DOC | NFR-13 | 1.5 | |
| S0-05 | ~~GitHub Project (board Backlog/Todo/Doing/Review/Done), label, mẫu issue và PR~~ **Xong 09/12** | INF | | 1.5 | |
| S0-06 | ~~Thêm bước quét secret (gitleaks) vào CI cả 3 repo; bật Dependabot~~ **Xong 09/12** | BE FE INF | NFR-08 | 1 | |
| S0-07 | ~~Khung backend: module `config` (validate env bằng Zod), logger pino + `requestId`, tiền tố `/api/v1`, exception filter + định dạng lỗi chung; thử sinh Swagger từ schema Zod (chọn `@nestjs/swagger` + Standard Schema hoặc `nestjs-zod`)~~ **Xong 09/12** (chọn `@nestjs/swagger` + Standard Schema) | BE | NFR-12, NFR-15 | 4 | |
| S0-08 | ~~Prisma: cài đặt, migration đầu tiên bật `citext`, `pg_trgm`, `vector`; module `prisma`~~ **Xong 09/12** | BE | erd.md | 2 | S0-07 |
| S0-09 | ~~Module `health` (`@nestjs/terminus`): `/health`, `/health/ready` (DB); Redis và storage thêm ở S3-01, S3-05~~ **Xong 09/12** | BE | NFR-12 | 1 | S0-08 |
| S0-10 | ~~CI backend chạy e2e với Postgres + Redis thật (service container)~~ **Xong 09/12** | BE | NFR-13 | 1.5 | S0-08 |
| S0-11 | Phỏng vấn 1 HR và 2–3 sinh viên (~30 phút mỗi người) kiểm chứng giả định A1–A5; ghi kết quả vào business-analysis mục 1.7, đề xuất thay đổi (nếu có) theo quy trình requirements mục 9 | DOC | business-analysis 1.7 | 2 | |
| | | | **Tổng** | **19.5** | |

### Sprint 1 — Auth và deploy đầu tiên

**Mục tiêu:** đăng ký, đăng nhập, phân quyền chạy được trên môi trường thật. Demo: gọi API bằng Swagger trên URL production.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S1-01 | ~~Schema `users`, `refresh_tokens`, `audit_logs` + migration; seed 1 admin~~ **Xong 09/12** | BE | erd.md | 1.5 | S0-08 |
| S1-02 | ~~Swagger tại `/api/docs`; script xuất `openapi.json`, CI kiểm tra file đã cập nhật~~ **Xong 09/12** | BE | NFR-15 | 1.5 | |
| S1-03 | ~~Đăng ký (hash argon2, chặn tự đăng ký ADMIN)~~ **Xong 09/12** | BE | AUTH-01 | 2 | S1-01 |
| S1-04 | ~~Đăng nhập + phát access/refresh token~~ **Xong 09/12** | BE | AUTH-02 | 2 | S1-03 |
| S1-05 | ~~Rate limit đăng nhập: bộ đếm Redis cho lần sai (5 lần/15 phút theo IP + email, xoá khi đăng nhập đúng)~~ **Xong 09/12** | BE | AUTH-02 AC4, NFR-09 | 1.5 | S1-04 |
| S1-06 | ~~Refresh token rotation theo family; phát hiện dùng lại thì thu hồi mọi refresh token của user (api-spec OQ-01)~~ **Xong 09/12** | BE | AUTH-03 | 3 | S1-04 |
| S1-07 | ~~Đăng xuất~~ **Xong 09/12** | BE | AUTH-04 | 0.5 | S1-06 |
| S1-08 | ~~Guard JWT global + `@Public()`, guard `@Roles()`, `GET /me`~~ **Xong 09/12** | BE | AUTH-05 | 2 | S1-04 |
| S1-09 | ~~Dockerfile nhiều tầng cho backend (một image, chạy được API hoặc worker)~~ **Xong 10/12** | BE | | 1.5 | |
| S1-10 | **Hoãn (10/12), làm sau khi hoàn thành trên local.** Mua tên miền, thuê VPS (2 GB RAM), tạo Postgres pgvector trên Neon/Supabase; `docker-compose.prod.yml` + `Caddyfile` (HTTPS `api.<domain>`, Redis `noeviction` + AOF) trong infra; deploy API; CD qua GitHub Actions: build image → GHCR → SSH chạy `migrate deploy` rồi `compose up` | BE INF | NFR-16, NFR-17, ADR-012 | 4 | S1-09 |
| | | | **Tổng** | **19.5** | |

> Hơi quá năng lực. Nếu trễ, dời S1-05 sang S2. S1-10 có thể vượt 4 giờ vì tự dựng VPS; phần CD tự động dời sang S2 nếu cần.
>
> **Cập nhật 10/12:** S1-10 hoãn tới khi các tính năng chạy xong trên local; chưa mua tên miền, chưa thuê VPS. Sprint 1 kết thúc với demo Swagger trên máy local thay vì URL production. Image Docker (S1-09) đã sẵn để deploy khi làm lại S1-10.

### Sprint 2 — Tin tuyển dụng và khung frontend

**Mục tiêu:** recruiter đăng tin, ứng viên tìm được tin qua API; frontend đăng nhập được.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S2-01 | ~~Schema `companies`, `jobs` (`required_skills`, `nice_to_have_skills`) + index (trgm, GIN hai cột kỹ năng, partial index)~~ **Xong 11/12** | BE | erd.md | 2 | |
| S2-02 | ~~Module `companies`: tạo, xem, sửa company của tôi~~ **Xong 11/12** | BE | JOB-01 | 2 | S2-01 |
| S2-03 | ~~Tạo và sửa tin, validate (lương, hạn nộp, độ dài; kỹ năng bắt buộc 1–15, cộng điểm ≤ 15, không trùng giữa hai danh sách)~~ **Xong 12/12** | BE | JOB-02 | 3.5 | S2-02 |
| S2-04 | ~~Vòng đời tin `DRAFT → OPEN → CLOSED`, mở lại tin đã đóng khi còn hạn, xoá mềm; tin quá hạn theo giờ Việt Nam~~ **Xong 12/12** | BE | JOB-03 AC1–AC5, BR-04, BR-08 | 2.5 | S2-03 |
| S2-05 | ~~Tìm và lọc tin công khai, phân trang, sắp xếp; xem chi tiết tin~~ **Xong 13/12** | BE | JOB-05, JOB-06 | 3 | S2-04 |
| S2-06 | Frontend: shadcn/ui, TanStack Query, layout, `pnpm gen:api` (orval) từ `openapi.json` | FE | ADR-014 | 2.5 | S1-02 |
| S2-07 | Frontend: trang đăng ký, đăng nhập, tự refresh (gọi API với `credentials: 'include'`, cookie do API đặt), đăng xuất; backend: cookie `__Secure-refresh`, CORS `credentials`, kiểm tra `Origin` | FE BE | AUTH-01 → 04, ADR-010 | 4 | S2-06 |
| | | | **Tổng** | **19.5** | |

> AUTH-06 (hồ sơ cá nhân, Should) làm ở S8. Danh sách "Tin của tôi" chuyển sang S4 cùng giao diện nhà tuyển dụng; deploy frontend chuyển sang S3.

### Sprint 3 — CV, nộp đơn, hàng đợi, email

**Mục tiêu:** luồng không AI chạy trọn: ứng viên tìm tin → upload CV → nộp đơn → recruiter nhận email.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S3-01 | ~~Module `storage` (S3 API cho RustFS/R2), presigned URL tải file; thêm storage vào `/health/ready`~~ **Xong 16/12** | BE | NFR-12 | 2 | |
| S3-02 | ~~Upload CV: kiểm tra magic bytes, ≤ 5 MB, ≤ 5 CV, CV mặc định~~ **Xong 18/12** | BE | CV-01 | 3 | S3-01 |
| S3-03 | ~~Danh sách, tải, xoá/ẩn CV~~ **Xong 18/12** | BE | CV-02 | 1.5 | S3-02 |
| S3-04 | ~~Nộp đơn (unique, kiểm tra tin còn mở), lịch sử trạng thái; đơn của tôi; rút đơn~~ **Xong 18/12** | BE | APP-01, APP-02, APP-03 | 3.5 | S3-02 |
| S3-05 | ~~Hạ tầng hàng đợi: module `queue` (job id không chứa `:`, `removeOnComplete/Fail`), entrypoint `worker.ts`, chế độ `RUN_WORKER_IN_API`, Redis vào `/health/ready`~~ **Xong 18/12** *(deploy worker hoãn cùng S1-10)* | BE | ADR-002 | 3 | |
| S3-06 | ~~Email: module `notifications`, queue `email`, template; Mailpit trong compose local~~ **Xong 18/12** *(Resend + DNS hoãn cùng S1-10)* | BE INF | NOTI-01, NOTI-02 | 2.5 | S3-05 |
| S3-07 | ~~Frontend: trang tìm việc + chi tiết tin~~ **Xong 18/12** | FE | JOB-05, JOB-06 | 2 | S2-05 |
| S3-08 | Deploy frontend lên Vercel với tên miền `app.<domain>`, cấu hình CORS backend *(hoãn cùng S1-10)* | FE BE | NFR-10 | 1 | S2-07 |
| | | | **Tổng** | **18.5** | |

### Sprint 4 — Hạ tầng AI, parse CV

**Mục tiêu:** upload CV xong vài chục giây sau thấy thông tin đã trích xuất; recruiter quản lý tin trên giao diện.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S4-01 | ~~Interface `AiProvider`, `FakeAiProvider` (các chế độ: chuẩn, chậm, lỗi, sai schema)~~ **Xong 20/12** | BE | NFR-14 | 2 | |
| S4-02 | ~~`GeminiProvider` (structured output), prompt có version~~ **Xong 20/12** | BE | NFR-14 | 2.5 | S4-01 |
| S4-03 | ~~`AiService`: che email/SĐT, cache `ai_cache`, ghi `ai_calls`, giới hạn cứng mỗi ngày (`AI_DAILY_LIMIT`)~~ **Xong 20/12** | BE | NFR-11, NFR-17 | 2.5 | S4-01 |
| S4-04 | ~~Trích text từ PDF; phát hiện PDF dạng ảnh; regex trích email/SĐT~~ **Xong 20/12** | BE | AI-01 AC1, AC2 | 1.5 | |
| S4-05 | ~~Processor `cv-parse`: trạng thái, schema Zod, retry; API trả trạng thái để polling; parse lại (3 lần/CV/ngày)~~ **Xong 20/12** | BE | AI-01 | 3 | S4-03, S4-04 |
| S4-06 | ~~Queue `maintenance`: đẩy lại bản ghi `PENDING`/kẹt `PROCESSING`; xoá refresh token và `ai_cache` cũ~~ **Xong 20/12** | BE | NFR-04, NFR-05 | 1.5 | S4-05 |
| S4-07 | ~~Danh sách "Tin của tôi" kèm tổng số đơn, số đơn mới (`SUBMITTED`), nhãn "Hết hạn"~~ **Xong 20/12** | BE | JOB-04 | 1.5 | S2-04 |
| S4-08 | ~~Frontend: trang nhà tuyển dụng — company, danh sách tin, tạo/sửa/đăng/đóng/mở lại tin, hai ô kỹ năng~~ **Xong 20/12** | FE | JOB-01 → 04 | 3.5 | S4-07 |
| | | | **Tổng** | **18** | |

### Sprint 5 — Chấm điểm CV so với JD (backend)

**Mục tiêu:** qua API, recruiter thấy ứng viên xếp theo điểm AI kèm điểm thành phần và giải thích; xử lý được nhiều đơn một lúc.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S5-01 | ~~Prompt + schema chấm điểm: kỹ năng bắt buộc / cộng điểm, điểm thành phần (kỹ năng, kinh nghiệm, học vấn, cấp bậc); loại dữ liệu nhạy cảm khỏi đầu vào; test prompt không dùng thông tin cá nhân~~ **Xong 21/12** | BE | AI-02, NFR-11 | 4 | S4-03 |
| S5-02 | ~~Processor `application-score` (chờ CV parse bằng `moveToDelayed`, tối đa 15 phút; xử lý CV lỗi; tự chấm lại khi CV parse lại xong)~~ **Xong 21/12** | BE | AI-02, AI-01 AC4 | 2.5 | S5-01 |
| S5-03 | ~~Chấm lại một đơn (bộ đếm Redis 3 lần/đơn/ngày); chấm lại tất cả đơn của tin sau khi sửa (1 lần/tin/ngày, ưu tiên thấp)~~ **Xong 21/12** | BE | AI-02 AC3, JOB-03 AC6 | 2 | S5-02 |
| S5-04 | ~~Danh sách ứng viên theo tin: sắp theo điểm, lọc trạng thái/khoảng điểm~~ **Xong 21/12** | BE | APP-04 | 2 | S5-02 |
| S5-05 | ~~Chi tiết đơn (mở lần đầu tự sang `REVIEWING`), đổi trạng thái theo BR-05, ghi lịch sử; email khi đổi trạng thái~~ **Xong 21/12** | BE | APP-05, NOTI-03 | 2.5 | |
| S5-06 | ~~Loại nhiều đơn cùng lúc (tối đa 100, bỏ qua đơn ở trạng thái cuối, trả danh sách bị bỏ qua)~~ **Xong 21/12** | BE | APP-06 | 1 | S5-05 |
| S5-07 | ~~Đơn của tôi: tên trạng thái cho ứng viên; đơn bị từ chối có nhãn mức phù hợp (tính khi đọc) và kỹ năng còn thiếu; không trả điểm số~~ **Xong 21/12** | BE | APP-02 AC1–AC3 | 1 | S5-02 |
| S5-08 | ~~Frontend: upload và quản lý CV (polling trạng thái parse)~~ **Xong 21/12** | FE | CV-01, CV-02 | 2.5 | S4-05 |
| | | | **Tổng** | **17.5** | |

### Sprint 6 — Giao diện nộp đơn, sàng lọc; embedding

**Mục tiêu:** ứng viên nộp đơn và theo dõi đơn, recruiter sàng lọc bằng điểm AI, tất cả trên giao diện; tin và CV có embedding.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S6-01 | Frontend: nộp đơn (upload CV ngay trong form), đơn của tôi (tên trạng thái, nhãn mức phù hợp, kỹ năng còn thiếu), rút đơn | FE | APP-01 → 03 | 4 | S5-07, S5-08 |
| S6-02 | Frontend: danh sách ứng viên (lọc, chọn nhiều để loại); cảnh báo khi sửa tin đã có đơn + nút "Chấm lại tất cả" | FE | APP-04, APP-06, JOB-03 AC6 | 3 | S5-04, S5-06 |
| S6-03 | Frontend: chi tiết đơn — điểm thành phần, đổi trạng thái, xác nhận trước khi `HIRED`, nút Trước / Sau | FE | APP-05, AI-02 | 3 | S5-05 |
| S6-04 | ~~Processor `job-embed` khi tin `OPEN`/sửa nội dung (`gemini-embedding-001`, 768 chiều, chuẩn hoá L2, lưu `embedding_model`); bỏ qua nếu `embedding_hash` trùng~~ **Xong 22/12** | BE | AI-03 AC1 | 2.5 | S4-03 |
| S6-05 | ~~Embedding CV trong luồng parse~~ **Xong 22/12** | BE | AI-03 AC3 | 1 | S4-05 |
| S6-06 | ~~Index HNSW; truy vấn semantic kết hợp bộ lọc~~ **Xong 22/12** | BE | AI-03 AC2 | 3 | S6-04 |
| | | | **Tổng** | **16.5** | |

### Sprint 7 — Tìm việc theo ngữ nghĩa, gợi ý sửa CV

**Mục tiêu:** gõ câu mô tả tự nhiên hoặc bấm "Việc hợp với CV của tôi" ra kết quả hợp lý; ứng viên nhận gợi ý sửa CV.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S7-01 | Timeout 3 giây và dự phòng tìm từ khoá (`fallback: true`); khách tìm theo mô tả 20 lần/giờ mỗi IP, vượt thì về từ khoá | BE | AI-03 AC0, AC4, NFR-09 | 2 | S6-06 |
| S7-02 | "Việc hợp với CV của tôi" | BE | AI-03 AC3 | 1.5 | S6-05, S6-06 |
| S7-03 | Script seed 10.000 tin + đo hiệu năng tìm kiếm (cả tìm từ khoá trên `description`) | BE | NFR-01 | 2.5 | S6-06 |
| S7-04 | Frontend: ô tìm theo ngữ nghĩa, trang việc hợp với CV | FE | AI-03 | 3 | S7-02 |
| S7-05 | Script embed lại toàn bộ khi đổi model, và embed các CV `DONE` chưa có embedding (S6-05) | BE | Rủi ro mục 11 architecture | 1 | S6-04 |
| S7-06 | Gợi ý sửa CV: prompt, schema, processor `cv-suggest`, lưu kết quả | BE | AI-04 | 3.5 | S4-03 |
| S7-07 | Rate limit AI-04 (bộ đếm Redis 10 lần/ngày) và API chung (throttler 100 request/phút/IP) | BE | AI-04 AC2, NFR-09 | 1 | |
| S7-08 | Frontend: gợi ý sửa CV (trước/sau) | FE | AI-04 | 2.5 | S7-06 |
| | | | **Tổng** | **17** | |

### Sprint 8 — Admin, chia sẻ danh sách rút gọn, bảo mật

**Mục tiêu:** đủ mọi story Must và Should; hệ thống an toàn để mở demo công khai.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S8-01 | Admin: tìm, khoá/mở khoá người dùng (thu hồi phiên), gỡ và bỏ ẩn tin; ghi `audit_logs` | BE | ADMIN-01, ADMIN-02 | 3.5 | |
| S8-02 | Link chỉ đọc cho danh sách rút gọn: bảng `shortlist_shares`, tạo (hạn 7 ngày), thu hồi, endpoint công khai `GET /api/v1/shared/shortlists/:token` không trả email/SĐT; ghi `audit_logs` | BE | APP-07, ADR-011 | 2 | |
| S8-03 | Frontend: hộp thoại chia sẻ trên W12 + trang W17 (`noindex`) | FE | APP-07 | 1 | S8-02 |
| S8-04 | helmet, giới hạn kích thước body, rà CORS | BE | NFR-10 | 1 | |
| S8-05 | Hồ sơ cá nhân, đổi mật khẩu | BE FE | AUTH-06 | 2 | |
| S8-06 | Frontend: trang admin | FE | ADMIN-01, ADMIN-02 | 2.5 | S8-01 |
| S8-07 | Hoàn thiện UI: trạng thái loading/lỗi/rỗng, responsive ≥ 360 px | FE | NFR-18 | 2 | |
| S8-08 | Thống kê admin | BE FE | ADMIN-03 (Could) | 2 | |
| | | | **Tổng** | **16** | |

### Sprint 9 — Chất lượng và demo

**Mục tiêu:** dự án đủ tốt để gửi nhà tuyển dụng: link demo, README rõ ràng, CI xanh, kịch bản demo.

| Mã | Task | Repo | Liên quan | Giờ | Phụ thuộc |
|---|---|---|---|---|---|
| S9-01 | Nâng độ phủ test service ≥ 70%, mỗi story Must có e2e; CI báo coverage | BE | NFR-13 | 4 | |
| S9-02 | Rà xử lý lỗi: các trường hợp LLM lỗi, Redis mất kết nối, file hỏng | BE | NFR-04 | 2 | |
| S9-03 | Đo tải bằng k6 theo NFR-01, NFR-02; ghi kết quả | BE | NFR-01, NFR-02 | 2 | |
| S9-04 | Lighthouse ≥ 90 Accessibility; sửa lỗi | FE | NFR-18 | 2 | |
| S9-05 | Dữ liệu demo (company, tin, CV mẫu) + kịch bản demo 5 phút | BE DOC | | 2.5 | |
| S9-06 | README cuối: sơ đồ, ảnh chụp, link demo, cách chạy; CHANGELOG | BE FE INF | NFR-15 | 2.5 | |
| | | | **Tổng** | **15** | |

> NOTI-04 (email tổng hợp, Could) chỉ làm nếu còn giờ.

## 3. Tổng hợp

| Giai đoạn | Giờ dự kiến | Story chính |
|---|---|---|
| BA | 15 | Rà và chốt toàn bộ story |
| S0 (phần còn lại) | 19.5 | — |
| S1 | 19.5 | AUTH-01 → 05 |
| S2 | 19.5 | JOB-01 → 03, JOB-05, JOB-06 |
| S3 | 18.5 | CV-01, CV-02, APP-01 → 03, NOTI-01, NOTI-02 |
| S4 | 18 | AI-01, JOB-04 |
| S5 | 17.5 | AI-02, APP-04 → 06, NOTI-03 |
| S6 | 16.5 | Giao diện APP-01 → 06; AI-03 (embedding) |
| S7 | 17 | AI-03, AI-04 |
| S8 | 16 | ADMIN-01 → 03, AUTH-06, APP-07 |
| S9 | 15 | NFR test, hiệu năng, tài liệu |
| **Tổng** | **~192 giờ** | 31/32 story (trừ NOTI-04) |

So với requirements.md mục 7, có vài chỗ dời để cân giờ: AUTH-06 sang S8; JOB-04 sang S4; giao diện của JOB, CV, APP làm trễ một sprint so với backend.

## 4. Nếu trễ tiến độ: thứ tự cắt bỏ

Cắt từ trên xuống, không cắt phần Must:
1. NOTI-04, ADMIN-03 (Could) — 2 giờ
2. S7-05 script embed lại (làm tay khi cần) — 1 giờ
3. APP-07 link chia sẻ danh sách rút gọn (Should) — 3 giờ
4. AUTH-06 hồ sơ cá nhân, ADMIN-02 gỡ tin (Should) — khoảng 4 giờ
5. APP-06 loại nhiều đơn, chấm lại tất cả ở JOB-03 AC6 (Should) — khoảng 3 giờ
6. NOTI-03 email khi đổi trạng thái (Should) — khoảng 1 giờ
7. AI-04 gợi ý sửa CV (Should) — chỉ cắt khi bắt buộc, vì đây là điểm nhấn demo

Không bao giờ cắt: test cho story Must, CI, cơ chế queue/retry cho AI. Đó là phần chứng minh năng lực backend.

## 5. Rủi ro tiến độ

| Rủi ro | Dấu hiệu | Ứng phó |
|---|---|---|
| S0, S1, S2 vượt năng lực (19.5 giờ); S3, S4, S5 hơi vượt (17.5–18.5 giờ) | Cuối tuần còn > 2 task | Dời task cuối sang sprint sau (S0-11 phỏng vấn dời được sang S1); không kéo dài sprint |
| Chi phí VPS và tên miền vượt NFR-17 | Báo giá ở S1-10 > 150.000 đ/tháng | VPS 1 GB với `RUN_WORKER_IN_API=true`; tên miền `.id.vn` |
| Tự dựng VPS lần đầu tốn thời gian hơn dự kiến | S1-10 > 4 giờ | Làm theo `ai-job-infra/docs/deploy.md`; dời CD tự động sang S2 |
| Quota free tier của Gemini không đủ | Lỗi `429` thường xuyên khi test | Dùng `FakeAiProvider` khi phát triển; chỉ dùng LLM thật để kiểm tra cuối |
| Phạm vi tăng sau BA (thêm ~16 giờ) | Thêm story hoặc AC mới sau requirements 1.0 | Mọi thay đổi sau M0 phải đi kèm việc cắt bớt cùng số giờ; không thêm sprint lần nữa |
| Giai đoạn BA kéo dài vì phân tích quá chi tiết | Hết tuần BA vẫn chưa có wireframe | Giữ wireframe ở mức phác thảo; không làm đặc tả cho mọi use case, chỉ 3 use case chính |
| Ốm, bận học | Hai sprint liền trễ | Áp dụng thứ tự cắt bỏ ở mục 4; dời mốc M4 thay vì bỏ test |
