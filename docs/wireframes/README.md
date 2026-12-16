# Luồng màn hình và wireframe

Ngày: 2026-12-07 · Phiên bản: 0.2 (BA-08: cập nhật theo quyết định BA-07) · Trạng thái: chờ duyệt · Liên quan: [business-analysis.md](../business-analysis.md), [requirements.md](../requirements.md)

Wireframe ở **mức phác thảo**: chỉ cho biết màn hình có gì, bố cục đại khái và hành động nào dẫn đi đâu. Không quyết định màu sắc, font hay khoảng cách — phần đó làm khi dựng UI với shadcn/ui.

Ký hiệu trong wireframe: `[Nút]`, `[▼ Ô chọn]`, `( ) / (•)` radio, `[ ] / [x]` checkbox, `____` ô nhập, `▸` link. Wireframe đã theo các quyết định ở requirements.md mục 8 (BA-07); mã story/AC trong ghi chú chỉ ra yêu cầu tương ứng.

## 1. Danh sách màn hình

| Mã | Màn hình | Đường dẫn | Ai dùng | Use case | Story | Wireframe |
|---|---|---|---|---|---|---|
| W01 | Tìm việc (trang chủ) | `/` | Khách, ứng viên | UC-05, UC-06, UC-07 | JOB-05, AI-03 | ✔ |
| W02 | Chi tiết tin | `/jobs/[id]` | Khách, ứng viên | UC-04 | JOB-06 | ✔ |
| W03 | Đăng nhập / Đăng ký | `/login`, `/register` | Khách | UC-01, UC-02 | AUTH-01, AUTH-02 | ✔ |
| W04 | CV của tôi | `/me/cvs` | Ứng viên | UC-08, UC-09 | CV-01, CV-02, AI-01 | ✔ |
| W05 | Nộp đơn (hộp thoại trên W02) | — | Ứng viên | UC-11 | APP-01 | ✔ |
| W06 | Gợi ý sửa CV | `/me/suggestions/[id]` | Ứng viên | UC-10 | AI-04 | ✔ |
| W07 | Đơn của tôi | `/me/applications` | Ứng viên | UC-12, UC-13 | APP-02, APP-03 | ✔ |
| W08 | Tài khoản | `/account` | Mọi người dùng | UC-03 | AUTH-06 | |
| W09 | Hồ sơ công ty | `/recruiter/company` | Nhà tuyển dụng | UC-14 | JOB-01 | |
| W10 | Tin của tôi | `/recruiter/jobs` | Nhà tuyển dụng | UC-16 | JOB-04 | ✔ |
| W11 | Tạo / sửa tin | `/recruiter/jobs/new`, `/recruiter/jobs/[id]/edit` | Nhà tuyển dụng | UC-15 | JOB-02, JOB-03 | ✔ |
| W12 | Danh sách ứng viên của tin | `/recruiter/jobs/[id]/applicants` | Nhà tuyển dụng | UC-17 | APP-04, AI-02 | ✔ |
| W13 | Chi tiết đơn | `/recruiter/applications/[id]` | Nhà tuyển dụng | UC-17, UC-18 | APP-05, AI-02 | ✔ |
| W14 | Quản lý người dùng | `/admin/users` | Admin | UC-19 | ADMIN-01 | |
| W15 | Quản lý tin (gỡ tin) | `/admin/jobs` | Admin | UC-20 | ADMIN-02 | |
| W16 | Thống kê | `/admin/stats` | Admin | UC-21 | ADMIN-03 | |
| W17 | Danh sách rút gọn (link chia sẻ) | `/shared/shortlist/[token]` | Trưởng nhóm kỹ thuật, không cần đăng nhập | — | APP-07 | |

Màn hình không có wireframe (W08, W09, W14–W17) là form hoặc bảng đơn giản, dựng thẳng từ component có sẵn.

**Thành phần dùng chung trên mọi trang:** thanh trên cùng có logo (về W01), menu theo vai trò, tên người dùng kèm menu "Tài khoản / Đăng xuất". Khách thấy `[Đăng nhập] [Đăng ký]`.

## 2. Luồng màn hình theo vai trò

### 2.1. Khách và ứng viên

