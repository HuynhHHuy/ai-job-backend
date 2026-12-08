# Test plan: AI Job Platform

Ngày: 2026-12-08 · Phiên bản: 0.1 · Trạng thái: chờ duyệt · Liên quan: [requirements.md](requirements.md) mục 5 (NFR), [architecture.md](architecture.md) mục 8, [api-spec.md](api-spec.md), [plan.md](plan.md), [design.md](design.md) mục 8

Tài liệu nói **test cái gì, ở mức nào, chạy ở đâu và khi nào coi là đạt**. Đây là kế hoạch, không phải danh sách test case đầy đủ: test case cụ thể viết cùng code ở từng task (plan.md mục 1: ước lượng task đã gồm viết test). Mã `AUTH-01`, `NFR-13`... tham chiếu requirements.md; mã lỗi tham chiếu api-spec.md mục 2.

## 1. Mục tiêu và phạm vi

Mục tiêu theo NFR-13:

- Độ phủ test **service** ≥ 70%.
- Mọi story **Must** (21 story) có ít nhất 1 e2e test.
- Không test nào gọi LLM thật trong CI.

| Trong phạm vi | Ngoài phạm vi |
|---|---|
| Backend: unit, e2e qua HTTP, worker và queue, hợp đồng AI, phân quyền, rate limit, đo hiệu năng | Test giao diện tự động (e2e trình duyệt). Frontend chỉ lint, typecheck, build và Lighthouse (architecture mục 8) |
| Frontend: lint, typecheck, build trong CI; Lighthouse Accessibility (NFR-18) | Test tải trên production; pentest |
| Kiểm tra thủ công trước mỗi demo sprint | Chất lượng câu trả lời của LLM theo nghĩa "đúng hay sai" (chỉ kiểm tra schema và quy tắc cấm) |

## 2. Các mức test

| Mức | Công cụ | Đối tượng | File, lệnh | Chạy trong CI |
|---|---|---|---|---|
| Unit | Vitest, `@nestjs/testing`, mock bằng `vi.fn()` | Service, quy tắc nghiệp vụ (BR-04, BR-05), hàm thuần (che email/SĐT, tính mức phù hợp, ngày theo giờ Việt Nam), schema Zod output AI, processor với dependency giả | `src/**/*.spec.ts` cạnh code; `pnpm test`, `pnpm test:cov` | Có |
| E2E | Vitest + Supertest, Postgres và Redis thật | Endpoint qua HTTP với app Nest đầy đủ; luồng queue chạy với worker trong cùng tiến trình và `FakeAiProvider` | `test/**/*.e2e-spec.ts`; `pnpm test:e2e` | Có (service container, S0-10) |
| Hợp đồng AI (giả) | Vitest | Bộ CV/JD mẫu → `FakeAiProvider` → schema Zod; `AiService` (cache, che dữ liệu, giới hạn ngày) | Unit test trong module `ai` | Có |
| Hợp đồng AI (thật) | Vitest, file cấu hình riêng | Bộ CV/JD mẫu → `GeminiProvider` → schema; prompt chấm điểm không dùng thông tin cá nhân | Lệnh riêng, chạy tay khi đổi prompt hoặc model | **Không** (NFR-13) |
| Hiệu năng | k6 | NFR-01, NFR-02 trên dữ liệu seed 10.000 tin | Script trong repo backend (S7-03, S9-03) | Không |
| Frontend | ESLint, `tsc`, `next build`; Lighthouse | Repo `ai-job-frontend` | `pnpm lint`, `pnpm typecheck`, `pnpm build` | Có (trừ Lighthouse) |
| Thủ công | Swagger, giao diện, Mailpit | Kịch bản demo cuối sprint; luồng chạy trên production | Checklist ở mục 8 | Không |

Quy tắc chia mức: quy tắc nghiệp vụ nhiều nhánh test ở **unit** (nhanh, đủ trường hợp); **e2e** kiểm tra endpoint nối đúng: validate, phân quyền, mã lỗi, ghi DB, đẩy job. Không lặp mọi nhánh của unit trong e2e.

## 3. Môi trường và dữ liệu test

### 3.1. Môi trường

