# API Spec: AI Job Platform

Ngày: 2026-12-10 · Phiên bản: 0.3 (chốt OQ-03, OQ-05; bản 0.2 chốt 11 câu hỏi mở: OQ-01, 04, 07, 10, 12, 14, 15, 16, 18, 22, 23) · Trạng thái: chờ duyệt · Liên quan: [requirements.md](requirements.md), [architecture.md](architecture.md), [erd.md](erd.md), [business-analysis.md](business-analysis.md), [wireframes/README.md](wireframes/README.md), [plan.md](plan.md)

Tài liệu này là **hợp đồng API** để viết endpoint từ S1 và để frontend sinh client (orval, ADR-014). Đây là bản thiết kế: khi code xong, Swagger (`/api/docs`, file `openapi.json`) là nguồn chính xác; chỗ nào code khác tài liệu này thì sửa tài liệu trong cùng PR.

Mã yêu cầu (`AUTH-01`, `BR-05`, `NFR-09`...) tham chiếu tới `requirements.md`; mã màn hình (`W01`...) tới `wireframes/README.md`; mã use case (`UC-11`...) tới `business-analysis.md`. Những chỗ tài liệu nguồn chưa rõ hoặc mâu thuẫn được đánh dấu **(xem OQ-xx)** và gom ở [mục 5](#5-câu-hỏi-mở-và-quyết-định-tạm).

## 1. Quy ước chung

### 1.1. Đường dẫn

- Mọi endpoint nghiệp vụ có tiền tố **`/api/v1`**. Trong tài liệu, path được viết **bỏ tiền tố** (`POST /auth/login` nghĩa là `POST /api/v1/auth/login`).
- Ngoại lệ: `GET /health` và `GET /health/ready` nằm ngoài tiền tố để nền tảng deploy và dịch vụ uptime gọi trực tiếp (architecture mục 6).
- Swagger UI tại `/api/docs`; `openapi.json` sinh trong CI và commit vào repo backend (S1-02). Hai đường dẫn này là kỹ thuật, không liệt kê ở mục 3.
- Môi trường: production `https://api.<domain>`, local `http://localhost:3000`. Frontend: `https://app.<domain>`, local `http://localhost:3001`.
- **Quy ước path:** tài nguyên "của tôi" đọc qua `/me/...` (`/me`, `/me/company`, `/me/jobs`, `/me/applications`); thao tác trên một tài nguyên dùng path theo tài nguyên (`/jobs/:id`, `/applications/:id`); đổi trạng thái dùng **endpoint hành động** `POST /<tài nguyên>/:id/<hành động>` (`publish`, `close`, `withdraw`...) để mỗi bước chuyển có kiểm tra và lỗi riêng.

### 1.2. Xác thực

Theo architecture mục 5.4 và mục 7.

| Thành phần | Quy ước |
|---|---|
| Access token | JWT HS256, hạn **15 phút**, payload `sub`, `role`, `iat`, `exp`. Trả trong body (`accessToken`); gửi lại bằng header `Authorization: Bearer <token>`. Frontend giữ trong bộ nhớ, không lưu `localStorage` |
| Refresh token | Chuỗi ngẫu nhiên 32 byte, DB chỉ lưu hash. **Không trả trong body**, chỉ nằm trong cookie (xem OQ-02) |
| Cookie | `__Secure-refresh=<token>; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=604800`, không đặt `Domain` (chỉ gửi về `api.<domain>`). Đặt khi đăng ký, đăng nhập, refresh; xoá (`Max-Age=0`) khi đăng xuất hoặc refresh thất bại |
| Gọi API có cookie | Frontend gọi `fetch(..., { credentials: 'include' })`. Web và API cùng *site* nên cookie `SameSite=Lax` được gửi (ADR-010) |
| CORS | Chỉ cho đúng origin frontend, `Access-Control-Allow-Credentials: true`. `Access-Control-Expose-Headers: x-request-id, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset` để frontend đọc được các header ở 1.6, 1.8 (xem OQ-26) |
| Chống CSRF | Các endpoint đọc cookie (`/auth/refresh`, `/auth/logout`, `/auth/password`) kiểm tra header `Origin`: không có hoặc không nằm trong danh sách cho phép → `403 ORIGIN_NOT_ALLOWED` (NFR-10, xem OQ-05) |
| Guard | JWT guard global; endpoint công khai đánh dấu `@Public`. Thiếu, sai hoặc hết hạn token → `401 UNAUTHENTICATED`; đúng token sai vai trò → `403 FORBIDDEN` (AUTH-05 AC1) |
| Quyền sở hữu | Kiểm tra trong service bằng điều kiện ngay trong câu query (`owner_id`, `candidate_id`, `company_id`). Không thuộc người gọi → **`404`** với mã `*_NOT_FOUND` như khi không tồn tại (AUTH-05 AC2) |
| Xác thực tuỳ chọn | Một số endpoint `@Public` trả thêm thông tin khi có token (ví dụ `GET /jobs/:id`). Có header `Authorization` nhưng token sai/hết hạn → vẫn `401` để frontend refresh rồi gọi lại (xem OQ-24) |

Frontend xử lý `401`: gọi `POST /auth/refresh` **một lần**, thành công thì gọi lại request cũ; thất bại thì chuyển về trang đăng nhập.

### 1.3. Quy ước JSON

| Mục | Quy ước | Lý do |
|---|---|---|
| Tên field | **camelCase** (`fullName`, `aiStatus`, `matchScore`) | Khớp quy ước TypeScript ở cả backend và client orval; `match_result` trong erd.md đã dùng camelCase. DB vẫn `snake_case`, Prisma map bằng `@map` (erd.md mục 3) |
| Enum | Giữ nguyên giá trị UPPER_SNAKE_CASE trong erd.md mục 2 (`OPEN`, `SHORTLISTED`, `S_11_50`...) | Không cần bảng chuyển đổi |
| ID | UUID v7 dạng chuỗi (`"0193a5c2-7f1e-7c3a-9d2b-4e5f6a7b8c9d"`). Path param `:id` không phải UUID → `400 VALIDATION_ERROR` | erd.md mục 3 |
| Thời điểm | ISO 8601 UTC có `Z`, độ chính xác mili giây: `"2026-12-07T09:10:00.000Z"`. Frontend hiển thị theo `Asia/Ho_Chi_Minh` | architecture mục 7 |
| Ngày nghiệp vụ | `deadline` là **ngày theo giờ Việt Nam**, dạng `"YYYY-MM-DD"`, không có giờ (BR-08, erd.md `jobs.deadline`) | Hạn nộp là hết ngày đó theo giờ Việt Nam |
| Tiền | Số nguyên, đơn vị theo `currency` (MVP chỉ `VND`, xem OQ-20). Giao diện nhập "triệu" thì frontend nhân 1.000.000 | |
| Giá trị rỗng | Field luôn có mặt; không có giá trị thì `null` (không bỏ field). Mảng rỗng là `[]` | Kiểu sinh ra ở client ổn định |
| Field không biết | Body có field không khai báo → `400 VALIDATION_ERROR` (schema Zod `.strict()`) | Bắt lỗi gõ sai tên field sớm |
| Chuỗi | Cắt khoảng trắng đầu/cuối trước khi validate. Độ dài tính theo ký tự | |

Field cố định **không bao giờ** có trong response: `passwordHash`, token gốc hay hash của refresh token và link chia sẻ, `rawText` của CV, `embedding`, `embeddingHash`, `fileKey`.

### 1.4. Phân trang, sắp xếp, lọc

- Danh sách phân trang nhận `?page=1&pageSize=20`: `page` ≥ 1 (mặc định 1), `pageSize` 1–100 (mặc định 20). Ngoài khoảng → `400 VALIDATION_ERROR`. `page` vượt số trang → `data: []`.
- Response danh sách phân trang:

```json
{ "data": [ ... ], "meta": { "page": 1, "pageSize": 20, "total": 128 } }
```

- Danh sách ngắn có giới hạn cứng **không phân trang**, trả `{ "data": [ ... ] }`: `GET /cvs` (≤ 5), `GET /search/jobs/match-my-cv` (20), `GET /jobs/:jobId/shortlist-shares`, `GET /shared/shortlists/:token` (xem OQ-25).
- **Không có tham số sắp xếp/lọc chung.** Mỗi endpoint chỉ nhận đúng tham số mà story hoặc wireframe cần, ghi ở phần chi tiết. Tham số không khai báo → `400 VALIDATION_ERROR`.

### 1.5. Định dạng lỗi

Theo architecture mục 6, thêm một field tuỳ chọn `meta` (OQ-07, đã chốt 07/12/2026):

```json
{
  "statusCode": 422,
  "code": "JOB_NOT_OPEN",
  "message": "Tin tuyển dụng không còn nhận hồ sơ",
  "details": [{ "field": "deadline", "message": "..." }],
  "requestId": "01JEX4Q8M3Z7...",
  "meta": { "currentStatus": "CLOSED" }
}
```

- `code`: UPPER_SNAKE_CASE, ổn định, frontend dựa vào đây để hiển thị; danh mục ở [mục 2](#2-danh-mục-mã-lỗi).
- `message`: tiếng Việt, đọc được cho người dùng, không lộ chi tiết nội bộ (stack, SQL, lỗi LLM).
- `details`: có phần tử khi lỗi gắn với trường cụ thể (`VALIDATION_ERROR`); các lỗi khác là `[]`. `field` là đường dẫn trong body/query (`requiredSkills.2`, `salaryMin`).
- `meta`: dữ liệu máy đọc kèm theo lỗi, chỉ có ở các mã ghi rõ trong danh mục (mục 2); các lỗi khác không có field này. Hiện chỉ dùng `meta.currentStatus` cho `INVALID_STATUS_TRANSITION`: trạng thái hiện tại (enum `job_status` hoặc `application_status`) để frontend biết trạng thái mới mà không cần tải lại (APP-03 AC2, UC-17 E3).
- `requestId`: trùng header `x-request-id`.

Mã HTTP dùng theo architecture mục 6: `400` input sai, `401` chưa xác thực, `403` sai vai trò hoặc tài khoản bị khoá, `404` không có hoặc không có quyền xem, `409` trùng, `413` quá lớn, `422` vi phạm quy tắc nghiệp vụ, `429` vượt giới hạn, `500` lỗi không lường trước.

### 1.6. Header `x-request-id`

- Request có header `x-request-id` (≤ 128 ký tự, chỉ `[A-Za-z0-9._-]`) thì dùng lại; không có hoặc sai định dạng thì API tự sinh (ULID).
- Mọi response (kể cả lỗi) có header `x-request-id`; body lỗi có `requestId` cùng giá trị. Log pino gắn `requestId` (architecture mục 7, NFR-12).

### 1.7. Upload multipart

Chỉ một endpoint nhận file: `POST /cvs` (CV-01, APP-01 AC5).

| Mục | Quy ước |
|---|---|
| Content-Type | `multipart/form-data`, đúng **một** phần file tên `file`; không có trường nào khác |
| Kích thước | ≤ 5 MB (5 × 1024 × 1024 byte). Lớn hơn → `413 FILE_TOO_LARGE`. Giới hạn đặt ở tầng parser multipart để không đọc hết file quá lớn vào bộ nhớ (architecture mục 7) |
| Loại file | Kiểm tra **magic bytes** `%PDF-` ở đầu file, không tin đuôi file hay `Content-Type` của phần file. Sai → `400 INVALID_FILE_TYPE` (CV-01 AC1) |
| Tên file | Giữ tên gốc để hiển thị (`fileName`), bỏ ký tự điều khiển và đường dẫn, tối đa 255 ký tự. Key lưu trữ do server đặt (`cvs/{candidate_id}/{cv_id}.pdf`) |
| Body JSON | Các endpoint khác giới hạn body JSON 1 MB → `413 PAYLOAD_TOO_LARGE` |

### 1.8. Rate limit

Số liệu lấy đúng từ architecture mục 7 và NFR-09.

| Giới hạn | Phạm vi | Cách đếm | Vượt thì |
|---|---|---|---|
| Chung | 100 request/phút/IP, mọi endpoint trừ `/health*` | `@nestjs/throttler` lưu Redis | `429 RATE_LIMITED` |
| Đăng nhập sai | 5 lần sai/15 phút theo IP + email; đăng nhập đúng thì xoá bộ đếm | Bộ đếm Redis | `429 TOO_MANY_LOGIN_ATTEMPTS` tới hết cửa sổ (AUTH-02 AC4) |
| Khách tìm theo mô tả | 20 lần/giờ/IP | Bộ đếm Redis | **Không** `429`: trả kết quả từ khoá kèm `fallback: true` (AI-03 AC0) |
| Người đăng nhập tìm theo mô tả | 20 câu khác nhau/giờ/người dùng; lặp lại câu cũ hoặc sang trang không tính | Tập hợp Redis | Như khách: từ khoá kèm `fallback: true`. Bảo vệ hạn mức LLM ngày dùng chung (NFR-17) |
| Parse lại CV | 3 lần/CV/ngày | Bộ đếm Redis | `429 REPARSE_LIMIT_REACHED` (AI-01 AC4) |
| Chấm lại một đơn | 3 lần/đơn/ngày | Bộ đếm Redis | `429 RESCORE_LIMIT_REACHED` (AI-02 AC3) |
| Chấm lại tất cả | 1 lần/tin/ngày | Bộ đếm Redis | `429 RESCORE_ALL_LIMIT_REACHED` (JOB-03 AC6) |
| Gợi ý sửa CV | 10 lần/ứng viên/ngày | Bộ đếm Redis | `429 SUGGESTION_LIMIT_REACHED` (AI-04 AC2) |

- "Ngày" tính theo giờ Việt Nam (BR-08): bộ đếm hết hạn lúc 00:00 `Asia/Ho_Chi_Minh`.
- Header: giới hạn chung trả `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset` trên mọi response không bị chặn. Đã kiểm tra với `@nestjs/throttler` 6.8.0 ở S0-07: đây là tên khi throttler **không đặt tên** (throttler có tên thêm hậu tố `-<tên>`), và phản hồi `429` của throttler chỉ có `Retry-After`, không có ba header trên. Mọi phản hồi `429` (chung hoặc nghiệp vụ) có `Retry-After` (giây tới khi được gọi lại).
- Polling trạng thái AI mỗi 2–3 giây (ADR-007) tốn khoảng 20–30 request/phút cho một màn hình, nằm trong giới hạn chung (xem OQ-30).

### 1.9. Tác vụ bất đồng bộ

Theo ADR-003 và requirements mục 3.5: request không chờ LLM sinh văn bản.

| Loại | Mã trả | Ví dụ |
|---|---|---|
| Tạo **bản ghi mới** kèm tác vụ AI chạy nền | `201 Created`, body là bản ghi với `aiStatus: "PENDING"` | Upload CV, nộp đơn, xin gợi ý sửa CV |
| Chỉ đẩy lại tác vụ AI cho **bản ghi đã có** | `202 Accepted`, body `{ "id", "aiStatus": "PENDING" }` hoặc số đơn được xếp hàng | Parse lại CV, chấm lại một đơn, chấm lại tất cả |

- Client theo dõi bằng **polling** `GET` bản ghi mỗi 2–3 giây tới khi `aiStatus` là `DONE` hoặc `FAILED` (ADR-007). `PENDING` và `PROCESSING` hiển thị như nhau ("Đang phân tích", Q7).
- Khi `aiStatus = FAILED`, response có `aiError: { code, message }`. `code` là **mã lỗi AI** (mục 2.2), khác mã lỗi HTTP; `message` là lý do ngắn tiếng Việt (requirements mục 3.5).
- Hết giới hạn LLM trong ngày (NFR-17) không sinh lỗi HTTP: bản ghi giữ `PENDING` và chạy lại ngày hôm sau.

## 2. Danh mục mã lỗi

### 2.1. Mã lỗi HTTP

| `code` | HTTP | Ý nghĩa | Endpoint dùng | Liên quan |
|---|---|---|---|---|
| `VALIDATION_ERROR` | 400 | Body, query hoặc path param sai schema; `details` theo từng trường | Mọi endpoint có input | NFR-07, AUTH-01 AC1, JOB-02 AC2–AC4 |
| `INVALID_FILE_TYPE` | 400 | File không phải PDF (magic bytes) | `POST /cvs` | CV-01 AC1 |
| `UNAUTHENTICATED` | 401 | Thiếu, sai hoặc hết hạn access token | Mọi endpoint không `@Public`; endpoint xác thực tuỳ chọn khi token sai | AUTH-05 AC1 |
| `INVALID_CREDENTIALS` | 401 | Sai email hoặc mật khẩu (một thông báo chung) | `POST /auth/login` | AUTH-02 AC2 |
| `REFRESH_TOKEN_INVALID` | 401 | Không có cookie, token không tồn tại, hết hạn, đã thu hồi, hoặc đã bị thay (dùng lại) | `POST /auth/refresh`, `POST /auth/password` | AUTH-03 AC2, AUTH-04 AC1 |
| `FORBIDDEN` | 403 | Đúng token nhưng sai vai trò | Mọi endpoint có `@Roles` | AUTH-05 AC1 |
| `ACCOUNT_LOCKED` | 403 | Tài khoản `LOCKED` | `POST /auth/login`, `POST /auth/refresh` | AUTH-02 AC3, ADMIN-01 |
| `ORIGIN_NOT_ALLOWED` | 403 | Endpoint đọc cookie nhận `Origin` thiếu hoặc không được phép | `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/password` | NFR-10 |
| `NOT_FOUND` | 404 | Route không tồn tại | Mọi path không khai báo | — |
| `USER_NOT_FOUND` | 404 | Người dùng không tồn tại | `POST /admin/users/:id/lock`, `/unlock` | ADMIN-01 |
| `COMPANY_NOT_FOUND` | 404 | Recruiter chưa có company | `GET /me/company`, `PATCH /me/company` | JOB-01 |
| `JOB_NOT_FOUND` | 404 | Tin không tồn tại, đã xoá, không thuộc company của người gọi, hoặc (với người xem công khai) đang `DRAFT`/bị ẩn | Các endpoint có `:id`/`:jobId` của tin; `POST /cv-suggestions` | AUTH-05 AC2, JOB-06, ADMIN-02 |
| `CV_NOT_FOUND` | 404 | CV không tồn tại, không thuộc người gọi, hoặc đã ẩn | `/cvs/:id*`, `POST /jobs/:jobId/applications`, `POST /cv-suggestions`, `GET /search/jobs/match-my-cv` | AUTH-05 AC2, UC-11 E3 |
| `APPLICATION_NOT_FOUND` | 404 | Đơn không tồn tại hoặc không thuộc người gọi (ứng viên nộp / company của recruiter) | `/applications/:id*` | AUTH-05 AC2 |
| `SUGGESTION_NOT_FOUND` | 404 | Gợi ý không tồn tại hoặc không thuộc người gọi | `GET /cv-suggestions/:id` | AI-04 AC3 |
| `SHARE_NOT_FOUND` | 404 | Link chia sẻ không tồn tại, hết hạn, đã thu hồi, hoặc không thuộc người gọi | `POST /shortlist-shares/:id/revoke`, `GET /shared/shortlists/:token` | APP-07 AC3 |
| `EMAIL_ALREADY_EXISTS` | 409 | Email đã đăng ký (không phân biệt hoa thường) | `POST /auth/register` | AUTH-01 AC2, BR-01 |
| `COMPANY_ALREADY_EXISTS` | 409 | Recruiter đã có company | `POST /me/company` | BR-02, JOB-01 AC1 |
| `ALREADY_APPLIED` | 409 | Đã có đơn cho tin này (kể cả đơn đã rút) | `POST /jobs/:jobId/applications` | APP-01 AC1, APP-03 AC3, BR-03 |
| `FILE_TOO_LARGE` | 413 | File > 5 MB | `POST /cvs` | CV-01 AC1 |
| `PAYLOAD_TOO_LARGE` | 413 | Body JSON > 1 MB | Mọi endpoint nhận JSON | architecture mục 7 |
| `CURRENT_PASSWORD_INCORRECT` | 422 | Mật khẩu cũ không đúng khi đổi mật khẩu | `POST /auth/password` | AUTH-06 AC1 |
| `COMPANY_REQUIRED` | 422 | Recruiter chưa có company mà tạo tin | `POST /jobs` | JOB-01 AC1 |
| `JOB_NOT_OPEN` | 422 | Tin `CLOSED` hoặc `OPEN` nhưng quá hạn | `POST /jobs/:jobId/applications`, `POST /cv-suggestions` | APP-01 AC2, JOB-03 AC1–AC2 |
| `JOB_DEADLINE_PASSED` | 422 | Đăng hoặc mở lại tin khi `deadline` < hôm nay (giờ Việt Nam) | `POST /jobs/:id/publish`, `POST /jobs/:id/reopen` | JOB-03 AC4–AC5, BR-04, BR-08 |
| `JOB_MODIFIED` | 409 | Tin vừa được request khác thay đổi trong lúc đang sửa | `PATCH /jobs/:id` | JOB-03 |
| `JOB_HAS_APPLICATIONS` | 422 | Xoá tin đã có đơn | `DELETE /jobs/:id` | JOB-03 AC3 |
| `INVALID_STATUS_TRANSITION` | 422 | Bước chuyển trạng thái tin hoặc đơn không có trong bảng chuyển; `meta.currentStatus` là trạng thái hiện tại | `POST /jobs/:id/publish`, `/close`, `/reopen`; `POST /applications/:id/withdraw`; `PATCH /applications/:id/status` | BR-04, BR-05, APP-03 AC2, APP-05 AC2, UC-17 E2–E3 |
| `CV_LIMIT_REACHED` | 422 | Đã có 5 CV chưa ẩn | `POST /cvs` | CV-01 AC2 |
| `CV_NOT_REPARSABLE` | 422 | CV không ở `FAILED`, hoặc lỗi là PDF ảnh scan | `POST /cvs/:id/reparse` | AI-01 AC2, AC4 |
| `CV_NOT_PARSED` | 422 | Tác vụ cần CV đã parse xong (`DONE`) nhưng CV chưa xong hoặc lỗi | `POST /cv-suggestions`, `GET /search/jobs/match-my-cv` | AI-04, AI-03 AC3, UC-06 E3 |
| `DEFAULT_CV_REQUIRED` | 422 | Ứng viên chưa có CV mặc định và không truyền `cvId` | `GET /search/jobs/match-my-cv` | AI-03 AC3, UC-06 E3 |
| `AI_TASK_IN_PROGRESS` | 422 | Chấm lại khi đơn đang `PENDING`/`PROCESSING` | `POST /applications/:id/rescore` | AI-02 AC3 |
| `CANNOT_LOCK_ADMIN` | 422 | Khoá tài khoản `ADMIN` (xem OQ-23) | `POST /admin/users/:id/lock` | ADMIN-01 |
| `RATE_LIMITED` | 429 | Vượt giới hạn chung 100 request/phút/IP | Mọi endpoint trừ `/health*` | NFR-09 |
| `TOO_MANY_LOGIN_ATTEMPTS` | 429 | Quá 5 lần sai/15 phút theo IP + email | `POST /auth/login` | AUTH-02 AC4 |
| `REPARSE_LIMIT_REACHED` | 429 | Quá 3 lần parse lại/CV/ngày | `POST /cvs/:id/reparse` | AI-01 AC4 |
| `RESCORE_LIMIT_REACHED` | 429 | Quá 3 lần chấm lại/đơn/ngày | `POST /applications/:id/rescore` | AI-02 AC3 |
| `RESCORE_ALL_LIMIT_REACHED` | 429 | Đã chấm lại tất cả cho tin này hôm nay | `POST /jobs/:jobId/applications/rescore` | JOB-03 AC6 |
| `SUGGESTION_LIMIT_REACHED` | 429 | Quá 10 lần gợi ý/ứng viên/ngày | `POST /cv-suggestions` | AI-04 AC2 |
| `INTERNAL_ERROR` | 500 | Lỗi không lường trước; chi tiết chỉ có trong log theo `requestId` | Mọi endpoint | NFR-04 |

`/health/ready` trả `503` theo định dạng của `@nestjs/terminus`, không theo định dạng lỗi ở 1.5 (mục 3.10).

### 2.2. Mã lỗi AI (`aiError.code`)

Không phải lỗi HTTP: là lý do một tác vụ nền kết thúc `FAILED`, trả trong field `aiError` của CV, đơn hoặc gợi ý (mục 1.9). Mã lưu ở cột mới `ai_error_code`; câu `message` lưu ở cột `ai_error` như erd.md hiện có (OQ-15, đã chốt).

| `aiError.code` | `message` | Dùng cho | Cho phép thử lại | Liên quan |
|---|---|---|---|---|
| `AI_CV_NO_TEXT` | "Không đọc được nội dung CV" | CV | Không (`CV_NOT_REPARSABLE`) | AI-01 AC2 |
| `AI_FAILED` | "Phân tích chưa thành công, vui lòng thử lại" | CV, đơn, gợi ý | Có, theo giới hạn | requirements mục 3.5, AI-01 AC4, AI-02 AC3 |
| `AI_CV_NOT_PARSED` | "CV chưa phân tích được" | Đơn (CV lỗi hoặc chờ CV quá 15 phút) | Có; tự chấm lại khi CV parse lại thành công | AI-02 AC2, AI-01 AC4 |

## 3. Endpoint theo module

Lỗi chung không lặp lại ở từng endpoint: `413 PAYLOAD_TOO_LARGE` (body JSON > 1 MB), `429 RATE_LIMITED` (giới hạn chung), `500 INTERNAL_ERROR`; path không khai báo trả `404 NOT_FOUND`. Endpoint có `@Roles` còn có `401 UNAUTHENTICATED` và `403 FORBIDDEN`, được ghi tắt là `401`, `403`.

Cột **Rate limit riêng** chỉ ghi giới hạn nghiệp vụ; mọi endpoint (trừ health) đều chịu giới hạn chung 100/phút/IP. Cột **Sprint** là task trong plan.md.

### 3.1. auth

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| POST | `/auth/register` | `@Public` | AUTH-01 | — | S1-03 |
| POST | `/auth/login` | `@Public` | AUTH-02 | 5 lần sai/15 phút/IP + email | S1-04, S1-05 |
| POST | `/auth/refresh` | `@Public` (cookie) | AUTH-03 | — | S1-06 |
| POST | `/auth/logout` | `@Public` (cookie) | AUTH-04 | — | S1-07 |
| POST | `/auth/password` | Mọi vai trò (+ cookie) | AUTH-06 | — | S8-05 |

Kiểu dùng chung:

```ts
type User = {
  id: string;
  email: string;
  role: 'CANDIDATE' | 'RECRUITER' | 'ADMIN';
  status: 'ACTIVE' | 'LOCKED';
  fullName: string;
  phone: string | null;
  createdAt: string;
};

type AuthResponse = {
  accessToken: string;
  expiresIn: number; // giây, 900
  user: User;
};
```

#### POST /auth/register

Tạo tài khoản ứng viên hoặc nhà tuyển dụng, đăng nhập luôn (AUTH-01 AC5).

```ts
type RegisterBody = {
  email: string;      // định dạng email, ≤ 254 ký tự; lưu citext (so sánh không phân biệt hoa thường)
  password: string;   // 8–72 ký tự, có ít nhất 1 chữ cái và 1 chữ số
  fullName: string;   // 2–100 ký tự
  role: 'CANDIDATE' | 'RECRUITER'; // ADMIN không có trong schema → 400 (AUTH-01 AC3)
};
```

- `201` `AuthResponse` + `Set-Cookie: __Secure-refresh=...` (1.2).
- Lỗi: `400 VALIDATION_ERROR` (lỗi theo từng trường, AUTH-01 AC1; gồm cả `role = ADMIN`), `409 EMAIL_ALREADY_EXISTS`.
- Mật khẩu hash argon2id, không bao giờ có trong response (AUTH-01 AC4). Giới hạn 72 ký tự để chặn input quá dài, không phải giới hạn của argon2.

#### POST /auth/login

```ts
type LoginBody = { email: string; password: string }; // chỉ kiểm tra có mặt và độ dài tối đa
```

- `200` `AuthResponse` + `Set-Cookie`. Tạo family refresh token mới.
- Thứ tự kiểm tra: (1) bộ đếm sai của IP + email đã đạt 5 → `429 TOO_MANY_LOGIN_ATTEMPTS` kể cả khi mật khẩu đúng (AUTH-02 AC4); (2) email không tồn tại hoặc sai mật khẩu → tăng bộ đếm, `401 INVALID_CREDENTIALS` cùng một thông báo (AUTH-02 AC2); (3) đúng mật khẩu nhưng `LOCKED` → `403 ACCOUNT_LOCKED` (AUTH-02 AC3, xem OQ-03); (4) thành công → xoá bộ đếm.
- Email không tồn tại vẫn chạy verify argon2 với hash giả để thời gian phản hồi như nhau.

#### POST /auth/refresh

Không có body. Đọc cookie `__Secure-refresh`, kiểm tra `Origin`.

- `200` `AuthResponse` + `Set-Cookie` mới (rotation: token cũ bị thu hồi, token mới cùng family — AUTH-03 AC1).
- Token đã bị thay mà bị dùng lại → thu hồi **mọi** refresh token của người dùng (OQ-01, đã chốt) và `401 REFRESH_TOKEN_INVALID` + xoá cookie (AUTH-03 AC2).
- Lỗi: `401 REFRESH_TOKEN_INVALID` (không có cookie, không tồn tại, hết hạn, đã thu hồi; mọi trường hợp xoá cookie), `403 ACCOUNT_LOCKED`, `403 ORIGIN_NOT_ALLOWED`.
- Dùng cả khi tải lại trang: frontend gọi refresh để lấy access token mới (architecture 5.4).

#### POST /auth/logout

Không có body, không cần access token (để đăng xuất được cả khi access token đã hết hạn). Kiểm tra `Origin`.

- `204`, luôn xoá cookie. Có cookie hợp lệ thì thu hồi refresh token đó (AUTH-04 AC1); không có cookie hoặc token không hợp lệ vẫn `204` (idempotent).
- Lỗi: `403 ORIGIN_NOT_ALLOWED`.
- Access token hiện tại vẫn hợp lệ tới khi hết hạn (≤ 15 phút); frontend xoá nó khỏi bộ nhớ.

#### POST /auth/password

Đổi mật khẩu (AUTH-06 AC1). Đặt dưới `/auth` để cookie refresh được gửi kèm, nhờ vậy biết phiên hiện tại để giữ lại (xem OQ-06).

```ts
type ChangePasswordBody = {
  currentPassword: string;
  newPassword: string; // cùng quy tắc với đăng ký; khác currentPassword
};
```

- `204`. Thu hồi mọi refresh token của người dùng **trừ** token trong cookie hiện tại; ghi `audit_logs` (`user.password_change`, erd.md `audit_logs`).
- Lỗi: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `401 REFRESH_TOKEN_INVALID` (không có cookie hợp lệ), `403 ORIGIN_NOT_ALLOWED`, `422 CURRENT_PASSWORD_INCORRECT`.

### 3.2. users

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| GET | `/me` | Mọi vai trò | AUTH-05 | — | S1-08 |
| PATCH | `/me` | Mọi vai trò | AUTH-06 | — | S8-05 |

- `GET /me` → `200 User`. Frontend dùng để dựng menu theo vai trò (AUTH-05, wireframes mục 1).
- `PATCH /me` sửa hồ sơ (AUTH-06). Body `{ fullName?: string /* 2–100 */; phone?: string | null /* 8–20 ký tự: chữ số, khoảng trắng, dấu +, xem OQ-31 */ }`, ít nhất một trường. `200 User`. Không sửa được `email`, `role` (BR-01), `status`.
- Lỗi: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`.

### 3.3. companies

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| GET | `/me/company` | RECRUITER | JOB-01 | — | S2-02 |
| POST | `/me/company` | RECRUITER | JOB-01 | — | S2-02 |
| PATCH | `/me/company` | RECRUITER | JOB-01 | — | S2-02 |

```ts
type Company = {
  id: string;
  name: string;               // 2–150 ký tự (tạm, xem OQ-21)
  description: string | null; // ≤ 5.000 ký tự (tạm)
  website: string | null;     // URL http/https, ≤ 255 ký tự
  address: string | null;     // ≤ 255 ký tự
  size: 'S_1_10' | 'S_11_50' | 'S_51_200' | 'S_201_1000' | 'S_1000_PLUS' | null;
  createdAt: string;
  updatedAt: string;
};
```

- `GET` → `200 Company`; chưa có → `404 COMPANY_NOT_FOUND` (frontend dùng để chuyển tới W09 sau đăng nhập, wireframes mục 2.2).
- `POST` body: các trường của `Company` trừ `id`, `createdAt`, `updatedAt`; `name` bắt buộc. → `201 Company`. Đã có → `409 COMPANY_ALREADY_EXISTS` (BR-02).
- `PATCH` body: một phần các trường đó. → `200 Company`; chưa có → `404 COMPANY_NOT_FOUND`.
- Lỗi chung: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`.
- Không có endpoint xem company công khai: thông tin công ty nằm trong chi tiết tin (JOB-06, W02).

### 3.4. jobs

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| POST | `/jobs` | RECRUITER | JOB-02 | — | S2-03 |
| PATCH | `/jobs/:id` | RECRUITER | JOB-03 | — | S2-03 |
| POST | `/jobs/:id/publish` | RECRUITER | JOB-03 | — | S2-04 |
| POST | `/jobs/:id/close` | RECRUITER | JOB-03 | — | S2-04 |
| POST | `/jobs/:id/reopen` | RECRUITER | JOB-03 AC5 | — | S2-04 |
| DELETE | `/jobs/:id` | RECRUITER | JOB-03 AC3 | — | S2-04 |
| GET | `/me/jobs` | RECRUITER | JOB-04 | — | S4-07 |
| GET | `/me/jobs/:id` | RECRUITER | JOB-03, JOB-03 AC6 | — | S2-03 (số đếm ở S4-07) |
| GET | `/jobs/:id` | `@Public` (xác thực tuỳ chọn) | JOB-06 | — | S2-05 |

Tìm việc (JOB-05) nằm ở module `search` (mục 3.5), theo architecture mục 3.1.

Kiểu dùng chung:

```ts
type JobContent = {
  title: string;               // 5–150 ký tự (JOB-02 AC3)
  description: string;         // 1–10.000 ký tự (JOB-02 AC3)
  requirements: string;        // 1–10.000 ký tự (W11 đánh dấu bắt buộc; giới hạn tạm theo description)
  requiredSkills: string[];    // 1–15 phần tử, mỗi phần tử 1–50 ký tự; lưu chữ thường, bỏ trùng (JOB-02 AC4)
  niceToHaveSkills: string[];  // 0–15 phần tử; không trùng requiredSkills (so sánh sau khi chuẩn hoá)
  location: string;            // 2–100 ký tự
  workMode: 'ONSITE' | 'HYBRID' | 'REMOTE';
  level: 'INTERN' | 'FRESHER' | 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'LEAD';
  salaryMin: number | null;    // số nguyên 0–2.147.483.647
  salaryMax: number | null;    // ≤ 2.147.483.647, ≥ salaryMin khi cả hai có giá trị (JOB-02 AC2)
  currency: 'VND';             // mặc định VND (xem OQ-20)
  deadline: string;            // YYYY-MM-DD, ≥ hôm nay theo giờ Việt Nam (xem OQ-10)
};

type RecruiterJob = JobContent & {
  id: string;
  status: 'DRAFT' | 'OPEN' | 'CLOSED';
  isExpired: boolean;          // status = OPEN và deadline < hôm nay (JOB-04 AC2)
  hiddenAt: string | null;     // admin gỡ tin (JOB-04 AC2, ADMIN-02)
  hiddenReason: string | null;
  publishedAt: string | null;
  applicationCount: number;    // tổng số đơn (JOB-04 AC1)
  newApplicationCount: number; // số đơn SUBMITTED (JOB-04 AC1, Q9)
  createdAt: string;
  updatedAt: string;
};
```

#### POST /jobs · PATCH /jobs/:id

- `POST /jobs` body `JobContent` (đủ trường, trừ `salaryMin`, `salaryMax` có thể `null`, `niceToHaveSkills` mặc định `[]`, `currency` mặc định `VND`). Tin mới ở `DRAFT` (JOB-02 AC1). → `201 RecruiterJob`. Chưa có company → `422 COMPANY_REQUIRED`.
- `PATCH /jobs/:id` body: một phần `JobContent`. Sửa được ở mọi trạng thái (kể cả `CLOSED`, để gia hạn trước khi mở lại — JOB-03 AC5). Kiểm tra lại toàn bộ ràng buộc trên **kết quả sau khi ghép** với dữ liệu cũ; `deadline` chỉ bị kiểm tra "≥ hôm nay" khi có trong body (sửa mô tả của tin đã quá hạn không bị chặn vì hạn cũ). → `200 RecruiterJob` (kèm `scoredApplicationCount` như `GET /me/jobs/:id`, để frontend đề nghị "Chấm lại tất cả" sau khi lưu — JOB-03 AC6).
- Việc đi kèm: tin `OPEN` đổi nội dung dùng để embed → đẩy job `job-embed` (AI-03 AC1); đơn đã chấm **không** tự chấm lại (business-analysis 5.1).
- Lỗi: `400 VALIDATION_ERROR` (độ dài, lương, hạn nộp, kỹ năng — hiện cạnh từng ô trên W11), `401`, `403 FORBIDDEN`, `404 JOB_NOT_FOUND` (PATCH: tin không thuộc company hoặc đã xoá), `409 JOB_MODIFIED` (PATCH: tin đổi giữa lúc đọc và ghi; client tải lại rồi gửi lại).

#### POST /jobs/:id/publish · /close · /reopen

Không có body. → `200 RecruiterJob`. Bảng chuyển theo BR-04 và business-analysis 5.1:

| Endpoint | Từ | Sang | Điều kiện | Việc đi kèm |
|---|---|---|---|---|
| `publish` | `DRAFT` | `OPEN` | `deadline` ≥ hôm nay, nếu không → `422 JOB_DEADLINE_PASSED` | Ghi `publishedAt` lần đầu; đẩy `job-embed` |
| `close` | `OPEN` | `CLOSED` | | Ngừng nhận đơn; đơn cũ giữ nguyên (JOB-03 AC1) |
| `reopen` | `CLOSED` | `OPEN` | `deadline` ≥ hôm nay, nếu không → `422 JOB_DEADLINE_PASSED` (gia hạn bằng PATCH trước) | Không đổi `publishedAt` (erd.md); đẩy `job-embed` nếu nội dung đã đổi khi đóng |

- Gọi từ trạng thái khác → `422 INVALID_STATUS_TRANSITION`, `meta.currentStatus` là trạng thái hiện tại. Không có bước nào về `DRAFT` (BR-04).
- Tin bị admin ẩn vẫn đổi trạng thái được nhưng vẫn ẩn với ứng viên tới khi admin bỏ ẩn.
- Lỗi khác: `401`, `403 FORBIDDEN`, `404 JOB_NOT_FOUND`.

#### DELETE /jobs/:id

Xoá mềm (ghi `deleted_at`, JOB-03 AC3). → `204`. Tin đã có ít nhất một đơn → `422 JOB_HAS_APPLICATIONS` (chỉ được đóng). Lỗi khác: `401`, `403`, `404 JOB_NOT_FOUND`.

#### GET /me/jobs

Danh sách "Tin của tôi" (JOB-04, W10).

- Query: `page`, `pageSize`, `status?: 'DRAFT' | 'OPEN' | 'CLOSED'` (tab trên W10). Không có `status` → mọi trạng thái.
- Sắp xếp cố định: `updatedAt` giảm dần.
- `200 { data: RecruiterJob[], meta }`. Không gồm tin đã xoá mềm.
- Quyền: chỉ tin của company người gọi; chưa có company → danh sách rỗng.

#### GET /me/jobs/:id

Chi tiết tin cho recruiter (W11 khi sửa, tiêu đề W12).

- `200 RecruiterJob & { scoredApplicationCount: number }`: `scoredApplicationCount` là số đơn `aiStatus = DONE`, dùng cho cảnh báo "Tin đã có N đơn được chấm theo nội dung cũ" trên W11 (JOB-03 AC6).
- Lỗi: `401`, `403`, `404 JOB_NOT_FOUND` (không thuộc company hoặc đã xoá).

#### GET /jobs/:id

Chi tiết tin công khai (JOB-06, W02). Khách xem được (JOB-06 AC1).

```ts
type PublicJobDetail = JobContent & {
  id: string;
  status: 'OPEN' | 'CLOSED';
  publishedAt: string;
  isAcceptingApplications: boolean; // OPEN và còn hạn (JOB-03 AC2, AC4)
  company: {
    id: string; name: string; description: string | null;
    website: string | null; address: string | null; size: Company['size'];
  };
  viewerHasApplied: boolean | null; // chỉ ứng viên đã đăng nhập; khách và vai trò khác: null
};
```

- `200 PublicJobDetail`. Tin `CLOSED` hoặc quá hạn vẫn trả về với `isAcceptingApplications: false` để W02 hiện "Tin đã ngừng nhận hồ sơ".
- `404 JOB_NOT_FOUND`: tin `DRAFT`, bị ẩn (`hiddenAt`), đã xoá, hoặc không tồn tại (W02: "Tin bị xoá hoặc ẩn → trang 404"). Áp dụng cả với recruiter chủ tin (recruiter dùng `GET /me/jobs/:id`).
- `viewerHasApplied` đổi nút "Ứng tuyển" thành "Đã ứng tuyển ▸" (W02). Có header `Authorization` nhưng token không hợp lệ → `401 UNAUTHENTICATED` (1.2).

### 3.5. search

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| GET | `/search/jobs` | `@Public` (xác thực tuỳ chọn) | JOB-05, AI-03 | Khách, `mode=semantic`: 20 lần/giờ/IP, vượt thì về từ khoá | S2-05 (từ khoá), S6-06, S7-01 (ngữ nghĩa) |
| GET | `/search/jobs/match-my-cv` | CANDIDATE | AI-03 AC3 | — | S7-02 |

Kiểu dùng chung:

```ts
type JobCard = {
  id: string;
  title: string;
  company: { id: string; name: string };
  location: string;
  workMode: 'ONSITE' | 'HYBRID' | 'REMOTE';
  level: 'INTERN' | 'FRESHER' | 'JUNIOR' | 'MIDDLE' | 'SENIOR' | 'LEAD';
  salaryMin: number | null;
  salaryMax: number | null;
  currency: 'VND';
  deadline: string;
  publishedAt: string;
  requiredSkills: string[]; // W01 hiện 3–4 kỹ năng đầu; frontend tự cắt
};
```

Cả hai endpoint chỉ trả **tin hiển thị với ứng viên**: `status = OPEN`, `deadline` ≥ hôm nay theo giờ Việt Nam, không bị ẩn, không bị xoá (JOB-05 AC1, erd.md `jobs`).

#### GET /search/jobs

Tìm theo từ khoá (JOB-05, UC-05) hoặc theo mô tả tự nhiên (AI-03, UC-06) trên W01.

| Tham số | Kiểu | Ghi chú |
|---|---|---|
| `mode` | `keyword` \| `semantic` | Mặc định `keyword` |
| `q` | string, ≤ 300 ký tự | `keyword`: tìm không phân biệt hoa thường trong tiêu đề, mô tả và hai danh sách kỹ năng (JOB-05 AC3). `semantic`: 3–300 ký tự (UC-06 bước 2). Rỗng hoặc không có → liệt kê như `keyword` không từ khoá, sắp theo mới nhất (UC-06 A2) |
| `location` | string, ≤ 100 ký tự | Chứa chuỗi này, không phân biệt hoa thường (xem OQ-20) |
| `workMode` | enum `work_mode` | |
| `level` | enum `job_level` | |
| `salaryMin`, `salaryMax` | số nguyên 0–2.147.483.647, để trống = không lọc | Khoảng lương mong muốn; tin khớp khi khoảng lương của tin giao với khoảng này; có lọc lương thì tin không ghi lương bị loại (xem OQ-20). `salaryMin` ≤ `salaryMax` |
| `sort` | `newest` \| `salary` | Chỉ cho `keyword`; mặc định `newest` (`publishedAt` giảm dần); `salary` theo `salaryMax` giảm dần, tin không ghi lương xếp cuối (JOB-05 AC2). Với `semantic` luôn xếp theo độ tương đồng, `sort` bị bỏ qua |
| `page`, `pageSize` | | `page` mặc định 1, tối đa 10.000; `pageSize` mặc định 20, tối đa 100 (JOB-05 AC2). Để trống = mặc định |

Response `200`:

```ts
type SearchJobsResponse = {
  data: JobCard[];
  meta: {
    page: number; pageSize: number; total: number;
    mode: 'keyword' | 'semantic'; // cách đã thực sự dùng để tìm
    fallback: boolean;            // true khi yêu cầu semantic nhưng phải về keyword
  };
};
```

Luồng `mode=semantic` (architecture 5.3):

1. Khách (không có token): tăng bộ đếm 20 lần/giờ/IP; vượt → bỏ bước 2–3, trả kết quả `keyword` với cùng `q` và bộ lọc, `meta.mode = 'keyword'`, `meta.fallback = true` (AI-03 AC0). **Không** trả `429` nghiệp vụ.
2. Người đăng nhập: quá 20 câu khác nhau trong một giờ → như trên. `AiService.embed(q)`: tra cache, timeout 3 giây, tính vào giới hạn LLM ngày.
3. Một câu SQL: bộ lọc thường + sắp theo khoảng cách cosine, chỉ so tin có `embedding` cùng `embedding_model`. Không có ngưỡng tương đồng (xem OQ-19).
4. Embedding lỗi, quá 3 giây hoặc hết giới hạn LLM ngày → kết quả `keyword`, `fallback: true` (AI-03 AC4). Tin chưa có embedding vẫn tìm được ở chế độ `keyword`.

- Đây là tính năng AI duy nhất chạy đồng bộ (ADR-003); không có trạng thái để polling.
- Lỗi: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED` (token gửi kèm không hợp lệ), `429 RATE_LIMITED` (giới hạn chung — UC-06 E4).
- Kết quả rỗng là `200` với `data: []` (UC-06 E2).

#### GET /search/jobs/match-my-cv

"Việc hợp với CV của tôi" (AI-03 AC3, UC-07). Dùng sẵn embedding của CV, không gọi LLM.

- Query: `cvId?: uuid`. Không truyền → CV mặc định (AI-03 AC3). Có truyền → CV đó, cho nút "Việc hợp với CV này" trên W04 (xem OQ-11). Không nhận bộ lọc khác, không phân trang.
- `200 { data: JobCard[] /* tối đa 20, xếp theo độ tương đồng */, meta: { cvId: string } }`.
- Lỗi: `401`, `403 FORBIDDEN` (không phải ứng viên), `404 CV_NOT_FOUND` (`cvId` không thuộc người gọi hoặc đã ẩn), `422 DEFAULT_CV_REQUIRED` (không truyền `cvId` và chưa có CV mặc định), `422 CV_NOT_PARSED` (CV chưa `DONE` hoặc chưa có embedding) — UC-06 E3.

### 3.6. cvs

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| POST | `/cvs` | CANDIDATE | CV-01, APP-01 AC5 | — | S3-02 |
| GET | `/cvs` | CANDIDATE | CV-02 | — | S3-03 |
| GET | `/cvs/:id` | CANDIDATE | CV-02, AI-01 AC3 | — | S3-03 (dữ liệu parse ở S4-05) |
| GET | `/cvs/:id/download-url` | CANDIDATE | CV-02, CV-01 AC3 | — | S3-03 |
| PATCH | `/cvs/:id` | CANDIDATE | CV-01 AC2 | — | S3-02 |
| DELETE | `/cvs/:id` | CANDIDATE | CV-02 AC1 | — | S3-03 |
| POST | `/cvs/:id/reparse` | CANDIDATE | AI-01 AC4 | 3 lần/CV/ngày | S4-05 |
| POST | `/cv-suggestions` | CANDIDATE | AI-04 | 10 lần/ứng viên/ngày | S7-06, S7-07 |
| GET | `/cv-suggestions` | CANDIDATE | AI-04 AC3 | — | S7-06 |
| GET | `/cv-suggestions/:id` | CANDIDATE | AI-04 AC3 | — | S7-06 |

Gợi ý sửa CV (AI-04) đặt trong module `cvs` vì gắn với một CV; architecture mục 3.1 chưa có module riêng cho nó.

Kiểu dùng chung:

```ts
type AiError = { code: 'AI_CV_NO_TEXT' | 'AI_FAILED' | 'AI_CV_NOT_PARSED'; message: string };

type CvSummary = {
  id: string;
  fileName: string;
  fileSize: number;          // byte
  isDefault: boolean;
  aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  aiError: AiError | null;   // khi FAILED
  canReparse: boolean;       // FAILED và không phải AI_CV_NO_TEXT (AI-01 AC4)
  createdAt: string;
  aiUpdatedAt: string | null;
};

type ParsedCv = {            // AI-01 AC1; cấu trúc chốt ở S4-05 (xem OQ-17)
  fullName: string | null;
  email: string | null;      // từ regex, không từ LLM (NFR-11)
  phone: string | null;      // từ regex
  summary: string | null;
  skills: string[];
  experiences: { company: string; title: string; startDate: string | null; endDate: string | null; description: string | null }[]; // ngày dạng YYYY-MM
  education: { school: string; degree: string | null; major: string | null; startDate: string | null; endDate: string | null }[];
  certifications: string[];
  languages: string[];
  totalYearsExperience: number | null;
};

type CvDetail = CvSummary & { parsed: ParsedCv | null }; // null khi chưa DONE
```

#### POST /cvs

Upload CV (CV-01, architecture 5.1). Multipart theo 1.7.

- Thứ tự kiểm tra: vai trò → kích thước (`413 FILE_TOO_LARGE`) → magic bytes (`400 INVALID_FILE_TYPE`) → số CV chưa ẩn < 5 trong transaction (`422 CV_LIMIT_REACHED`, CV-01 AC2).
- Lưu file vào object storage (CV-01 AC3), tạo bản ghi `aiStatus = PENDING`, commit rồi đẩy job `cv-parse`. CV đầu tiên của ứng viên tự thành mặc định (xem OQ-22).
- **`201 CvSummary`** trả ngay, < 500 ms không tính thời gian truyền file (CV-01 AC4, NFR-02).
- **Bất đồng bộ:** client polling `GET /cvs/:id` mỗi 2–3 giây tới khi `aiStatus` là `DONE` (có `parsed`) hoặc `FAILED` (có `aiError`) — AI-01 AC3. Không cần chờ xong mới dùng CV để nộp đơn (APP-01 AC4, AC5).
- Đẩy job lỗi: vẫn `201`; job `maintenance` đẩy lại bản ghi `PENDING` (NFR-04).
- Lỗi khác: `400 VALIDATION_ERROR` (thiếu phần `file`, có nhiều file), `401`, `403 FORBIDDEN`.

#### GET /cvs · GET /cvs/:id · GET /cvs/:id/download-url

- `GET /cvs` → `200 { data: CvSummary[] }`, không phân trang (tối đa 5), chỉ CV chưa ẩn, xếp CV mặc định trước rồi `createdAt` giảm dần (W04).
- `GET /cvs/:id` → `200 CvDetail`. Endpoint polling của W04/W05.
- `GET /cvs/:id/download-url` → `200 { url: string; expiresAt: string }`: presigned URL hạn 15 phút (CV-01 AC3, NFR-11). Trả JSON thay vì redirect vì trình duyệt mở link không gửi kèm header `Authorization`.
- Quyền: chỉ CV của người gọi và chưa ẩn; còn lại `404 CV_NOT_FOUND`. Recruiter xem CV qua chi tiết đơn (3.7), không qua các endpoint này.
- Lỗi: `401`, `403`, `404 CV_NOT_FOUND`.

#### PATCH /cvs/:id

Đặt CV mặc định (CV-01 AC2). Body `{ isDefault: true }` (chỉ nhận `true`; bỏ mặc định bằng cách đặt CV khác). Trong một transaction: bỏ cờ ở CV cũ, đặt ở CV này. → `200 CvSummary`. Lỗi: `400`, `401`, `403`, `404 CV_NOT_FOUND`.

#### DELETE /cvs/:id

Xoá CV (CV-02 AC1, erd.md mục 4). → `204`.

- CV đã dùng trong ít nhất một đơn → chỉ ghi `hidden_at`, file giữ nguyên; recruiter vẫn xem trong đơn (BR-07).
- CV chưa dùng → xoá bản ghi và file. Job `cv-parse` đang chờ của CV đó tự bỏ qua khi không tìm thấy bản ghi.
- Xoá CV mặc định thì không còn CV mặc định cho tới khi ứng viên chọn lại (xem OQ-22).
- Lỗi: `401`, `403`, `404 CV_NOT_FOUND`.

#### POST /cvs/:id/reparse

Phân tích lại CV lỗi (AI-01 AC4, UC-09). Không có body.

- Điều kiện: `aiStatus = FAILED` và `aiError.code ≠ AI_CV_NO_TEXT` (PDF ảnh scan không parse lại được — AI-01 AC2); nếu không → `422 CV_NOT_REPARSABLE`. Trong giới hạn 3 lần/CV/ngày; vượt → `429 REPARSE_LIMIT_REACHED` (bộ đếm chỉ tăng khi qua được điều kiện trên).
- **`202 { id, aiStatus: 'PENDING' }`**: bản ghi về `PENDING`, đẩy `cv-parse` với cờ `force`. Client polling `GET /cvs/:id`.
- Khi parse lại thành công, các đơn dùng CV này đang `FAILED` với `AI_CV_NOT_PARSED` tự được đẩy chấm lại (AI-01 AC4); việc này chạy trong worker, không có endpoint.
- Lỗi khác: `401`, `403`, `404 CV_NOT_FOUND`.

#### POST /cv-suggestions

Xin gợi ý sửa CV cho một tin (AI-04, UC-10, W06).

```ts
type CreateSuggestionBody = { cvId: string; jobId: string };

type CvSuggestion = {
  id: string;
  cv: { id: string; fileName: string };
  job: { id: string; title: string; companyName: string };
  aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  aiError: AiError | null;
  result: {                         // null khi chưa DONE; cấu trúc chốt ở S7-06 (xem OQ-17)
    highlightSkills: { skill: string; reason: string }[];  // kỹ năng nên làm nổi bật
    rewrites: { before: string; after: string }[];         // câu mô tả nên viết lại
    gaps: string[];                                        // điểm còn thiếu so với tin
    // Lời nhắc "không bịa kinh nghiệm" (AI-04 AC1) là văn bản cố định trên W06, không nằm trong result
  } | null;
  createdAt: string;
};
```

- Điều kiện (xem OQ-16): CV thuộc người gọi, chưa ẩn (`404 CV_NOT_FOUND`) và đã `DONE` (`422 CV_NOT_PARSED`); tin hiển thị với ứng viên (`404 JOB_NOT_FOUND` nếu `DRAFT`/ẩn/xoá, `422 JOB_NOT_OPEN` nếu đã đóng hoặc quá hạn).
- Tăng bộ đếm 10 lần/ngày **sau khi** qua các điều kiện trên; vượt → `429 SUGGESTION_LIMIT_REACHED` (AI-04 AC2). Lần trùng cặp CV + tin vẫn tính lượt dù worker lấy kết quả từ cache.
- **`201 CvSuggestion & { remainingToday: number }`** với `aiStatus: 'PENDING'`; `remainingToday` cho dòng "Còn 8/10 lượt hôm nay" trên W06. Commit rồi đẩy job `cv-suggest`.
- **Bất đồng bộ:** client polling `GET /cv-suggestions/:id`; ứng viên rời trang được, gợi ý vẫn được lưu (AI-04 AC3).
- Lỗi khác: `400 VALIDATION_ERROR`, `401`, `403`.

#### GET /cv-suggestions · GET /cv-suggestions/:id

- `GET /cv-suggestions` ("Các gợi ý đã xem trước đây", W06): query `page`, `pageSize`, `jobId?` (lọc gợi ý của một tin). Xếp `createdAt` giảm dần. → `200 { data: CvSuggestion[], meta: { page, pageSize, total, remainingToday } }`.
- `GET /cv-suggestions/:id` → `200 CvSuggestion`. Endpoint polling.
- Quyền: chỉ gợi ý của người gọi (`candidate_id`); còn lại `404 SUGGESTION_NOT_FOUND`. Gợi ý của CV đã ẩn vẫn xem được.
- Lỗi: `401`, `403`, `404 SUGGESTION_NOT_FOUND`.

### 3.7. applications

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| POST | `/jobs/:jobId/applications` | CANDIDATE | APP-01 | — | S3-04 |
| GET | `/me/applications` | CANDIDATE | APP-02 | — | S3-04 (`fit` ở S5-07) |
| POST | `/applications/:id/withdraw` | CANDIDATE | APP-03 | — | S3-04 |
| GET | `/jobs/:jobId/applications` | RECRUITER | APP-04 | — | S5-04 |
| GET | `/applications/:id` | RECRUITER | APP-05, AI-02 | — | S5-05 |
| POST | `/applications/:id/open` | RECRUITER | APP-05 AC3 | — | S5-05 |
| PATCH | `/applications/:id/status` | RECRUITER | APP-05 | — | S5-05 |
| POST | `/jobs/:jobId/applications/bulk-reject` | RECRUITER | APP-06 | — | S5-06 |
| POST | `/applications/:id/rescore` | RECRUITER | AI-02 AC3 | 3 lần/đơn/ngày | S5-03 |
| POST | `/jobs/:jobId/applications/rescore` | RECRUITER | JOB-03 AC6 | 1 lần/tin/ngày | S5-03 |

**Kết quả AI lọc theo người xem (APP-02 AC1–AC2, architecture 3.1 `applications`).** Cùng một đơn có hai dạng response, sinh bởi hai mapper riêng (không dùng chung một kiểu rồi ẩn field):

| Dạng | Ai nhận | Có | Không bao giờ có |
|---|---|---|---|
| `CandidateApplication` | Ứng viên nộp đơn | Trạng thái đơn; khi `REJECTED` **và** đã chấm xong: nhãn mức phù hợp + kỹ năng còn thiếu | `matchScore`, `subScores`, `strengths`, `gaps`, `matchedSkills`, `summary`, `aiStatus`, `aiError` |
| `RecruiterApplication*` | Recruiter của company sở hữu tin | Đủ `match_result`, điểm, trạng thái AI, CV, lịch sử | — |

Kiểu dùng chung:

```ts
type ApplicationStatus = 'SUBMITTED' | 'REVIEWING' | 'SHORTLISTED' | 'HIRED' | 'REJECTED' | 'WITHDRAWN';

// Dạng cho ứng viên (APP-02)
type CandidateApplication = {
  id: string;
  job: { id: string; title: string; companyName: string };
  cv: { id: string; fileName: string };
  coverLetter: string | null;
  status: ApplicationStatus;      // frontend hiển thị theo tên ở APP-02 AC3
  fit: {                          // chỉ khi status = REJECTED và đơn đã chấm xong; còn lại null (APP-02 AC2)
    level: 'HIGH' | 'MEDIUM' | 'LOW'; // tính khi đọc từ match_score: ≥ 75 / 50–74 / < 50 (erd.md, xem OQ-29)
    missingRequiredSkills: string[];
    missingNiceToHaveSkills: string[];
  } | null;
  createdAt: string;              // ngày nộp
  updatedAt: string;
};

// Dạng cho recruiter: mục trong danh sách (APP-04 AC1)
type RecruiterApplicationItem = {
  id: string;
  candidate: { id: string; fullName: string };
  status: ApplicationStatus;
  aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
  aiError: AiError | null;
  matchScore: number | null;      // 0–100
  summary: string | null;         // match_result.summary
  createdAt: string;
};

// Dạng cho recruiter: chi tiết (APP-05)
type RecruiterApplicationDetail = RecruiterApplicationItem & {
  job: { id: string; title: string };
  coverLetter: string | null;
  match: {                        // null khi chưa DONE
    score: number;
    subScores: { skills: number; experience: number; education: number; level: number }; // AI-02 AC1
    strengths: string[];
    gaps: string[];
    matchedSkills: string[];
    missingRequiredSkills: string[];
    missingNiceToHaveSkills: string[];
    summary: string;
    isStale: boolean;             // tin đã sửa nội dung sau lần chấm (W13 nút "Chấm lại", xem OQ-14)
  } | null;
  cv: {
    id: string;
    fileName: string;
    downloadUrl: string;          // presigned 15 phút, sinh mới mỗi lần gọi (NFR-11)
    downloadUrlExpiresAt: string;
    aiStatus: 'PENDING' | 'PROCESSING' | 'DONE' | 'FAILED';
    parsed: ParsedCv | null;      // gồm email, SĐT từ regex: recruiter của tin được xem CV (NFR-11)
  };
  history: {                      // application_status_history, cũ nhất trước (APP-05 AC1)
    fromStatus: ApplicationStatus | null;
    toStatus: ApplicationStatus;
    changedBy: { id: string; fullName: string; role: 'CANDIDATE' | 'RECRUITER' };
    changedAt: string;
  }[];
  allowedTransitions: ('SHORTLISTED' | 'HIRED' | 'REJECTED')[]; // suy ra từ BR-05 để W13 chỉ hiện nút hợp lệ
};
```

#### POST /jobs/:jobId/applications

Nộp đơn (APP-01, UC-11, architecture 5.2).

```ts
type SubmitApplicationBody = {
  cvId: string;               // CV của người gọi, chưa ẩn; được phép chưa parse xong hoặc parse lỗi (APP-01 AC4)
  coverLetter?: string | null; // ≤ 2.000 ký tự; chuỗi rỗng coi như null
};
```

- Thứ tự kiểm tra (UC-11 bước 4): tin tồn tại và không `DRAFT`/ẩn/xoá (`404 JOB_NOT_FOUND`) → tin `OPEN` và còn hạn (`422 JOB_NOT_OPEN`, APP-01 AC2, UC-11 E2) → CV thuộc người gọi và chưa ẩn (`404 CV_NOT_FOUND`, UC-11 E3) → chưa có đơn cho tin này (`409 ALREADY_APPLIED`, APP-01 AC1, UC-11 E1).
- Một transaction: INSERT `applications` (`status = SUBMITTED`, `ai_status = PENDING`, gắn đúng `cv_id` — BR-07) + dòng lịch sử `null → SUBMITTED`. Bấm hai lần: ràng buộc unique `(job_id, candidate_id)` bắt được, lần sau nhận `409 ALREADY_APPLIED` (UC-11 E5).
- Commit xong mới đẩy: job `application-score`, email NOTI-01 cho recruiter, email NOTI-02 cho ứng viên. Đẩy lỗi vẫn trả thành công (UC-11 E6, NFR-04).
- **`201 CandidateApplication`** (`fit: null`), < 500 ms (APP-01 AC3, NFR-02).
- **Bất đồng bộ:** chấm điểm chạy nền (AI-02). Ứng viên **không** theo dõi điểm (APP-02 AC1); recruiter thấy kết quả qua `GET /jobs/:jobId/applications` và `GET /applications/:id`.
- Lỗi khác: `400 VALIDATION_ERROR` (UC-11 E4), `401`, `403 FORBIDDEN` (không phải ứng viên).

#### GET /me/applications

"Đơn của tôi" (APP-02, W07).

- Query: `page`, `pageSize`, `status?: ApplicationStatus` (lọc trên W07). Xếp `createdAt` giảm dần.
- `200 { data: CandidateApplication[], meta }`. Chỉ đơn của người gọi (`candidate_id`). Đơn của tin đã đóng, ẩn hay xoá vẫn hiện.

#### POST /applications/:id/withdraw

Rút đơn (APP-03, UC-13). Không có body.

- Cập nhật có điều kiện `UPDATE ... WHERE status IN ('SUBMITTED','REVIEWING')` + dòng lịch sử, trong một transaction (business-analysis 5.2).
- `200 CandidateApplication` với `status: 'WITHDRAWN'`.
- Đơn ở trạng thái khác, hoặc recruiter vừa đổi cùng lúc → `422 INVALID_STATUS_TRANSITION`, `meta.currentStatus` là trạng thái hiện tại (APP-03 AC2).
- Quyền: chỉ đơn của người gọi; còn lại `404 APPLICATION_NOT_FOUND`. Đã rút thì không nộp lại cùng tin (APP-03 AC3 → `409 ALREADY_APPLIED` ở endpoint nộp).
- Lỗi khác: `401`, `403`.

#### GET /jobs/:jobId/applications

Danh sách ứng viên của một tin (APP-04, UC-17 bước 1–3, W12).

| Tham số | Kiểu | Ghi chú |
|---|---|---|
| `status` | `ApplicationStatus` | Lọc trạng thái (APP-04) |
| `minScore`, `maxScore` | số nguyên 0–100 | Lọc khoảng điểm, `minScore` ≤ `maxScore`. Có lọc điểm thì đơn chưa có điểm bị loại (xem OQ-27) |
| `page`, `pageSize` | | Mặc định 20, tối đa 100 (W12 chọn tối đa 100 đơn) |

- Thứ tự cố định: `matchScore` giảm dần; đơn chưa có điểm (`PENDING`, `PROCESSING`, `FAILED`) nằm cuối (APP-04 AC2); hoà nhau xếp theo `createdAt` tăng dần rồi `id`. Thứ tự này ổn định để nút Trước / Sau ở W13 dùng lại (APP-05 AC5, xem OQ-13).
- `200 { data: RecruiterApplicationItem[], meta }`. Đơn `FAILED` có `aiError` để hiện lý do và nút "Chấm lại" (APP-04 AC2).
- **Polling:** W12 gọi lại endpoint này để cập nhật khi có điểm mới.
- Quyền: tin thuộc company người gọi; còn lại `404 JOB_NOT_FOUND` (UC-17 E1). Tin đóng, quá hạn hay bị ẩn vẫn xem được (JOB-03 AC1).
- Lỗi: `400`, `401`, `403`, `404 JOB_NOT_FOUND`.

#### GET /applications/:id

Chi tiết đơn cho recruiter (APP-05, UC-17 bước 4–5, W13).

- **Chỉ đọc**, không đổi trạng thái: prefetch (nút Trước / Sau) và refetch an toàn. Việc tự chuyển `REVIEWING` nằm ở `POST /applications/:id/open` (OQ-12, đã chốt).
- `200 RecruiterApplicationDetail`. `cv.downloadUrl` sinh mới mỗi lần gọi; hết hạn thì tải lại trang (UC-17 E5).
- Vẫn xem được khi CV đã bị ứng viên ẩn (CV-02 AC1) hoặc ứng viên bị khoá (business-analysis 5.2).
- Quyền: đơn thuộc tin của company người gọi; còn lại `404 APPLICATION_NOT_FOUND`.
- Lỗi: `401`, `403`, `404 APPLICATION_NOT_FOUND`.

#### POST /applications/:id/open

Đánh dấu recruiter đã mở đơn (APP-05 AC3, UC-17 bước 5). Frontend gọi **một lần khi trang W13 thực sự hiển thị** đơn (kể cả khi tới bằng nút Trước / Sau), không gọi khi prefetch. Không có body.

- Đơn đang `SUBMITTED` → chuyển `REVIEWING` bằng `UPDATE ... WHERE status = 'SUBMITTED'` và ghi lịch sử với `changedBy` là recruiter gọi, trong một transaction. Không gửi email (NOTI-03 không gồm `REVIEWING`).
- Đơn ở trạng thái khác → không đổi gì (idempotent, không lỗi).
- `200 RecruiterApplicationItem` với trạng thái **sau** khi xử lý; frontend cập nhật cache của chi tiết và danh sách.
- Lỗi: `401`, `403`, `404 APPLICATION_NOT_FOUND`.

#### PATCH /applications/:id/status

Đổi trạng thái đơn (APP-05 AC1–AC2, AC4, UC-17 bước 6–7).

```ts
type ChangeStatusBody = { status: 'SHORTLISTED' | 'HIRED' | 'REJECTED' };
```

Bảng chuyển (BR-05, business-analysis 5.2) — recruiter chỉ gọi được ba đích này; `REVIEWING` do hệ thống tự chuyển, `WITHDRAWN` do ứng viên:

| Từ | Sang được | Email (NOTI-03) |
|---|---|---|
| `SUBMITTED` | `REJECTED` | Có |
| `REVIEWING` | `SHORTLISTED`, `REJECTED` | Có |
| `SHORTLISTED` | `HIRED`, `REJECTED` | Có (NOTI-03 gồm cả `HIRED`) |
| `HIRED`, `REJECTED`, `WITHDRAWN` | — | — |

- Cập nhật có điều kiện trên trạng thái đọc được + dòng lịch sử trong một transaction; commit rồi đẩy email. Bước không hợp lệ (nhảy bước, từ trạng thái cuối, ứng viên vừa rút) → `422 INVALID_STATUS_TRANSITION`, `meta.currentStatus` là trạng thái hiện tại (APP-05 AC2, UC-17 E2–E3).
- `HIRED` cần hộp thoại xác nhận ở frontend (APP-05 AC4); API không đòi thêm trường xác nhận và không tự đóng tin.
- Không chặn theo điểm AI hay trạng thái AI (BR-06, business-analysis 5.2).
- `200 RecruiterApplicationItem` (frontend tải lại chi tiết nếu cần lịch sử mới).
- Lỗi khác: `400 VALIDATION_ERROR` (`status` khác ba giá trị trên), `401`, `403`, `404 APPLICATION_NOT_FOUND`.

#### POST /jobs/:jobId/applications/bulk-reject

Loại nhiều đơn cùng lúc (APP-06, UC-17 A5).

```ts
type BulkRejectBody = { applicationIds: string[] }; // 1–100 phần tử, không trùng (APP-06 AC1)

type BulkRejectResponse = {
  rejected: string[]; // id đơn đã chuyển REJECTED
  skipped: { id: string; reason: 'FINAL_STATUS' | 'NOT_IN_JOB'; status: ApplicationStatus | null }[];
};
```

- Mỗi đơn xử lý trong **transaction riêng** với cập nhật có điều kiện, có dòng lịch sử và email NOTI-03 riêng (APP-06 AC2). Đơn đã ở trạng thái cuối → `skipped` với `FINAL_STATUS`; id không thuộc tin này hoặc không tồn tại → `skipped` với `NOT_IN_JOB` (không lộ đơn của tin khác).
- `200 BulkRejectResponse`, kể cả khi mọi đơn đều bị bỏ qua.
- Hộp thoại xác nhận kèm số đơn là việc của frontend (APP-06 AC3).
- Lỗi: `400 VALIDATION_ERROR`, `401`, `403`, `404 JOB_NOT_FOUND`.

#### POST /applications/:id/rescore

Chấm lại một đơn (AI-02 AC3, UC-18). Không có body.

- Điều kiện: `aiStatus` là `DONE` hoặc `FAILED`; đang `PENDING`/`PROCESSING` → `422 AI_TASK_IN_PROGRESS`. Không giới hạn theo trạng thái đơn.
- Bộ đếm 3 lần/đơn/ngày (tăng sau khi qua điều kiện trên); vượt → `429 RESCORE_LIMIT_REACHED`.
- **`202 { id, aiStatus: 'PENDING' }`**: đơn về `PENDING`, đẩy `application-score` với cờ `force`. CV và JD không đổi thì worker trả kết quả từ cache (AI-02 AC3).
- **Bất đồng bộ:** client polling `GET /applications/:id` (W13) hoặc danh sách (W12). Polling không đổi trạng thái đơn vì `GET` chỉ đọc.
- Lỗi khác: `401`, `403`, `404 APPLICATION_NOT_FOUND`.

#### POST /jobs/:jobId/applications/rescore

Chấm lại tất cả đơn của tin sau khi sửa (JOB-03 AC6). Không có body.

- Bộ đếm 1 lần/tin/ngày; vượt → `429 RESCORE_ALL_LIMIT_REACHED`.
- Chỉ đẩy đơn **chưa ở trạng thái cuối** và không đang `PENDING`/`PROCESSING`; mỗi đơn một job `application-score` priority thấp (architecture mục 4). Tính vào giới hạn LLM ngày ở worker.
- **`202 { queuedCount: number }`**. Theo dõi bằng polling danh sách W12.
- Lỗi: `401`, `403`, `404 JOB_NOT_FOUND`.

### 3.8. shortlists

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| POST | `/jobs/:jobId/shortlist-shares` | RECRUITER | APP-07 AC1 | — | S8-02 |
| GET | `/jobs/:jobId/shortlist-shares` | RECRUITER | APP-07 AC1 | — | S8-02 |
| POST | `/shortlist-shares/:id/revoke` | RECRUITER | APP-07 AC1 | — | S8-02 |
| GET | `/shared/shortlists/:token` | `@Public` | APP-07 AC2–AC3 | — (chỉ giới hạn chung) | S8-02 |

Theo architecture 5.5, ADR-011, erd.md `shortlist_shares`.

```ts
type ShortlistShare = {
  id: string;
  createdAt: string;
  expiresAt: string;          // createdAt + 7 ngày (APP-07 AC1)
  viewCount: number;
  lastViewedAt: string | null;
};
```

#### POST /jobs/:jobId/shortlist-shares

Tạo link chỉ đọc. Không có body.

- Sinh token ngẫu nhiên 32 byte (base64url), lưu SHA-256 vào `token_hash`, ghi `audit_logs` (`shortlist.share`).
- `201 ShortlistShare & { url: string }` với `url = https://<web>/shared/shortlist/<token>`. **Token chỉ xuất hiện trong response này** vì DB không lưu token gốc; muốn sao chép lại sau khi đóng hộp thoại thì tạo link mới (xem OQ-18).
- Được tạo khi tin chưa có đơn `SHORTLISTED` (link sẽ hiện danh sách rỗng cho tới khi có).
- Lỗi: `401`, `403`, `404 JOB_NOT_FOUND`.

#### GET /jobs/:jobId/shortlist-shares · POST /shortlist-shares/:id/revoke

- `GET` → `200 { data: ShortlistShare[] }`: chỉ link còn hiệu lực (chưa thu hồi, chưa hết hạn), mới nhất trước; không có `url`. Hộp thoại W12 dùng để xem số lần mở và thu hồi.
- `POST /shortlist-shares/:id/revoke` → `204`: ghi `revoked_at` và `audit_logs` (`shortlist.revoke`). Gọi lại trên link đã thu hồi hoặc hết hạn → `404 SHARE_NOT_FOUND`.
- Quyền: tin/link thuộc company người gọi; còn lại `404 JOB_NOT_FOUND` / `404 SHARE_NOT_FOUND`.
- Lỗi: `401`, `403`.

#### GET /shared/shortlists/:token

Trang chỉ đọc cho trưởng nhóm kỹ thuật, không cần đăng nhập (APP-07 AC2–AC3, W17).

```ts
type SharedShortlist = {
  job: { title: string; companyName: string };
  expiresAt: string;
  candidates: {                     // các đơn đang SHORTLISTED, đọc mới mỗi lần mở (không chụp lúc tạo link)
    fullName: string;
    matchScore: number | null;
    subScores: { skills: number; experience: number; education: number; level: number } | null;
    summary: string | null;
    strengths: string[];
    gaps: string[];                 // "còn thiếu"
    cvUrl: string;                  // presigned 15 phút, sinh mới mỗi lần mở (NFR-11)
    cvUrlExpiresAt: string;
  }[];                              // xếp theo matchScore giảm dần, chưa có điểm ở cuối; không phân trang
};
```

- Tra theo SHA-256 của token. Không có, hết hạn hoặc đã thu hồi → `404 SHARE_NOT_FOUND` (APP-07 AC3); token sai định dạng cũng trả `404` (không trả `400`, tránh lộ định dạng).
- `200 SharedShortlist`. **Không** có email, số điện thoại, `id` đơn hay `id` người dùng (APP-07 AC2). `fullName` lấy từ `users.full_name`.
- Mỗi lần mở: tăng `view_count`, ghi `last_viewed_at`.
- Header `X-Robots-Tag: noindex` (architecture 5.5); chỉ chịu giới hạn chung 100 request/phút/IP.
- Tin bị admin ẩn sau khi tạo link: vẫn trả danh sách (xem OQ-18).

### 3.9. admin

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| GET | `/admin/users` | ADMIN | ADMIN-01 | — | S8-01 |
| POST | `/admin/users/:id/lock` | ADMIN | ADMIN-01 | — | S8-01 |
| POST | `/admin/users/:id/unlock` | ADMIN | ADMIN-01 | — | S8-01 |
| GET | `/admin/jobs` | ADMIN | ADMIN-02 | — | S8-01 |
| POST | `/admin/jobs/:id/hide` | ADMIN | ADMIN-02 | — | S8-01 |
| POST | `/admin/jobs/:id/unhide` | ADMIN | ADMIN-02 AC1 | — | S8-01 |
| GET | `/admin/stats` | ADMIN | ADMIN-03 (Could) | — | S8-08 |

Mọi endpoint admin: thiếu token → `401`, vai trò khác `ADMIN` → `403 FORBIDDEN`.

- **`GET /admin/users`** (W14): query `q?` (≤ 100 ký tự, tìm trong email và họ tên, không phân biệt hoa thường), `page`, `pageSize`; xếp `createdAt` giảm dần. → `200 { data: User[], meta }`.
- **`POST /admin/users/:id/lock`**: `status → LOCKED`, thu hồi mọi refresh token của người đó (ADMIN-01 AC1), ghi `audit_logs` (`user.lock`). Khoá tài khoản `ADMIN` → `422 CANNOT_LOCK_ADMIN` (xem OQ-23). Đã khoá → `200` không đổi gì (idempotent, không ghi log lần hai). → `200 User`. Access token đang có của người bị khoá còn dùng được tới khi hết hạn (OQ-04, đã chốt).
- **`POST /admin/users/:id/unlock`**: `status → ACTIVE`, ghi `audit_logs` (`user.unlock`). Idempotent. → `200 User`.
- Lỗi chung của hai endpoint trên: `404 USER_NOT_FOUND`.
- **`GET /admin/jobs`** (W15): query `q?` (≤ 150 ký tự, tìm trong tiêu đề và tên công ty), `page`, `pageSize`; gồm tin bị ẩn, không gồm tin đã xoá và tin `DRAFT`; xếp `createdAt` giảm dần. → `200 { data: (RecruiterJob & { company: { id: string; name: string } })[], meta }`.
- **`POST /admin/jobs/:id/hide`**: body `{ reason: string /* 5–500 ký tự */ }`. Ghi `hidden_at`, `hidden_reason`, `audit_logs` (`job.hide`, kèm lý do — ADMIN-02 AC1). Đã ẩn → `200` không đổi. → `200` cùng kiểu mục của `GET /admin/jobs`.
- **`POST /admin/jobs/:id/unhide`**: xoá `hidden_at`, `hidden_reason`, ghi `audit_logs` (`job.unhide`). Idempotent. → `200` như trên.
- Lỗi chung của ba endpoint tin: `404 JOB_NOT_FOUND`; `400 VALIDATION_ERROR` cho `hide`.
- **`GET /admin/stats`** (W16, Could, **tạm** vì ADMIN-03 chưa có AC — xem OQ-28): query `from`, `to` (`YYYY-MM-DD`, giờ Việt Nam, tối đa 90 ngày, mặc định 30 ngày gần nhất). → `200`:

```ts
type AdminStats = {
  totals: { users: number; jobs: number; applications: number };
  daily: {
    date: string;                // YYYY-MM-DD
    newUsers: number; newJobs: number; newApplications: number;
    aiCalls: number;             // từ ai_calls, gồm cả cache hit
    aiFailureRate: number;       // 0–1, success = false / aiCalls
  }[];
};
```

### 3.10. health

Endpoint **kỹ thuật** (NFR-12), không thuộc story nào. Nằm ngoài `/api/v1`, `@Public`, bỏ qua rate limit chung, không theo định dạng lỗi ở 1.5.

| Method | Path | Vai trò | Story | Rate limit riêng | Sprint |
|---|---|---|---|---|---|
| GET | `/health` | `@Public` | Kỹ thuật (NFR-12) | Không áp giới hạn chung | S0-09 |
| GET | `/health/ready` | `@Public` | Kỹ thuật (NFR-12) | Không áp giới hạn chung | S0-09 (Redis S3-05, storage S3-01) |

- `GET /health` (liveness): không kiểm tra phụ thuộc. → `200 { "status": "ok" }`.
- `GET /health/ready` (readiness): kiểm tra DB, Redis, storage bằng `@nestjs/terminus`. Tất cả ổn → `200`; một phụ thuộc lỗi → `503`. Body theo định dạng terminus:

```json
{ "status": "error", "info": { "database": { "status": "up" } }, "error": { "redis": { "status": "down" } }, "details": { "...": "..." } }
```

- Không trả chi tiết kết nối (host, chuỗi lỗi gốc) trong body.

### 3.11. Tổng số endpoint

| Module | Số endpoint |
|---|---|
| auth | 5 |
| users | 2 |
| companies | 3 |
| jobs | 9 |
| search | 2 |
| cvs (gồm gợi ý sửa CV) | 10 |
| applications | 10 |
| shortlists | 4 |
| admin | 7 |
| health | 2 |
| **Tổng** | **54** |

## 4. Bảng truy vết

Mọi story ở requirements mục 3. Email (NOTI) không có endpoint riêng: được kích hoạt từ endpoint ghi ở cột "Endpoint".

| Story | Ưu tiên | Endpoint |
|---|---|---|
| AUTH-01 | Must | `POST /auth/register` |
| AUTH-02 | Must | `POST /auth/login` |
| AUTH-03 | Must | `POST /auth/refresh` |
| AUTH-04 | Must | `POST /auth/logout` |
| AUTH-05 | Must | Guard JWT và vai trò trên mọi endpoint; `GET /me`; quy tắc `404` khi không sở hữu (1.2) |
| AUTH-06 | Should | `PATCH /me`, `POST /auth/password` |
| JOB-01 | Must | `GET`, `POST`, `PATCH /me/company` |
| JOB-02 | Must | `POST /jobs` |
| JOB-03 | Must | `PATCH /jobs/:id`, `POST /jobs/:id/publish`, `/close`, `/reopen`, `DELETE /jobs/:id`, `GET /me/jobs/:id`; AC6: `POST /jobs/:jobId/applications/rescore` |
| JOB-04 | Must | `GET /me/jobs` |
| JOB-05 | Must | `GET /search/jobs?mode=keyword` |
| JOB-06 | Must | `GET /jobs/:id` |
| CV-01 | Must | `POST /cvs`, `PATCH /cvs/:id` (CV mặc định), `GET /cvs/:id/download-url` (AC3) |
| CV-02 | Must | `GET /cvs`, `GET /cvs/:id`, `GET /cvs/:id/download-url`, `DELETE /cvs/:id` |
| APP-01 | Must | `POST /jobs/:jobId/applications`; AC5: `POST /cvs` rồi nộp đơn |
| APP-02 | Must | `GET /me/applications` |
| APP-03 | Should | `POST /applications/:id/withdraw` |
| APP-04 | Must | `GET /jobs/:jobId/applications` |
| APP-05 | Must | `GET /applications/:id`, `POST /applications/:id/open` (AC3), `PATCH /applications/:id/status`; AC5 dùng thứ tự của `GET /jobs/:jobId/applications` (OQ-13) |
| APP-06 | Should | `POST /jobs/:jobId/applications/bulk-reject` |
| APP-07 | Should | `POST`, `GET /jobs/:jobId/shortlist-shares`, `POST /shortlist-shares/:id/revoke`, `GET /shared/shortlists/:token` |
| AI-01 | Must | Chạy nền (queue `cv-parse`) sau `POST /cvs`; AC3: `GET /cvs/:id`; AC4: `POST /cvs/:id/reparse` |
| AI-02 | Must | Chạy nền (queue `application-score`) sau `POST /jobs/:jobId/applications`; kết quả ở `GET /jobs/:jobId/applications`, `GET /applications/:id`; AC3: `POST /applications/:id/rescore` |
| AI-03 | Must | `GET /search/jobs?mode=semantic`, `GET /search/jobs/match-my-cv`; AC1 chạy nền (queue `job-embed`) sau `POST /jobs/:id/publish`, `/reopen`, `PATCH /jobs/:id` |
| AI-04 | Should | `POST /cv-suggestions`, `GET /cv-suggestions`, `GET /cv-suggestions/:id` |
| NOTI-01 | Must | Không có endpoint riêng: email đẩy từ `POST /jobs/:jobId/applications` |
| NOTI-02 | Should | Không có endpoint riêng: email đẩy từ `POST /jobs/:jobId/applications` |
| NOTI-03 | Should | Không có endpoint riêng: email đẩy từ `PATCH /applications/:id/status`, `POST /jobs/:jobId/applications/bulk-reject` |
| NOTI-04 | Could | Không có endpoint: job định kỳ, làm ở S9 nếu còn thời gian |
| ADMIN-01 | Should | `GET /admin/users`, `POST /admin/users/:id/lock`, `/unlock` |
| ADMIN-02 | Should | `GET /admin/jobs`, `POST /admin/jobs/:id/hide`, `/unhide` |
| ADMIN-03 | Could | `GET /admin/stats` (tạm) |

**Story Must không có endpoint riêng:** chỉ **NOTI-01** — đây là tác dụng phụ của nộp đơn, không có hành động nào của người dùng để gọi riêng; kiểm tra bằng e2e của `POST /jobs/:jobId/applications` (queue `email` nhận job). AI-01, AI-02 chạy trong worker nhưng có endpoint đọc kết quả và thử lại như ghi trên.

Endpoint không gắn story: `GET /health`, `GET /health/ready` (kỹ thuật, NFR-12).

## 5. Câu hỏi mở và quyết định tạm

Mỗi mục ghi: nguồn, chỗ chưa rõ hoặc mâu thuẫn, phương án tạm đã dùng trong tài liệu này, và việc cần làm nếu duyệt. Các mục đã chốt (mục 5.0) đã cập nhật tài liệu nguồn; các mục còn tạm cập nhật tài liệu nguồn sau khi duyệt.

### 5.0. Đã chốt (2026-12-07)

| Mã | Quyết định | Tài liệu nguồn cần cập nhật |
|---|---|---|
| OQ-01 | Dùng lại refresh token đã bị thay → thu hồi **mọi** refresh token của người dùng (theo AUTH-03 AC2) | architecture 5.4, erd.md `refresh_tokens` |
| OQ-04 | Chấp nhận access token của người bị khoá còn dùng tối đa 15 phút; guard không tra DB | Không |
| OQ-07 | Định dạng lỗi thêm field tuỳ chọn `meta`; `INVALID_STATUS_TRANSITION` trả `meta.currentStatus` | architecture 6 |
| OQ-10 | `deadline` ≥ hôm nay theo giờ Việt Nam khi tạo, sửa, đăng, mở lại | JOB-02 AC2 (câu chữ, bản 1.x), erd.md `jobs.deadline` |
| OQ-12 | `GET /applications/:id` chỉ đọc; thêm `POST /applications/:id/open` để tự chuyển `REVIEWING` | Không (APP-05 AC3 giữ nguyên ý) |
| OQ-14 | `match_result` thêm `jobContentHash`; API trả `match.isStale` | erd.md `match_result` |
| OQ-15 | Thêm cột `ai_error_code` (cho `cvs`, `applications`, `cv_suggestions`); `ai_error` giữ câu tiếng Việt | erd.md |
| OQ-16 | Mọi lần xin gợi ý hợp lệ đều tính lượt, kể cả trùng cache | Không |
| OQ-18 | Một tin có nhiều link cùng lúc; link vẫn mở được khi tin bị admin ẩn | Không |
| OQ-22 | CV đầu tiên tự thành mặc định; xoá CV mặc định thì để trống | Không |
| OQ-23 | Không khoá được tài khoản `ADMIN` (`422 CANNOT_LOCK_ADMIN`) | Không |

Các tài liệu nguồn ở cột cuối đã được cập nhật cùng ngày: architecture.md bản 0.5, erd.md bản 0.4, requirements.md bản 1.2 (mục 9).

Ở mục 5.1, 5.2, mục đã chốt có dấu ✔; các mục khác vẫn là quyết định tạm.

### 5.1. Mâu thuẫn giữa các tài liệu nguồn

| Mã | Nguồn | Vấn đề | Quyết định tạm và lý do | Cần sửa nếu duyệt |
|---|---|---|---|---|
| OQ-01 ✔ | requirements AUTH-03 AC2 ↔ architecture 5.4, erd.md `refresh_tokens` | AUTH-03 AC2: dùng lại token đã bị thay → "thu hồi **toàn bộ phiên của người dùng**". Architecture và erd: "thu hồi **toàn bộ family**" | Theo **requirements** (bản đã duyệt M0, chặt hơn về bảo mật): thu hồi mọi refresh token của người dùng. Hợp đồng API không đổi (`401` + xoá cookie), chỉ khác hành vi server | architecture 5.4 và erd.md `refresh_tokens`, hoặc sửa AUTH-03 AC2 nếu chọn family |
| OQ-02 | requirements AUTH-01 AC5, AUTH-02 AC1, AUTH-03 AC1 ↔ architecture 5.4, ADR-010 | Requirements nói "trả về access token **và refresh token**"; architecture: refresh token **không** nằm trong body, chỉ trong cookie | Theo **architecture/ADR-010**: refresh token chỉ trong cookie `HttpOnly`. Coi "trả về" trong requirements là "được cấp" | Làm rõ câu chữ AUTH-01 AC5, AUTH-02 AC1 (bản 1.x, không đổi phạm vi) |
| OQ-03 ✔ | architecture 5.4 (sơ đồ) ↔ AUTH-02 AC2 | Sơ đồ kiểm tra `LOCKED` (403) **trước** verify mật khẩu; như vậy ai không biết mật khẩu cũng biết email tồn tại và bị khoá, trái tinh thần AC2 (không tiết lộ email có tồn tại) | **Đã chốt (2026-12-10):** verify mật khẩu **trước**; chỉ trả `403 ACCOUNT_LOCKED` khi mật khẩu đúng | Đã cập nhật sơ đồ architecture 5.4 (bản 0.7) |
| OQ-06 | architecture 3.1 (`users` làm đổi mật khẩu) ↔ cookie `Path=/api/v1/auth` (architecture 5.4) ↔ AUTH-06 AC1 | AC1 cần thu hồi "các refresh token **khác**", tức phải biết phiên hiện tại. Nếu endpoint ở `/me/password` thì cookie không được gửi kèm (sai `Path`) nên không biết phiên nào để giữ | Đặt ở **`POST /auth/password`** (cookie được gửi; kiểm tra `Origin` như các endpoint cookie). Logic vẫn có thể ở service `users` | Ghi chú module trong architecture 3.1 |
| OQ-08 | business-analysis 5.1 ↔ BR-04, JOB-03 AC5 | BA 5.1 còn ghi `CLOSED → OPEN` "không hợp lệ (chưa có quy định, xem Q4)" và sơ đồ chưa có bước này; Q4 đã duyệt cho mở lại | Theo **BR-04, JOB-03 AC5**: có `POST /jobs/:id/reopen` | Sơ đồ và bảng business-analysis 5.1 |
| OQ-09 | business-analysis 4.6 (UC-06) ↔ AI-03 AC0 | UC-06 tiền điều kiện "Ứng viên đã đăng nhập (xem Q1)"; Q1 đã duyệt cho khách dùng | Theo **AI-03 AC0**: `GET /search/jobs` là `@Public` | Tiền điều kiện UC-06 |
| OQ-10 ✔ | JOB-02 AC2, erd.md `jobs.deadline` ("ở tương lai") ↔ W11, business-analysis 5.1, JOB-03 AC4 ("≥ hôm nay") | Không rõ hạn nộp bằng **hôm nay** có hợp lệ khi tạo/đăng không | **≥ hôm nay** theo giờ Việt Nam, vì JOB-03 AC4 định nghĩa "còn hạn" là `deadline ≥ hôm nay` và tin nhận đơn tới hết ngày đó; nếu chỉ nhận "sau hôm nay" thì không đăng được tin hạn trong ngày dù tin đó vẫn "còn hạn". PATCH chỉ kiểm tra khi có `deadline` trong body | Câu chữ JOB-02 AC2 và erd.md |
| OQ-11 | AI-03 AC3 ("dùng embedding **CV mặc định**") ↔ W04 (nút "Việc hợp với CV này" trên **từng** CV) | Hai nguồn chọn CV khác nhau | `GET /search/jobs/match-my-cv` nhận `cvId` **tuỳ chọn**, mặc định là CV mặc định. Phục vụ được cả hai mà không thêm endpoint | Thêm ý vào AI-03 AC3, hoặc bỏ nút trên W04 |

### 5.2. Tài liệu nguồn chưa nói rõ

| Mã | Vấn đề | Quyết định tạm và lý do | Cần sửa nếu duyệt |
|---|---|---|---|
| OQ-04 ✔ | Access token của người bị khoá: ADMIN-01 AC1 chỉ thu hồi refresh token; JWT stateless còn hiệu lực tới 15 phút | Chấp nhận cửa sổ ≤ 15 phút, guard không tra DB mỗi request (giữ kiến trúc stateless của architecture 5.4). Nếu cần chặn ngay: guard kiểm tra `status` (thêm một truy vấn theo khoá chính mỗi request) | Ghi vào ADMIN-01 hoặc architecture 7 |
| OQ-05 ✔ | Architecture 5.4 chỉ nói từ chối khi `Origin` "không nằm trong danh sách"; không nói khi **thiếu** `Origin` | **Đã chốt (2026-12-10):** thiếu `Origin` cũng từ chối (`403 ORIGIN_NOT_ALLOWED`). Trình duyệt luôn gửi `Origin` với `POST` cross-origin. Hệ quả: gọi `/auth/refresh`, `/auth/logout` bằng curl hoặc Swagger UI (origin `api.<domain>`) bị chặn — đăng nhập qua Swagger vẫn được vì dùng access token trong body | Đã cập nhật architecture 5.4 (bản 0.7) |
| OQ-07 ✔ | Định dạng lỗi (architecture 6) không có chỗ cho dữ liệu máy đọc ngoài `details`, trong khi APP-03 AC2 cần "trả kèm trạng thái hiện tại" | **Đã chốt:** thêm field tuỳ chọn `meta` vào định dạng lỗi; `INVALID_STATUS_TRANSITION` trả `meta.currentStatus` (1.5). (Phương án đã bỏ: đặt vào `details`, lệch nghĩa vì `details` dành cho lỗi theo trường) | Đã cập nhật architecture 6 (bản 0.5) |
| OQ-12 ✔ | APP-05 AC3 đặt việc tự chuyển `REVIEWING` vào hành động "mở chi tiết", tức một `GET` có ghi dữ liệu. Rủi ro: TanStack Query prefetch đơn kế tiếp cho nút Trước / Sau, hoặc refetch khi focus, sẽ đánh dấu đơn chưa thực sự được xem | **Đã chốt:** `GET /applications/:id` chỉ đọc; thêm `POST /applications/:id/open`, frontend gọi khi W13 hiển thị đơn. Không thêm tính năng, chỉ tách hành động ghi khỏi `GET` | Không (đã phản ánh ở mục 3.7) |
| OQ-13 | APP-05 AC5 (nút Trước / Sau) và Q8 ghi "không cần API mới, dùng thứ tự của W12"; nhưng danh sách phân trang tối đa 100/trang | Frontend giữ danh sách và bộ lọc hiện tại, đơn ở ranh giới trang thì tải trang kế tiếp. API chỉ cam kết **thứ tự ổn định** (điểm, rồi `createdAt`, rồi `id`) | Không |
| OQ-14 ✔ | W13 hiện "Chấm lại" khi "tin đã sửa sau lần chấm", nhưng erd.md không lưu đơn được chấm theo nội dung tin nào; `jobs.updated_at` đổi cả khi chỉ đổi trạng thái | Thêm `jobContentHash` (hash cùng nội dung dùng cho `embedding_hash`) vào `match_result` khi chấm; `match.isStale = jobContentHash ≠ hash hiện tại`. Đơn chưa có trường này coi là không lỗi thời | erd.md `match_result` |
| OQ-15 ✔ | AI-01 AC2/AC4 cần phân biệt "PDF ảnh scan" (không parse lại) với lỗi khác, nhưng erd.md chỉ có `ai_error text` | **Đã chốt:** thêm cột `ai_error_code` lưu mã (mục 2.2) cho `cvs`, `applications`, `cv_suggestions`; `ai_error` giữ câu tiếng Việt. API dùng mã để tính `canReparse` | Ghi chú cột `ai_error` ở erd.md |
| OQ-16 ✔ | AI-04 không nói điều kiện của CV và tin, và có tính lượt khi trùng cache hay không | CV phải `DONE` (prompt cần `ParsedCv` — architecture 3.3); tin phải đang nhận đơn (gợi ý để sửa trước khi nộp, UC-11 A3). Mọi lần tạo hợp lệ đều tính lượt, kể cả cache hit (đơn giản, chặn spam). Thêm `remainingToday` vì W06 hiện "Còn 8/10 lượt" | AI-04 (bản 1.x, làm rõ) |
| OQ-17 | erd.md chưa định nghĩa cấu trúc `cvs.parsed` và `cv_suggestions.result` | Dùng cấu trúc tạm ở 3.6 (theo AI-01 AC1, AI-04 AC1). Chốt cùng schema Zod ở S4-05 và S7-06, cập nhật lại tài liệu này | erd.md (thêm cấu trúc JSON như `match_result`) |
| OQ-18 ✔ | APP-07, architecture 5.5 không nói: một tin có nhiều link cùng lúc không; sao chép lại link cũ thế nào khi DB chỉ có hash; link còn chạy không khi tin bị admin ẩn | Cho nhiều link; token chỉ trả lúc tạo (muốn sao chép lại thì tạo link mới, thu hồi link cũ nếu cần); tin bị ẩn vẫn phục vụ link vì ẩn là để gỡ khỏi tìm kiếm công khai, còn link chỉ gửi người recruiter chọn | Ghi vào APP-07 hoặc architecture 5.5 |
| OQ-19 | AI-03 không nói ngưỡng tương đồng; không có ngưỡng thì `total` của tìm theo mô tả luôn bằng số tin có embedding khớp bộ lọc (W01 "128 việc") | Không có ngưỡng ở MVP: trả danh sách xếp hạng, `total` là số tin khớp bộ lọc có embedding. Chỉ hỗ trợ sắp theo độ tương đồng. Đo lại chất lượng ở S7-03 | Có thể thêm ngưỡng sau S7-03 |
| OQ-20 | JOB-05 nói "lọc theo địa điểm, khoảng lương" nhưng không nói cách so khớp; erd.md có `currency` nhưng không nói giá trị nào hợp lệ | `location`: chứa chuỗi, không phân biệt hoa thường (địa điểm là text tự do). Lương: tin khớp khi khoảng của tin giao khoảng tìm (`salary_max ≥ salaryMin` và `salary_min ≤ salaryMax`, đầu thiếu coi như mở); có lọc lương thì loại tin không ghi lương. `currency` chỉ nhận `VND` ở MVP | Ghi vào JOB-05 |
| OQ-21 | JOB-01 và erd.md không có ràng buộc độ dài cho company | Dùng giới hạn tạm ở 3.3 (`name` 2–150, `description` ≤ 5.000, `website`/`address` ≤ 255) | erd.md `companies` |
| OQ-22 ✔ | CV-01 AC2 "chọn được 1 CV mặc định" không nói CV đầu tiên có tự thành mặc định không, xoá CV mặc định thì sao | CV đầu tiên (khi chưa có mặc định) tự thành mặc định để W05 chọn sẵn được. Xoá CV mặc định thì không tự chọn CV khác; W05 khi đó không chọn sẵn, "Việc hợp với CV" trả `422 DEFAULT_CV_REQUIRED` | Ghi vào CV-01 |
| OQ-23 ✔ | ADMIN-01 không nói admin có khoá được admin khác (hoặc chính mình) không | Không: `422 CANNOT_LOCK_ADMIN`, tránh tự khoá mất quyền quản trị duy nhất. Khoá/ẩn lặp lại là idempotent | Ghi vào ADMIN-01 |
| OQ-24 | `GET /jobs/:id` cần biết ứng viên đã nộp chưa (W02 "Đã ứng tuyển ▸") nhưng là endpoint `@Public`; architecture 7 chỉ có "guard global + `@Public`" | Thêm chế độ **xác thực tuỳ chọn** cho guard: không có token → khách; có token hợp lệ → điền `viewerHasApplied`; token sai → `401`. Cùng chế độ dùng cho `GET /search/jobs` (phân biệt khách để áp giới hạn 20 lần/giờ) | architecture 7 (bảng xác thực) |
| OQ-25 | architecture 6 chỉ có một kiểu phân trang | Danh sách có giới hạn cứng nhỏ trả `{ data }` không có `meta`: CV (≤ 5), việc hợp với CV (20), link chia sẻ, trang chia sẻ. Trang chia sẻ không phân trang vì số đơn `SHORTLISTED` của một tin nhỏ | architecture 6 |
| OQ-26 | Tên header rate limit và CORS expose header chưa có ở tài liệu nào | Dùng tên mặc định của `@nestjs/throttler` và `Access-Control-Expose-Headers` ở 1.2; tên header đã kiểm tra ở S0-07 với `@nestjs/throttler` 6.8.0 (mục 1.8), kiểm tra lại khi cài ở S7-07 | Không |
| OQ-27 | APP-04 không nói lọc khoảng điểm xử lý đơn chưa có điểm thế nào, và thứ tự giữa các đơn chưa có điểm | Có lọc điểm thì loại đơn chưa có điểm; các đơn chưa có điểm xếp theo `createdAt` tăng dần (nộp trước xem trước) | Không |
| OQ-28 | ADMIN-03 (Could) chưa có AC (requirements mục 9) | `GET /admin/stats` ở 3.9 là bản **tạm**, chỉ dựa vào câu chữ story. Viết AC khi đưa vào S8 rồi sửa lại endpoint | requirements ADMIN-03 |
| OQ-29 | APP-02 AC2 và erd.md dùng nhãn "Cao / Trung bình / Thấp" nhưng không có enum | API dùng `fit.level: 'HIGH' \| 'MEDIUM' \| 'LOW'` (tính khi đọc, không lưu DB, nên không có trong erd.md mục 2). Tên tiếng Việt do frontend và template email ánh xạ, giống tên trạng thái ở APP-02 AC3 | Ghi chú enum tính toán vào erd.md |
| OQ-30 | Polling 2–3 giây (ADR-007) cộng thao tác khác có thể chạm giới hạn chung 100/phút/IP, nhất là khi nhiều người dùng chung IP (mạng trường, NAT) | Giữ 100/phút theo architecture 7; frontend dừng polling khi tab ẩn và khi mọi bản ghi đã `DONE`/`FAILED`. Theo dõi `429 RATE_LIMITED` trong log khi demo | Không |
| OQ-31 | AUTH-06 và erd.md không có định dạng số điện thoại | Tạm: 8–20 ký tự gồm chữ số, khoảng trắng và dấu `+`; không chuẩn hoá | erd.md `users.phone` |

### 5.3. Những chỗ tài liệu này thêm so với nguồn

Không có tính năng mới; các phần dưới là chi tiết hợp đồng mà nguồn chưa ghi, mỗi phần truy được về story hoặc wireframe:

- Field tính toán phục vụ màn hình: `isExpired`, `isAcceptingApplications`, `viewerHasApplied` (W02, W10, JOB-04 AC2); `scoredApplicationCount` (W11, JOB-03 AC6); `canReparse` (W04, AI-01 AC4); `allowedTransitions` (W13, BR-05); `match.isStale` (W13, AI-02 AC3); `remainingToday` (W06, AI-04 AC2).
- Endpoint `GET /cvs/:id/download-url` tách khỏi `GET /cvs/:id` để không ký URL mỗi lần polling (CV-01 AC3).
- `GET /me/jobs/:id` tách khỏi `GET /jobs/:id` vì người xem công khai và recruiter nhận dữ liệu khác nhau (tin `DRAFT`, số đơn).
- `GET /admin/jobs` (W15 cần danh sách để chọn tin gỡ) và `GET /jobs/:jobId/shortlist-shares` (W12 "xem số lần đã mở").
- Mã lỗi AI riêng (mục 2.2) và quy ước `201` / `202` cho tác vụ nền (1.9).
- Field tuỳ chọn `meta` trong định dạng lỗi (OQ-07) và endpoint `POST /applications/:id/open` (OQ-12).
- Cột `ai_error_code` và `match_result.jobContentHash` trong DB (OQ-14, OQ-15), đã ghi vào erd.md bản 0.4.