```mermaid
flowchart LR
    W01[W01 Tìm việc]:::pub --> W02[W02 Chi tiết tin]:::pub
    W02 -- Ứng tuyển, chưa đăng nhập --> W03[W03 Đăng nhập / Đăng ký]:::auth
    W03 -- quay lại tin --> W02
    W02 -- Ứng tuyển --> W05[W05 Hộp thoại nộp đơn]:::core
    W05 -- Gợi ý sửa CV --> W06[W06 Gợi ý sửa CV]:::ai
    W06 -- Upload bản đã sửa --> W05
    W05 -- Nộp thành công --> W07[W07 Đơn của tôi]:::core
    W07 --> W02
    MENU{{Menu ứng viên}}:::nav --> W01 & W04[W04 CV của tôi]:::ai & W07 & W08[W08 Tài khoản]:::core
    W04 -- Việc hợp với CV này --> W01

    classDef pub fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef auth fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef nav fill:#f1f5f9,stroke:#64748b,color:#1e293b
```

### 2.2. Nhà tuyển dụng

```mermaid
flowchart LR
    LOGIN[W03 Đăng nhập]:::auth --> CHECK{Đã có công ty?}:::nav
    CHECK -- Chưa --> W09[W09 Hồ sơ công ty]:::core
    W09 --> W10
    CHECK -- Rồi --> W10[W10 Tin của tôi]:::core
    W10 -- Tạo tin --> W11[W11 Tạo / sửa tin]:::core
    W11 -- Lưu nháp / Đăng --> W10
    W10 -- Xem ứng viên --> W12[W12 Danh sách ứng viên]:::ai
    W12 -- Mở đơn --> W13[W13 Chi tiết đơn]:::ai
    W13 -- Đơn tiếp theo / Quay lại --> W12
    W10 -- Sửa --> W11

    classDef auth fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef nav fill:#f1f5f9,stroke:#64748b,color:#1e293b
```

### 2.3. Admin

```mermaid
flowchart LR
    LOGIN[W03 Đăng nhập]:::auth --> W16[W16 Thống kê]:::admin
    W16 --- W14[W14 Quản lý người dùng]:::admin
    W16 --- W15[W15 Quản lý tin]:::admin

    classDef auth fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef admin fill:#fce7f3,stroke:#db2777,color:#831843
```

Sau đăng nhập, mỗi vai trò vào trang đầu của mình: ứng viên → W01, nhà tuyển dụng → W10 (hoặc W09 nếu chưa có công ty), admin → W16. Riêng khi đăng nhập để ứng tuyển thì quay lại đúng tin đó (UC-11 A1).

## 3. Wireframe

### W01 — Tìm việc