| Môi trường | Postgres, Redis | Storage | Email | AI |
|---|---|---|---|---|
| Máy dev | `docker compose up` trong `ai-job-infra`; DB test tách khỏi DB dev (tên DB riêng) | RustFS local | Mailpit | `AI_PROVIDER=fake` khi chạy test |
| CI backend | Service container `pgvector/pgvector` và `redis` (S0-10) | Xem OQ-T2 | Transport giả: kiểm tra job `email` được đẩy, không gửi thật | Luôn `AI_PROVIDER=fake` (architecture mục 9) |

### 3.2. Cách ly dữ liệu

- Mỗi lần chạy e2e: chạy `prisma migrate deploy` lên DB test trống.
- Giữa các file test: xoá dữ liệu các bảng nghiệp vụ (`TRUNCATE ... CASCADE`) và `FLUSHDB` Redis, để bộ đếm rate limit không rò sang test khác. Các file e2e chạy **tuần tự** (tạm, OQ-T1).
- Dữ liệu tạo bằng hàm factory trong `test/` (tạo user theo vai trò và đăng nhập lấy access token, company, tin `OPEN`, CV `DONE`...), không dùng seed chung cho mọi test.
- Seed lớn (10.000 tin) chỉ dùng cho đo hiệu năng (S7-03), không dùng trong e2e.

### 3.3. AI, thời gian, queue

- **`FakeAiProvider`** (S4-01) có các chế độ: chuẩn (kết quả cố định), chậm, lỗi, sai schema (architecture mục 8). Test chọn chế độ qua cấu hình module test.
- **Thời gian:** quy tắc theo ngày Việt Nam (BR-08: hạn nộp, giới hạn "mỗi ngày") phải test được ở ranh giới 23:59 / 00:00 giờ Việt Nam (tức 16:59 / 17:00 UTC). Backend lấy "hôm nay" qua một provider đồng hồ inject được, test thay bằng đồng hồ cố định (tạm, OQ-T3).
- **Queue:** e2e chạy processor trong cùng tiến trình app test (giống `RUN_WORKER_IN_API=true`) và chờ bản ghi đạt `DONE`/`FAILED` bằng vòng hỏi lại có timeout; không `sleep` cố định. Backoff retry trong test đặt ngắn qua cấu hình.

## 4. Quy ước viết test

- Tên test ghi mã yêu cầu để truy vết: `describe('POST /auth/login')`, `it('AUTH-02 AC4: sai 5 lần trong 15 phút → 429 TOO_MANY_LOGIN_ATTEMPTS')`.
- Mỗi e2e kiểm tra **mã HTTP và `code`** của lỗi (api-spec mục 1.5), không so chuỗi `message`.
- Kiểm tra cả việc **không** làm: response không có `passwordHash` (AUTH-01 AC4); ứng viên không nhận `matchScore` (APP-02 AC1); link chia sẻ không có email, số điện thoại (APP-07 AC2).
- Phân quyền: mỗi endpoint cần đăng nhập có ít nhất một ca thiếu token (`401`) và một ca sai vai trò (`403`); endpoint đọc tài nguyên theo id có một ca tài nguyên của người khác (`404`, AUTH-05 AC2).
- Bug tìm thấy sau khi merge: viết test tái hiện trước, rồi mới sửa.
- Không mock Prisma trong e2e. Unit test của service mock repository, không mock Prisma client trực tiếp.

## 5. Tiêu chí đạt

### 5.1. Mỗi PR (cổng CI)

| Repo | Bước bắt buộc xanh | Từ khi |
|---|---|---|
| Backend | lint → unit test → e2e test → build | Đã có; e2e với DB thật từ S0-10 |
| Backend | Quét secret (gitleaks) | S0-06 |
| Backend | `openapi.json` khớp code (CI kiểm tra file đã cập nhật) | S1-02 |
| Backend | Coverage service ≥ 70%, CI báo số liệu | Báo số từ S0-10; chặn merge từ S9-01 (OQ-T4) |
| Frontend | lint → typecheck → build; gitleaks | Đã có; gitleaks từ S0-06 |
| Infra | `docker compose config` (local và prod); gitleaks | Đã có; gitleaks từ S0-06 |

### 5.2. Mỗi story (Definition of Done, design.md mục 8)

Code merge qua PR, **có test** (unit cho quy tắc mới, e2e nếu là story Must), CI xanh, cập nhật Swagger, đã deploy và demo được.

### 5.3. Mốc M4 (S9)

- Đủ e2e cho 21 story Must (mục 6).
- Coverage service ≥ 70% (S9-01).
- Có kết quả đo NFR-01, NFR-02 (S9-03) và Lighthouse Accessibility ≥ 90 (S9-04), ghi vào tài liệu.
- Đã chạy test hợp đồng AI thật với prompt cuối cùng.

