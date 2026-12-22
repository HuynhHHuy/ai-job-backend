# ERD: AI Job Platform

Ngày: 2026-12-09 · Phiên bản: 0.5 (khớp migration S1-01: `refresh_tokens.replaced_by_id` dùng `SET NULL`, độ dài `users.full_name` kiểm tra ở API) · Trạng thái: chờ duyệt · Liên quan: [requirements.md](requirements.md), [architecture.md](architecture.md)

CSDL: PostgreSQL 17 + extension `vector` (pgvector) và `pg_trgm`. Schema quản lý bằng Prisma migration; cột `vector` và index HNSW tạo bằng SQL thô trong migration.

## 1. Sơ đồ

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'primaryColor': '#eff6ff', 'primaryBorderColor': '#2563eb', 'primaryTextColor': '#0f172a', 'lineColor': '#64748b', 'secondaryColor': '#f8fafc', 'tertiaryColor': '#f1f5f9'}}}%%
erDiagram
    users ||--o{ refresh_tokens : "có"
    users ||--o| companies : "sở hữu (recruiter)"
    companies ||--o{ jobs : "đăng"
    users ||--o{ jobs : "tạo"
    users ||--o{ cvs : "upload (candidate)"
    users ||--o{ applications : "nộp (candidate)"
    jobs ||--o{ applications : "nhận"
    cvs ||--o{ applications : "được dùng trong"
    applications ||--o{ application_status_history : "lịch sử"
    users ||--o{ application_status_history : "thay đổi"
    cvs ||--o{ cv_suggestions : "được gợi ý"
    jobs ||--o{ cv_suggestions : "theo tin"
    users ||--o{ audit_logs : "thực hiện"
    jobs ||--o{ shortlist_shares : "chia sẻ danh sách rút gọn"
    users ||--o{ shortlist_shares : "tạo link"

    users {
        uuid id PK
        citext email UK
        text password_hash
        user_role role
        user_status status
        text full_name
        text phone
        timestamptz created_at
        timestamptz updated_at
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        uuid family_id
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id FK
        text user_agent
        inet ip
        timestamptz created_at
    }
    companies {
        uuid id PK
        uuid owner_id FK,UK
        text name
        text description
        text website
        text address
        company_size size
        timestamptz created_at
        timestamptz updated_at
    }
    jobs {
        uuid id PK
        uuid company_id FK
        uuid created_by FK
        text title
        text description
        text requirements
        text_array required_skills
        text_array nice_to_have_skills
        text location
        work_mode work_mode
        job_level level
        int salary_min
        int salary_max
        char3 currency
        date deadline
        job_status status
        timestamptz published_at
        timestamptz hidden_at
        text hidden_reason
        timestamptz deleted_at
        vector_768 embedding
        text embedding_model
        text embedding_hash
        timestamptz created_at
        timestamptz updated_at
    }
    cvs {
        uuid id PK
        uuid candidate_id FK
        text file_key UK
        text file_name
        int file_size
        char64 file_sha256
        text raw_text
        jsonb parsed
        vector_768 embedding
        text embedding_model
        ai_status ai_status
        text ai_error
        text ai_error_code
        timestamptz ai_updated_at
        bool is_default
        timestamptz hidden_at
        timestamptz created_at
        timestamptz updated_at
    }
    applications {
        uuid id PK
        uuid job_id FK
        uuid candidate_id FK
        uuid cv_id FK
        text cover_letter
        application_status status
        smallint match_score
        jsonb match_result
        ai_status ai_status
        text ai_error
        text ai_error_code
        timestamptz ai_updated_at
        timestamptz created_at
        timestamptz updated_at
    }
    application_status_history {
        uuid id PK
        uuid application_id FK
        application_status from_status
        application_status to_status
        uuid changed_by FK
        timestamptz changed_at
    }
    cv_suggestions {
        uuid id PK
        uuid cv_id FK
        uuid job_id FK
        uuid candidate_id FK
        ai_status ai_status
        jsonb result
        text ai_error
        text ai_error_code
        timestamptz created_at
        timestamptz updated_at
    }
    ai_cache {
        uuid id PK
        ai_task task
        char64 input_hash
        text model
        text prompt_version
        jsonb output
        timestamptz created_at
    }
    ai_calls {
        uuid id PK
        ai_task task
        text provider
        text model
        bool cache_hit
        bool success
        int latency_ms
        int tokens_in
        int tokens_out
        text error_code
        uuid user_id FK
        timestamptz created_at
    }
    audit_logs {
        uuid id PK
        uuid actor_id FK
        text action
        text target_type
        uuid target_id
        jsonb data
        timestamptz created_at
    }
    shortlist_shares {
        uuid id PK
        uuid job_id FK
        uuid created_by FK
        char64 token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
        int view_count
        timestamptz last_viewed_at
        timestamptz created_at
    }
```

`ai_cache` và `ai_calls` không có quan hệ khoá ngoại bắt buộc với bảng nghiệp vụ: cache tra theo hash nội dung, `ai_calls` chỉ để thống kê.

## 2. Kiểu enum

| Enum | Giá trị | Liên quan |
|---|---|---|
| `user_role` | `CANDIDATE`, `RECRUITER`, `ADMIN` | AUTH-01, AUTH-05 |
| `user_status` | `ACTIVE`, `LOCKED` | AUTH-02 AC3, ADMIN-01 |
| `company_size` | `S_1_10`, `S_11_50`, `S_51_200`, `S_201_1000`, `S_1000_PLUS` | JOB-01 |
| `work_mode` | `ONSITE`, `HYBRID`, `REMOTE` | JOB-02 |
| `job_level` | `INTERN`, `FRESHER`, `JUNIOR`, `MIDDLE`, `SENIOR`, `LEAD` | JOB-02 |
| `job_status` | `DRAFT`, `OPEN`, `CLOSED` | BR-04 |
| `application_status` | `SUBMITTED`, `REVIEWING`, `SHORTLISTED`, `HIRED`, `REJECTED`, `WITHDRAWN` | BR-05 |
| `ai_status` | `PENDING`, `PROCESSING`, `DONE`, `FAILED` | Quy tắc chung epic AI |
| `ai_task` | `PARSE_CV`, `MATCH`, `EMBED`, `SUGGEST` | AI-01 → AI-04 |

## 3. Chi tiết bảng

Quy ước chung: khoá chính `uuid` (UUID v7, sinh ở ứng dụng để có thứ tự theo thời gian); thời gian kiểu `timestamptz` (UTC); tên bảng và cột `snake_case` (Prisma dùng `@@map`/`@map`).

Cột lỗi AI ở `cvs`, `applications`, `cv_suggestions`: khi `ai_status = FAILED`, `ai_error_code` lưu mã máy đọc được (`AI_CV_NO_TEXT`, `AI_FAILED`, `AI_CV_NOT_PARSED`, danh mục ở [api-spec.md](api-spec.md) mục 2.2), `ai_error` lưu câu tiếng Việt hiển thị cho người dùng. Cả hai về null khi chạy lại. Mã dùng để phân biệt PDF không có chữ (không parse lại được) với lỗi khác (AI-01 AC2, AC4).

### users
| Cột | Ràng buộc | Ghi chú |
|---|---|---|
| `email` | `citext`, unique, not null | Không phân biệt hoa thường (AUTH-01 AC1) |
| `password_hash` | not null | argon2id; không bao giờ select ra API |
| `role` | not null | Không đổi sau khi tạo (BR-01) |
| `status` | default `ACTIVE` | |
| `full_name` | not null; 2–100 ký tự kiểm tra ở API (Zod) | |
| `phone` | null | |

### refresh_tokens
Lưu **hash SHA-256** của refresh token, không lưu token gốc.
| Cột | Ghi chú |
|---|---|
| `family_id` | Mọi token sinh ra từ một lần đăng nhập chung một family, dùng để truy vết rotation. Token đã bị thay mà bị dùng lại → thu hồi **mọi** refresh token của user, không chỉ family đó (AUTH-03 AC2) |
| `revoked_at` | Khác null là đã thu hồi (đăng xuất, đổi mật khẩu, khoá tài khoản) |
| `replaced_by_id` | Token mới thay thế khi rotation |

Index: `(user_id)`, `(family_id)`. Bản ghi hết hạn quá 30 ngày được job định kỳ xoá.

### companies
- `owner_id` unique → mỗi recruiter đúng 1 company (BR-02). Kiểm tra `role = RECRUITER` ở tầng service.

### jobs
| Cột | Ràng buộc | Ghi chú |
|---|---|---|
| `title` | 5–150 ký tự | JOB-02 AC3 |
| `description` | ≤ 10.000 ký tự | |
| `required_skills` | `text[]`, not null, 1–15 phần tử | Kỹ năng bắt buộc (JOB-02 AC4). Chuẩn hoá chữ thường |
| `nice_to_have_skills` | `text[]`, default `{}`, ≤ 15 phần tử | Kỹ năng cộng điểm. Không trùng với `required_skills` (kiểm tra ở service) |
| `salary_min`, `salary_max` | null, `CHECK (salary_min <= salary_max)` | Đơn vị: `currency`, mặc định `VND` |
| `deadline` | `date`, not null | Ngày theo giờ Việt Nam; tin nhận đơn tới hết ngày đó (JOB-03 AC4, BR-08). Kiểm tra `deadline >= :today_vn` ở service khi tạo, sửa, đăng và mở lại tin |
| `published_at` | | Ghi lần đầu chuyển `OPEN`; dùng sắp xếp "mới nhất". Mở lại tin (`CLOSED → OPEN`, JOB-03 AC5) không đổi giá trị này |
| `hidden_at`, `hidden_reason` | | Admin gỡ tin (ADMIN-02) |
| `deleted_at` | | Xoá mềm (JOB-03 AC3) |
| `embedding` | `vector(768)`, null | Tạo nền khi `OPEN` hoặc sửa nội dung (AI-03 AC1) |
| `embedding_model` | | Tên model + số chiều, ví dụ `gemini-embedding-001@768`; truy vấn chỉ so vector cùng model. `null` khi chưa embed hoặc nội dung vừa sửa, `maintenance` sẽ đẩy lại |
| `embedding_hash` | | Hash nội dung đã embed; trùng thì bỏ qua |

Index:
- `(company_id, status)` cho danh sách tin của recruiter.
- Partial index `(published_at DESC) WHERE status = 'OPEN' AND deleted_at IS NULL AND hidden_at IS NULL` cho trang tìm việc.
- GIN `gin_trgm_ops` trên `title` và `description` (dùng được trực tiếp cho `ILIKE`), GIN trên `required_skills` và `nice_to_have_skills` cho tìm từ khoá (JOB-05 AC3). Index trên `description` khá lớn; đo lại ở S7-03 với 10.000 tin, nếu không đạt NFR-01 thì chuyển sang cột `tsvector` sinh tự động (cấu hình `simple` + `unaccent`) kèm GIN.
- Partial index HNSW `embedding vector_cosine_ops` `WHERE status = 'OPEN' AND deleted_at IS NULL AND hidden_at IS NULL` cho semantic search (AI-03). Truy vấn bật `hnsw.iterative_scan = strict_order`, vì HNSW mặc định chỉ trả `ef_search` (40) dòng trước khi lọc và phân trang.

"Tin hiển thị với ứng viên" = `status = 'OPEN' AND deadline >= :today_vn AND deleted_at IS NULL AND hidden_at IS NULL`, trong đó `:today_vn` là ngày hiện tại theo `Asia/Ho_Chi_Minh`, tính ở backend và truyền vào query (không dùng `CURRENT_DATE` của DB vì DB chạy UTC).

### cvs
Mỗi lần upload là một bản ghi mới và **không sửa file sau đó**, nhờ vậy đơn luôn giữ đúng bản CV lúc nộp (BR-07). Chỉ các cột kết quả AI (`raw_text`, `parsed`, `embedding`, `ai_*`), `is_default` và `hidden_at` được cập nhật; `updated_at` theo dõi các lần đó.
| Cột | Ghi chú |
|---|---|
| `file_key` | Key trong object storage: `cvs/{candidate_id}/{cv_id}.pdf` |
| `file_sha256` | Hash file; dùng làm khoá cache khi parse |
| `raw_text` | Text trích từ PDF trong worker (bản gốc, chưa che) |
| `parsed` | JSON kết quả AI-01, đã qua validate schema. `email`, `phone` lấy bằng regex, các trường khác từ LLM (NFR-11) |
| `embedding` | Embedding của CV, dùng cho "việc hợp với CV của tôi" (AI-03 AC3) |
| `is_default` | Partial unique index `(candidate_id) WHERE is_default` → mỗi ứng viên 1 CV mặc định |
| `hidden_at` | Ứng viên "xoá" CV đã dùng trong đơn → chỉ ẩn (CV-02 AC1). CV chưa dùng thì xoá hẳn cả file |

Giới hạn 5 CV mỗi ứng viên (CV-01 AC2): đếm các CV chưa ẩn, kiểm tra trong transaction ở service.

### applications
| Cột | Ràng buộc | Ghi chú |
|---|---|---|
| `(job_id, candidate_id)` | unique | BR-03; vi phạm → `409` |
| `cover_letter` | ≤ 2.000 ký tự, null | |
| `match_score` | `CHECK (match_score BETWEEN 0 AND 100)`, null | Null khi chưa chấm |
| `match_result` | jsonb | Kết quả AI-02 AC1, cấu trúc ở dưới |
| `ai_status` | default `PENDING` | |

Cấu trúc `match_result` (validate bằng schema Zod, có `prompt_version`):

```json
{
  "subScores": { "skills": 90, "experience": 70, "education": 85, "level": 95 },
  "strengths": ["..."],
  "gaps": ["..."],
  "matchedSkills": ["nodejs", "sql"],
  "missingRequiredSkills": [],
  "missingNiceToHaveSkills": ["docker"],
  "summary": "...",
  "promptVersion": "match-v2",
  "jobContentHash": "..."
}
```

`jobContentHash` là hash nội dung tin tại lúc chấm (cùng cách tính với `jobs.embedding_hash`). Khác hash hiện tại của tin → kết quả đã lỗi thời, API trả `match.isStale = true` để recruiter chấm lại (AI-02 AC3). Kết quả cũ không có trường này coi là không lỗi thời.

Mức phù hợp hiển thị cho ứng viên (APP-02 AC2) **không lưu**, tính khi đọc từ `match_score`: Cao ≥ 75, Trung bình 50–74, Thấp < 50. Ứng viên chỉ nhận mức này và `missingRequiredSkills` + `missingNiceToHaveSkills`; API không trả các trường khác cho ứng viên.

Index: `(job_id, match_score DESC NULLS LAST)` cho APP-04; `(job_id, status)` để đếm đơn mới cho JOB-04 AC1 và lọc theo trạng thái; `(candidate_id, created_at DESC)` cho APP-02; `(cv_id)` để tìm đơn cần chấm lại khi CV parse lại (AI-01 AC4); `(ai_status, ai_updated_at)` cho job dọn bản ghi kẹt (NFR-04). Bảng `cvs` cũng có index `(ai_status, ai_updated_at)`.

### application_status_history
Ghi mỗi lần đổi trạng thái đơn, trong cùng transaction với việc cập nhật `applications.status` (APP-05 AC1). Bản ghi đầu tiên có `from_status = null`, `to_status = SUBMITTED`.

### cv_suggestions
Kết quả gợi ý sửa CV (AI-04). Giới hạn 10 lần/ngày tính bằng bộ đếm Redis, không đếm trong DB; tương tự cho giới hạn chấm lại (AI-02 AC3), chấm lại tất cả 1 lần/tin/ngày (JOB-03 AC6) và parse lại (AI-01 AC4). Index `(candidate_id, created_at DESC)`, `(cv_id, job_id)`.

### ai_cache
Unique `(task, input_hash, model, prompt_version)`. `input_hash` = SHA-256 của đầu vào đã chuẩn hoá:
- `PARSE_CV`: `file_sha256`
- `MATCH`: hash(`cv.parsed` + nội dung JD)
- `EMBED`: hash(văn bản cần embed)
- `SUGGEST`: hash(`cv.parsed` + nội dung JD)

Đổi model hoặc sửa prompt (tăng `prompt_version`) thì cache cũ tự không còn khớp. Bản ghi cũ hơn 90 ngày được xoá định kỳ (queue `maintenance`).

### ai_calls
Mỗi lần `AiService` chạy một tác vụ AI ghi 1 dòng (kể cả cache hit và lỗi), dù chạy trong worker hay trong API (embedding câu truy vấn khi tìm theo ngữ nghĩa). Dùng cho thống kê (ADMIN-03) và giới hạn cứng số lần gọi LLM mỗi ngày (NFR-17: đếm các dòng `cache_hit = false` trong ngày theo giờ Việt Nam). Index `(created_at)`, `(task, created_at)`.

### audit_logs
Hành động quản trị và thao tác nhạy cảm: khoá/mở khoá tài khoản, ẩn/bỏ ẩn tin (ADMIN-02 AC1), đổi mật khẩu, tạo/thu hồi link danh sách rút gọn. `action` dạng `user.lock`, `job.hide`, `job.unhide`, `shortlist.share`, `shortlist.revoke`.

### shortlist_shares
Link chỉ đọc gửi trưởng nhóm kỹ thuật (APP-07).
| Cột | Ghi chú |
|---|---|
| `token_hash` | SHA-256 của token ngẫu nhiên 32 byte trong link; DB không lưu token gốc (giống refresh token) |
| `expires_at` | `created_at` + 7 ngày (APP-07 AC1) |
| `revoked_at` | Recruiter thu hồi; khác null hoặc đã hết hạn → `404` |
| `view_count`, `last_viewed_at` | Recruiter biết link đã được mở chưa |

Danh sách ứng viên **không chụp lại** lúc tạo link: mỗi lần mở link đọc các đơn đang `SHORTLISTED` của tin đó. Index `(job_id)`.

## 4. Xoá dữ liệu

| Đối tượng | Cách xoá |
|---|---|
| User | Không xoá trong MVP; chỉ khoá |
| Job | Xoá mềm (`deleted_at`); tin đã có đơn chỉ được đóng |
| CV | Đã dùng trong đơn → ẩn (`hidden_at`); chưa dùng → xoá bản ghi và file |
| Application | Không xoá; ứng viên rút đơn → `WITHDRAWN` |
| Shortlist share | Không xoá; thu hồi bằng `revoked_at`; bản ghi hết hạn quá 90 ngày được xoá định kỳ |

Khoá ngoại dùng `ON DELETE RESTRICT` mặc định; riêng `refresh_tokens.user_id` và `cv_suggestions.cv_id` dùng `CASCADE`, còn `refresh_tokens.replaced_by_id` dùng `SET NULL`: job dọn token hết hạn xoá được token đang được token khác trỏ tới, chỉ mất liên kết truy vết rotation.

## 5. Lưu ý về embedding

- Model mặc định `gemini-embedding-001`. Model này trả **3072 chiều** theo mặc định; hệ thống gọi với `outputDimensionality = 768` để tiết kiệm bộ nhớ và dùng được index HNSW (kiểu `vector` của pgvector chỉ index HNSW tới 2.000 chiều; muốn dùng 3072 chiều phải chuyển sang `halfvec`).
- Vector rút gọn (768) không được model chuẩn hoá sẵn: `AiService` chuẩn hoá L2 trước khi lưu, để khoảng cách cosine ổn định.
- Đổi model hoặc số chiều thì cần migration đổi cột, cập nhật `embedding_model` và chạy lại embedding cho toàn bộ tin và CV (script S7-05).
- Văn bản đem đi embed: với tin là `title + required_skills + nice_to_have_skills + requirements + description` (cắt theo giới hạn token của model); với CV là `summary + skills + kinh nghiệm` lấy từ `parsed`.
- Embedding không gửi email, số điện thoại của ứng viên (NFR-11).