```
┌──────────────────────────────────────────────────────────────────────────┐
│ AI Job                          Tìm việc  CV của tôi  Đơn của tôi   Minh ▾│
├──────────────────────────────────────────────────────────────────────────┤
│  Tìm theo:  (•) Mô tả công việc mong muốn   ( ) Từ khoá                   │
│  ┌──────────────────────────────────────────────────────┐ [ Tìm ]         │
│  │ backend NodeJS cho người mới, làm remote              │                 │
│  └──────────────────────────────────────────────────────┘                 │
│  [▼ Địa điểm] [▼ Hình thức] [▼ Cấp bậc] [▼ Lương]   [ Việc hợp với CV ]   │
├──────────────────────────────────────────────────────────────────────────┤
│  ⓘ Đang hiển thị kết quả theo từ khoá          (chỉ khi fallback: true)   │
│  128 việc · Sắp xếp: [▼ Phù hợp nhất]                                      │
│  ┌────────────────────────────────────────────────────────────────────┐   │
│  │ Backend Developer (Fresher)                         15–20 triệu    │   │
│  │ Công ty ABC · Hồ Chí Minh · Hybrid · Fresher       Hạn: 31/12      │   │
│  │ NodeJS  NestJS  PostgreSQL                                          │   │
│  └────────────────────────────────────────────────────────────────────┘   │
│  ┌────────────────────────────────────────────────────────────────────┐   │
│  │ ...                                                                 │   │
│  └────────────────────────────────────────────────────────────────────┘   │
│                         « 1  2  3 … 7 »                                    │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Chế độ tìm | "Mô tả" → UC-06; "Từ khoá" → UC-05. Khách dùng được cả hai; tìm theo mô tả của khách giới hạn 20 lần/giờ mỗi IP, vượt thì tự chuyển sang từ khoá kèm dòng thông báo (AI-03 AC0) |
| "Việc hợp với CV" | Chỉ ứng viên có CV mặc định đã phân tích xong; nếu chưa thì nút mờ kèm lời nhắc (UC-06 E3). Trả 20 tin, không phân trang (AI-03 AC3) |
| Sắp xếp | Tìm theo mô tả: "Phù hợp nhất" (mặc định). Từ khoá: "Mới nhất", "Lương" (JOB-05 AC2) |
| Thẻ tin | Tiêu đề, công ty, địa điểm, hình thức, cấp bậc, lương (ẩn nếu không ghi), hạn nộp, tối đa 3–4 kỹ năng. Bấm → W02 |
| Trạng thái | Đang tải: khung xám; rỗng: "Không có việc phù hợp, thử bỏ bớt bộ lọc" (UC-06 E2); lỗi mạng: thông báo + `[Thử lại]` |
| Phân trang | 20 tin mỗi trang |

### W02 — Chi tiết tin

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ‹ Quay lại kết quả                                                        │
│                                                                           │
│  Backend Developer (Fresher)                       [ Ứng tuyển ]          │
│  Công ty ABC ▸                                     [ Gợi ý sửa CV ]       │
│  Hồ Chí Minh · Hybrid · Fresher · 15–20 triệu · Hạn nộp: 31/12/2026      │
├──────────────────────────────────────────────────────────────────────────┤
│  Kỹ năng bắt buộc:  NodeJS  SQL                                           │
│  Kỹ năng cộng điểm: Docker  Redis                                         │
│                                                                           │
│  Mô tả công việc                                                          │
│  ....................................................................     │
│  Yêu cầu                                                                  │
│  ....................................................................     │
├──────────────────────────────────────────────────────────────────────────┤
│  Về công ty ABC                                                           │
│  50–200 người · abc.vn · Quận 1, TP.HCM                                   │
│  ....................................................................     │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| `[Ứng tuyển]` | Khách → W03 rồi quay lại (UC-11 A1). Ứng viên → W05. Đã nộp → nút thành "Đã ứng tuyển ▸" dẫn tới W07. Nhà tuyển dụng, admin không thấy nút |
| `[Gợi ý sửa CV]` | Chỉ ứng viên; → W06 (UC-10) |
| Tin hết hạn / đã đóng / bị ẩn | Mở bằng link cũ: hiện "Tin đã ngừng nhận hồ sơ", ẩn nút ứng tuyển. Tin bị xoá hoặc ẩn → trang 404 |

### W03 — Đăng nhập / Đăng ký

```
┌──────────────────────────────────┐   ┌──────────────────────────────────┐
│ Đăng nhập                        │   │ Đăng ký                          │
│                                  │   │ Tôi là: (•) Người tìm việc        │
│ Email     ______________________ │   │         ( ) Nhà tuyển dụng        │
│ Mật khẩu  ______________________ │   │ Họ tên    ______________________ │
│                                  │   │ Email     ______________________ │
│ [        Đăng nhập        ]      │   │ Mật khẩu  ______________________ │
│                                  │   │ ≥ 8 ký tự, có chữ và số           │
│ Chưa có tài khoản? Đăng ký ▸     │   │ [        Tạo tài khoản     ]     │
└──────────────────────────────────┘   └──────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Lỗi đăng nhập | Một thông báo chung "Email hoặc mật khẩu không đúng" (AUTH-02 AC2); bị khoá: "Tài khoản đã bị khoá"; quá 5 lần: "Thử lại sau 15 phút" |
| Lỗi đăng ký | Hiện cạnh từng ô (AUTH-01 AC1); email đã dùng: "Email đã được đăng ký ▸ Đăng nhập" |
| Sau khi xong | Chuyển theo vai trò (mục 2.3) hoặc về tin đang xem |

### W04 — CV của tôi