## 6. Story Must → e2e

Mỗi dòng là các ca **tối thiểu**; ca khác viết thêm khi làm task. Endpoint theo api-spec.md mục 3.

| Story | Sprint | Ca e2e tối thiểu |
|---|---|---|
| AUTH-01 | S1 | Đăng ký đúng → `201`, có access token, đặt cookie refresh, không có `passwordHash`; email trùng khác hoa thường → `409 EMAIL_ALREADY_EXISTS`; mật khẩu yếu → `400 VALIDATION_ERROR` theo trường; `role: ADMIN` → `400` |
| AUTH-02 | S1 | Đăng nhập đúng; sai email và sai mật khẩu cùng `401 INVALID_CREDENTIALS`; tài khoản `LOCKED` → `403 ACCOUNT_LOCKED`; sai 5 lần → lần 6 `429 TOO_MANY_LOGIN_ATTEMPTS`; sai 4 lần → đăng nhập đúng → sai tiếp không bị `429` ngay (bộ đếm đã xoá) |
| AUTH-03 | S1 | Refresh → token mới, token cũ dùng lại → `401 REFRESH_TOKEN_INVALID` và mọi phiên của user bị thu hồi (phiên khác cũng không refresh được); `Origin` lạ → `403 ORIGIN_NOT_ALLOWED` |
| AUTH-04 | S1 | Đăng xuất → cookie bị xoá; refresh bằng token đó → `401` |
| AUTH-05 | S1 | Thiếu token / token sai → `401`; ứng viên gọi endpoint recruiter → `403`; recruiter sửa tin của company khác → `404`; ứng viên xem CV, đơn của người khác → `404` |
| JOB-01 | S2 | Tạo company → `201`; tạo lần hai → `409 COMPANY_ALREADY_EXISTS`; tạo tin khi chưa có company → `422 COMPANY_REQUIRED` |
| JOB-02 | S2 | Tạo tin → `DRAFT`, không hiện trong tìm kiếm; lương min > max, hạn nộp hôm qua, kỹ năng trùng hai danh sách → `400`; kỹ năng lưu chữ thường |
| JOB-03 | S2, S5 | `DRAFT → OPEN → CLOSED → OPEN`; chuyển sai luồng → `422 INVALID_STATUS_TRANSITION`; mở lại khi quá hạn → `422 JOB_DEADLINE_PASSED`; xoá tin có đơn → `422 JOB_HAS_APPLICATIONS`; tin `OPEN` quá hạn không hiện và không nhận đơn; chấm lại tất cả lần 2 trong ngày → `429 RESCORE_ALL_LIMIT_REACHED` (AC6) |
| JOB-04 | S2 | Danh sách tin của tôi có tổng số đơn và số đơn mới; không thấy tin company khác; tin `OPEN` quá hạn có `isExpired: true`, tin bị admin ẩn có `hiddenReason` (AC2) |
| JOB-05 | S2 | Chỉ tin `OPEN` còn hạn, chưa ẩn, chưa xoá; lọc địa điểm, hình thức, cấp bậc, lương; từ khoá không phân biệt hoa thường; phân trang `pageSize` > 100 → `400`; sắp xếp lương đẩy tin không lương xuống cuối |
| JOB-06 | S2 | Khách xem được tin `OPEN`; tin `DRAFT` hoặc bị ẩn → `404` |
| CV-01 | S3 | Upload PDF → `201`, `aiStatus: PENDING`, job `cv-parse` được đẩy; file đổi đuôi `.pdf` nhưng không phải PDF → `400 INVALID_FILE_TYPE`; > 5 MB → `413 FILE_TOO_LARGE`; CV thứ 6 → `422 CV_LIMIT_REACHED`; CV đầu tiên là mặc định |
| CV-02 | S3 | Danh sách, link tải có hạn; xoá CV chưa dùng → mất khỏi danh sách và storage; xoá CV đã dùng → chỉ ẩn, recruiter vẫn xem được trong đơn |
| APP-01 | S3 | Nộp → `201` (đo thời gian < 500 ms với AI chế độ chậm, gửi một request làm nóng trước khi đo, NFR-02), job `application-score` và `email` được đẩy; nộp lại → `409 ALREADY_APPLIED`; tin `CLOSED`/quá hạn → `422 JOB_NOT_OPEN`; nộp bằng CV đang `PENDING` vẫn được |
| APP-02 | S3, S5 | Ứng viên thấy đơn của mình, không có `matchScore`, điểm thành phần, giải thích; đơn `REJECTED` đã chấm có `fit.level` và kỹ năng thiếu; trạng thái khác không có `fit` |
| APP-04 | S5 | Recruiter thấy đơn của tin mình xếp theo điểm giảm dần, đơn chưa chấm và `FAILED` ở cuối; lọc trạng thái, khoảng điểm; tin của company khác → `404` |
| APP-05 | S5 | `POST /applications/:id/open` chuyển `SUBMITTED → REVIEWING` một lần, gọi lại không ghi thêm lịch sử; đổi trạng thái đúng luồng ghi lịch sử (người đổi, thời điểm); nhảy bước → `422 INVALID_STATUS_TRANSITION` kèm `meta.currentStatus` |
| AI-01 | S4 | Luồng upload → worker → `DONE` với `parsed` có email, SĐT từ regex; PDF không có chữ → `FAILED`, `AI_CV_NO_TEXT`, không parse lại được; provider lỗi hết retry → `FAILED`, parse lại được; parse lại lần 4 trong ngày → `429 REPARSE_LIMIT_REACHED` (AC4); text gửi provider đã che email, SĐT |
| AI-02 | S5 | Nộp đơn → worker chấm → `DONE`, điểm 0–100; CV `FAILED` → đơn `FAILED` (`AI_CV_NOT_PARSED`); chấm lại lần 4 trong ngày → `429 RESCORE_LIMIT_REACHED`; chấm lại khi CV và JD không đổi dùng cache (không thêm lệnh gọi provider) |
| AI-03 | S6, S7 | Tìm theo mô tả trả kết quả theo độ tương đồng kèm bộ lọc; provider lỗi hoặc chậm > 3 giây → kết quả từ khoá, `fallback: true`; khách lần 21 trong giờ → `fallback: true`, không `429`; "việc hợp với CV" trả tối đa 20 tin |
| NOTI-01 | S3 | Nộp đơn đẩy job `email` cho recruiter; transport email lỗi → job retry, đơn vẫn `201` |