```
┌──────────────────────────────────────────────────────────────────────────┐
│  CV của tôi (3/5)                                     [ + Tải CV lên ]     │
│  Chỉ nhận PDF, tối đa 5 MB                                                │
├──────────────────────────────────────────────────────────────────────────┤
│  ★ CV_Backend_v2.pdf      Tải lên 05/12   ✔ Đã phân tích                  │
│    [Xem dữ liệu] [Tải về] [Việc hợp với CV này] [⋯ Đặt mặc định | Xoá]    │
│                                                                           │
│    CV_Backend_v3.pdf      Tải lên 07/12   ◌ Đang phân tích…               │
│    [Tải về] [⋯]                                                           │
│                                                                           │
│    CV_scan.pdf            Tải lên 01/12   ✖ Không đọc được nội dung CV    │
│    Hãy dùng file PDF xuất từ Word/Google Docs, không dùng ảnh chụp.       │
│    [Tải về] [⋯ Xoá]                                                       │
├──────────────────────────────────────────────────────────────────────────┤
│  ▾ Dữ liệu đã trích xuất — CV_Backend_v2.pdf                               │
│    Kỹ năng: NodeJS, NestJS, PostgreSQL, Docker                            │
│    Kinh nghiệm: Thực tập Backend · Công ty XYZ · 06–09/2026               │
│    Học vấn: ĐH ... · CNTT · 2023–2027                                     │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Trạng thái phân tích | Theo bảng "người dùng thấy gì" ở business-analysis 5.3. Đang phân tích: trang tự cập nhật (polling 2–3 giây) |
| Lỗi khác ảnh scan | Hiện lý do + `[Phân tích lại]` (AI-01 AC4, tối đa 3 lần/ngày) |
| Xoá | CV đã dùng trong đơn: hỏi xác nhận "CV sẽ bị ẩn khỏi danh sách, nhà tuyển dụng vẫn xem được trong đơn đã nộp" (CV-02 AC1) |
| Đủ 5 CV | Nút tải lên mờ, nhắc xoá bớt (CV-01 AC2) |
| Lỗi tải lên | Sai loại file → "Chỉ nhận file PDF"; quá lớn → "File tối đa 5 MB" |

### W05 — Hộp thoại nộp đơn

```
┌────────────────────────────────────────────────────────────┐
│ Ứng tuyển: Backend Developer (Fresher) — Công ty ABC     ✕ │
├────────────────────────────────────────────────────────────┤
│ Chọn CV                                                    │
│ (•) ★ CV_Backend_v2.pdf        ✔ Đã phân tích              │
│ ( )   CV_Backend_v3.pdf        ◌ Đang phân tích            │
│ ▸ Tải CV mới lên                                           │
│                                                            │
│ 💡 Muốn CV hợp hơn với tin này?  ▸ Xem gợi ý sửa CV         │
│                                                            │
│ Thư giới thiệu (không bắt buộc)                 0 / 2.000  │
│ ┌────────────────────────────────────────────────────────┐ │
│ │                                                        │ │
│ └────────────────────────────────────────────────────────┘ │
│                                                            │
│                                [ Huỷ ]  [   Nộp đơn   ]    │
└────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Chọn CV | Chọn sẵn CV mặc định. CV đang phân tích vẫn chọn được, kèm lưu ý "Điểm phù hợp sẽ có sau" (UC-11 A4) |
| Tải CV mới | Upload ngay trong hộp thoại, CV mới được chọn sẵn (UC-11 A2, APP-01 AC5) |
| Gợi ý sửa CV | → W06, giữ hộp thoại để quay lại (UC-11 A3) |
| Kết quả | Thành công → toast "Đã nộp đơn" → W07. Lỗi: đã nộp (`409`) → "Bạn đã ứng tuyển tin này ▸ Xem đơn"; tin đóng (`422`) → "Tin đã ngừng nhận hồ sơ" |
| Chống bấm hai lần | Nút "Nộp đơn" khoá trong lúc gửi |