Story **Should** có e2e khi được làm (khuyến nghị, NFR-13 không bắt buộc). Story **Could** không bắt buộc test ngoài unit.

## 7. NFR → cách kiểm tra

| NFR | Mức test | Cách kiểm tra | Task |
|---|---|---|---|
| NFR-01 | Hiệu năng | k6 trên seed 10.000 tin: đọc p95 < 300 ms, tìm kiếm p95 < 800 ms | S7-03, S9-03 |
| NFR-02 | E2E + hiệu năng | E2E với `FakeAiProvider` chế độ chậm: nộp đơn, upload CV < 500 ms; k6 xác nhận lại | APP-01, CV-01, S9-03 |
| NFR-03 | Quan sát | Log thời gian xử lý của worker trên production; không test tự động | S9 |
| NFR-04 | Unit + e2e | Provider lỗi, sai schema → retry rồi `FAILED`; bản ghi `PROCESSING` quá 10 phút được `maintenance` đưa về `PENDING` (unit với đồng hồ giả) | S4-05, S4-06, S9-02 |
| NFR-05 | E2E hoặc thủ công | Dừng worker giữa job, chạy lại → job được xử lý; tự động hoá nếu kịp, không thì kiểm tra tay và ghi kết quả | S4-06 |
| NFR-06 | Unit + review | Hash bắt đầu bằng `$argon2id$`; config từ chối `JWT_SECRET` < 32 byte | S1 |
| NFR-07 | E2E | Field lạ, sai kiểu, chuỗi dạng SQL injection trong `q` → `400` hoặc kết quả rỗng, không `500` | Mỗi story |
| NFR-08 | CI | gitleaks chạy mỗi PR; `.env` trong `.gitignore` | S0-06 |
| NFR-09 | E2E | Mỗi giới hạn có ca vượt ngưỡng trả đúng `code` (mục 6 và api-spec mục 1.8); giới hạn chung 100/phút/IP | S1-05, S7-01, S7-07 |
| NFR-10 | E2E | Header helmet có trong response; CORS từ chối origin lạ; endpoint cookie kiểm tra `Origin` | S2-07, S8-04 |
| NFR-11 | Unit + e2e | Unit hàm che dữ liệu; e2e phân quyền CV; presigned URL có hạn 15 phút | S3-01, S4-03 |
| NFR-12 | E2E + unit | E2E: `/health` luôn `200`, `/health/ready` `200` khi đủ phụ thuộc. Unit với health indicator giả: DB, Redis hoặc storage lỗi → `/health/ready` `503` | S0-09, S3-01, S3-05 |
| NFR-13 | CI | Coverage, đủ e2e cho story Must, không gọi LLM thật | S0-10, S9-01 |
| NFR-14 | Unit | Cùng bộ test hợp đồng chạy được với cả `FakeAiProvider` và `GeminiProvider` | S4-01, S4-02 |
| NFR-15 | CI + thủ công | `openapi.json` khớp code; người khác chạy theo README trên máy sạch | S1-02, S9-06 |
| NFR-16 | CI | Branch protection: CI xanh mới merge; CD khi merge `main` | S1-10 |
| NFR-17 | Unit | `AiService` dừng gọi provider khi vượt `AI_DAILY_LIMIT`, không tính cache hit | S4-03 |
| NFR-18 | Thủ công | Lighthouse Accessibility ≥ 90; kiểm tra màn hình 360 px | S8-07, S9-04 |