### W06 — Gợi ý sửa CV

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Gợi ý sửa CV_Backend_v2.pdf cho tin "Backend Developer (Fresher)"         │
│ Còn 8/10 lượt hôm nay                                                     │
├──────────────────────────────────────────────────────────────────────────┤
│ Kỹ năng nên làm nổi bật                                                   │
│  • PostgreSQL — tin yêu cầu, CV có nhưng chỉ nhắc lướt                    │
│                                                                           │
│ Còn thiếu so với tin                                                      │
│  • Docker (cộng điểm)   • Viết test                                       │
│                                                                           │
│ Câu nên viết lại                                                          │
│  Trước: "Làm API cho dự án môn học"                                       │
│  Sau:   "Xây REST API bằng NestJS cho hệ thống ..., viết test e2e ..."    │
│                                                                           │
│ ⚠ Chỉ đưa vào CV những gì bạn thực sự đã làm.                             │
├──────────────────────────────────────────────────────────────────────────┤
│ [ Tải bản CV đã sửa ]   [ Quay lại tin ]    ▸ Các gợi ý đã xem trước đây   │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Khi đang tạo gợi ý | Hiện "Đang phân tích CV và tin…", trang tự cập nhật; có thể rời trang, gợi ý được lưu (AI-04 AC3) |
| Hết lượt | "Bạn đã dùng hết 10 lượt hôm nay" (AI-04 AC2) |
| Lỗi | Lý do + `[Thử lại]`; không ảnh hưởng việc nộp đơn |

### W07 — Đơn của tôi

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Đơn của tôi                      Lọc: [▼ Tất cả trạng thái]              │
├──────────────────────────────────────────────────────────────────────────┤
│  Backend Developer (Fresher) · Công ty ABC        Nộp 05/12               │
│  ● Đang xem xét                   CV: CV_Backend_v2.pdf   [ Rút đơn ]     │
│                                                                           │
│  Junior NodeJS · Công ty DEF                      Nộp 01/12               │
│  ● Không phù hợp                                                          │
│    Mức phù hợp: Trung bình · Kỹ năng còn thiếu: Docker, Redis             │
│                                                                           │
│  Intern Backend · Công ty GHI                     Nộp 28/11               │
│  ● Đã rút                                                                 │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Tên trạng thái hiển thị | `SUBMITTED` "Đã nộp", `REVIEWING` "Đang xem xét", `SHORTLISTED` "Vào vòng tiếp theo", `HIRED` "Trúng tuyển", `REJECTED` "Không phù hợp", `WITHDRAWN` "Đã rút" |
| Rút đơn | Chỉ khi "Đã nộp" hoặc "Đang xem xét"; hỏi xác nhận (APP-03) |
| Kết quả AI | **Không** hiện điểm số (APP-02 AC1). Chỉ đơn "Không phù hợp" đã có kết quả chấm mới hiện mức phù hợp dạng nhãn (Cao / Trung bình / Thấp) và kỹ năng còn thiếu (APP-02 AC2) |

### W10 — Tin của tôi

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Tin của tôi — Công ty ABC                              [ + Tạo tin ]      │
│  [Tất cả] [Nháp] [Đang mở] [Đã đóng]                                      │
├──────────────────────────────────────────────────────────────────────────┤
│  Tin                              Trạng thái      Hạn     Đơn  Mới        │
│  Backend Developer (Fresher)      Đang mở         31/12   42   +5  ⋯      │
│  Junior NodeJS                    Đang mở · Hết hạn 30/11  18       ⋯      │
│  Senior Java                      Nháp            15/01    0       ⋯      │
│  Tester                           Đã đóng         01/11   65       ⋯      │
│                                                                           │
│  ⋯ = Xem ứng viên | Sửa | Đăng | Đóng | Mở lại | Xoá                      │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Cột "Đơn", "Mới" | Tổng số đơn và số đơn `SUBMITTED` chưa mở (JOB-04) |
| "Hết hạn" | Nhãn phụ cho tin `OPEN` đã qua deadline (business-analysis 5.1); gợi ý "Gia hạn" |
| Bị admin ẩn | Nhãn "Bị gỡ: lý do…" |
| Menu ⋯ | Chỉ hiện hành động hợp lệ theo sơ đồ trạng thái 5.1. "Xoá" chỉ khi tin chưa có đơn |

### W11 — Tạo / sửa tin

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Tạo tin tuyển dụng                                                       │
├──────────────────────────────────────────────────────────────────────────┤
│  Tiêu đề *         ______________________________________________        │
│  Cấp bậc *         [▼ Fresher ]      Hình thức *  [▼ Hybrid ]             │
│  Địa điểm *        ______________________                                 │
│  Lương (triệu)     từ ____ đến ____   [ ] Không công khai                 │
│  Hạn nộp *         [ 31/12/2026 ]                                         │
│  Kỹ năng bắt buộc  [NodeJS ✕] [SQL ✕] ________                           │
│  Kỹ năng cộng điểm [Docker ✕] ________                                   │
│  Mô tả công việc * ┌──────────────────────────────────────────────┐      │
│                    │                                              │      │
│                    └──────────────────────────────────────────────┘      │
│  Yêu cầu *         ┌──────────────────────────────────────────────┐      │
│                    └──────────────────────────────────────────────┘      │
├──────────────────────────────────────────────────────────────────────────┤
│  ⚠ Tin đã có 42 đơn được chấm theo nội dung cũ.            (khi sửa)      │
│                           [ Lưu nháp ]  [ Lưu và đăng ]                   │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Kiểm tra | Tiêu đề 5–150 ký tự, mô tả ≤ 10.000, lương từ ≤ đến, hạn nộp ≥ hôm nay (JOB-02); lỗi hiện cạnh từng ô |
| Kỹ năng | Bắt buộc 1–15, cộng điểm tối đa 15, một kỹ năng không nằm ở cả hai ô (JOB-02 AC4) |
| Khi sửa tin `OPEN` đã có đơn | Cảnh báo + sau khi lưu đề nghị `[Chấm lại tất cả]`, tối đa 1 lần/tin/ngày (JOB-03 AC6) |
| Tin `OPEN` | Không còn nút "Lưu nháp" (không quay lại `DRAFT`, BR-04) |

### W12 — Danh sách ứng viên của tin

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ‹ Tin của tôi   Backend Developer (Fresher) — 42 đơn                      │
│                                     [ Chia sẻ danh sách rút gọn ]         │
│ Trạng thái: [▼ Tất cả]   Điểm: [ 0 ]–[ 100 ]                              │
├──────────────────────────────────────────────────────────────────────────┤
│ [ ]  Ứng viên        Điểm  Tóm tắt                         Trạng thái  Nộp│
│ [ ]  Nguyễn Văn A     86   Khớp NodeJS, SQL; thiếu Docker   ● Mới      05/12│
│ [ ]  Trần Thị B       78   Có dự án NestJS; ít kinh nghiệm  ● Đang xét 04/12│
│ [ ]  Lê Văn C         41   Hướng frontend, thiếu SQL        ● Mới      04/12│
│ [ ]  Phạm D           —    ◌ Đang chấm                      ● Mới      07/12│
│ [ ]  Hoàng E          —    ✖ CV chưa phân tích được [Chấm lại] ● Mới  03/12│
├──────────────────────────────────────────────────────────────────────────┤
│ Đã chọn 2:  [ Không phù hợp ]                                             │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Thứ tự | Điểm giảm dần; đơn chưa có điểm hoặc lỗi nằm cuối (APP-04 AC2) |
| Điểm | Hiện số kèm vạch màu theo khoảng; tooltip nhắc "Điểm do AI chấm, chỉ để tham khảo" (BR-06) |
| Bấm một dòng | → W13; đơn "Mới" tự thành "Đang xét" (APP-05 AC3) |
| Chọn nhiều | Chọn tối đa 100 đơn → `[Không phù hợp]`, hỏi xác nhận kèm số đơn; đơn ở trạng thái cuối bị bỏ qua và liệt kê lại (APP-06) |
| `[Chia sẻ danh sách rút gọn]` | Hộp thoại: tạo link (hạn 7 ngày), sao chép, xem số lần đã mở, thu hồi. Link mở W17, chỉ hiện các đơn "Vào vòng tiếp theo" (APP-07) |
| Đang chấm | Danh sách tự cập nhật khi có điểm mới |