## 8. Kiểm tra thủ công trước demo sprint

Chạy trên môi trường đã deploy, ghi kết quả vào `docs/sprints/` (design.md mục 8):

1. Kịch bản demo của sprint chạy hết không lỗi.
2. `/health/ready` trả `200`.
3. Luồng chính của các sprint trước vẫn chạy (đăng nhập, đăng tin, nộp đơn, xem điểm).
4. Email đến hộp thư thật (production) hoặc Mailpit (local).

## 9. Rủi ro

| Rủi ro | Giảm thiểu |
|---|---|
| E2E chậm dần khi số test tăng, CI vượt timeout 15 phút | Unit gánh phần lớn nhánh nghiệp vụ; theo dõi thời gian CI, chia job song song khi cần |
| Test queue chập chờn do chờ theo thời gian | Chờ theo điều kiện có timeout, backoff ngắn trong test, job id cố định |
| Test hợp đồng AI thật bị bỏ quên | Chạy bắt buộc khi đổi `PROMPT_VERSION` hoặc model; ghi vào mô tả PR |
| Coverage đạt số nhưng test nông | Ưu tiên quy tắc nghiệp vụ và nhánh lỗi; review test trong PR |

## 10. Câu hỏi mở và quyết định tạm

| Mã | Vấn đề | Quyết định tạm | Cần sửa nếu duyệt |
|---|---|---|---|
| OQ-T1 | E2E dùng chung một DB: chạy song song dễ đè dữ liệu | Chạy file e2e tuần tự (`fileParallelism: false` trong `vitest.config.e2e.ts`), `TRUNCATE` giữa file. Song song hoá (mỗi worker một schema) khi CI quá chậm | Không |
| OQ-T2 | architecture mục 8, 9 chỉ nêu Postgres và Redis trong CI, nhưng e2e CV-01, CV-02 cần storage | Thêm RustFS làm service container trong CI để test đúng S3 API; nếu khó cấu hình thì dùng `StorageService` giả trong e2e và chỉ test storage thật ở máy dev | architecture mục 8 (môi trường CI), S0-10 hoặc S3-01 |
| OQ-T3 | Test ranh giới ngày theo giờ Việt Nam cần điều khiển "bây giờ" | Inject một provider đồng hồ (`Clock`) vào service; e2e thay bằng đồng hồ cố định. Không dùng fake timer toàn cục vì làm treo BullMQ và driver DB | Ghi quy ước vào S0-07 (khung backend) |
| OQ-T4 | NFR-13 nói "độ phủ test service ≥ 70%" nhưng không nói đo trên file nào và có chặn merge không | Đo trên `src/**/*.service.ts` và `src/**/*.processor.ts`; CI báo số từ S0-10, **chặn merge** từ S9-01 (trước đó chỉ báo, vì code còn ít) | Làm rõ NFR-13 (bản 1.x) nếu duyệt |
| OQ-T5 | "Mọi story Must có ít nhất 1 e2e" nhưng AI-01, AI-02 chạy nền | E2E gồm cả phần worker: tạo bản ghi qua HTTP, chờ worker trong cùng tiến trình xử lý với `FakeAiProvider`, rồi đọc kết quả qua HTTP | Không |