### W13 — Chi tiết đơn

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ‹ Danh sách   Nguyễn Văn A — Backend Developer (Fresher)   ‹ Trước  Sau › │
├───────────────────────────────────────┬──────────────────────────────────┤
│  Điểm phù hợp: 86 / 100               │  Trạng thái: ● Đang xét           │
│  Kỹ năng 90 · Kinh nghiệm 70 ·        │  [ Vào vòng tiếp theo ]           │
│  Học vấn 85 · Cấp bậc 95              │  [ Không phù hợp ]                │
│                                       │                                  │
│  Tóm tắt: Phù hợp tốt về backend,     │  Lịch sử                          │
│  thiếu kinh nghiệm container.         │  07/12 09:10 Đang xét · Chị Hà    │
│  Điểm mạnh: • ...  • ...              │  05/12 14:02 Đã nộp               │
│  Còn thiếu: • Docker  • ...           │                                  │
│  Kỹ năng khớp: NodeJS, SQL, NestJS    │  Thư giới thiệu                   │
│  Kỹ năng thiếu: Docker                │  "Em là sinh viên năm cuối…"      │
│  [ Chấm lại ]                         │                                  │
├───────────────────────────────────────┴──────────────────────────────────┤
│  CV: CV_Backend_v2.pdf  [ Mở file PDF ]   ▾ Dữ liệu đã trích xuất          │
│  Kỹ năng · Kinh nghiệm · Học vấn · Chứng chỉ · Ngôn ngữ                   │
└──────────────────────────────────────────────────────────────────────────┘
```

| Phần | Ghi chú |
|---|---|
| Nút trạng thái | Chỉ hiện bước hợp lệ theo sơ đồ 5.2: "Đang xét" → "Vào vòng tiếp theo" / "Không phù hợp"; "Vào vòng tiếp theo" → "Trúng tuyển" (hộp thoại xác nhận, APP-05 AC4) / "Không phù hợp"; trạng thái cuối → không có nút |
| `[Chấm lại]` | Khi AI lỗi hoặc tin đã sửa sau lần chấm; hết lượt → "Đã chấm lại 3 lần hôm nay" (AI-02 AC3) |
| `‹ Trước / Sau ›` | Chuyển sang đơn kế tiếp theo thứ tự và bộ lọc của W12 (APP-05 AC5) |
| Mở file PDF | Link có hạn 15 phút (NFR-11); hết hạn thì tải lại trang |
| Ứng viên vừa rút | Thông báo "Ứng viên đã rút đơn", ẩn các nút (UC-17 E3) |

## 4. Đối chiếu story và màn hình

| Story | Màn hình |
|---|---|
| AUTH-01, AUTH-02 | W03 |
| AUTH-03, AUTH-04 | Mọi trang (tự làm mới phiên; menu "Đăng xuất") |
| AUTH-05 | Mọi trang (menu và nút theo vai trò; trang 404 khi không có quyền) |
| AUTH-06 | W08 |
| JOB-01 | W09 |
| JOB-02, JOB-03 | W10, W11 |
| JOB-04 | W10 |
| JOB-05, JOB-06 | W01, W02 |
| CV-01, CV-02 | W04, W05 |
| APP-01 | W05 |
| APP-02, APP-03 | W07 |
| APP-04 | W12 |
| APP-05 | W13 |
| APP-06 | W12 |
| APP-07 | W12, W17 |
| AI-01 | W04, W13 |
| AI-02 | W12, W13 |
| AI-03 | W01, W04 |
| AI-04 | W02, W05, W06 |
| NOTI-01 → NOTI-04 | Email, không có màn hình |
| ADMIN-01 → ADMIN-03 | W14 → W16 |

## 5. Phát hiện trong BA-06 (đã duyệt ở BA-07)

| Mã | Câu hỏi / đề xuất | Lý do |
|---|---|---|
| Q8 | Thêm nút **‹ Trước / Sau ›** trên W13 để chuyển đơn mà không quay lại danh sách | Recruiter xử lý hàng chục đơn liên tiếp; giảm một nửa số lần bấm. Không cần API mới, dùng thứ tự của W12 |
| Q9 | Cột "Mới" trên W10 (số đơn chưa mở) | JOB-04 chỉ ghi "số đơn"; số đơn chưa mở cho recruiter biết tin nào cần xử lý. Đếm theo `status = SUBMITTED` |
| Q10 | Tên trạng thái đơn hiển thị cho ứng viên ("Không phù hợp" thay vì "Bị từ chối") | Cách gọi nhẹ nhàng hơn; cần thống nhất để dùng chung cho W07 và email NOTI-03 |
