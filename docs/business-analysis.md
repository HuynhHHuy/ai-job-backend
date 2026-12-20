# Business Analysis: AI Job Platform

Ngày: 2026-12-07 · Phiên bản: 1.0 · Trạng thái: hoàn thành giai đoạn BA (M0) · Liên quan: [requirements.md](requirements.md), [plan.md](plan.md)

| Mục | Task | Trạng thái |
|---|---|---|
| 1. Quy trình tuyển dụng hiện tại (as-is) | BA-01 | Đã duyệt |
| 2. Quy trình tương lai (to-be) | BA-02 | Đã duyệt |
| 3. Phân tích cạnh tranh | BA-03 | Đã duyệt |
| 4. Use case | BA-04 | Đã duyệt |
| 5. Sơ đồ trạng thái | BA-05 | Đã duyệt |
| Luồng màn hình và wireframe (file riêng) — [wireframes/README.md](wireframes/README.md) | BA-06 | Đã duyệt (bản 0.2 sau BA-07) |
| 6. Kết quả chốt yêu cầu | BA-07 | Đã chốt |
| 6.3. Duyệt yêu cầu, requirements 1.0 | BA-08 | Xong |

---

## 1. Quy trình tuyển dụng hiện tại (as-is)

### 1.1. Phạm vi và nguồn thông tin

- **Phạm vi:** từ lúc công ty có nhu cầu tuyển một vị trí đến lúc có danh sách ứng viên được mời phỏng vấn. Phỏng vấn, đàm phán lương và nhận việc nằm ngoài phạm vi, vì hệ thống không can thiệp vào các bước đó.
- **Bối cảnh mẫu:** công ty phần mềm khoảng 50 người tuyển một vị trí Backend Fresher (persona chị Hà), ứng viên là sinh viên năm cuối (persona Minh).
- **Nguồn:** dựa trên persona trong requirements.md và cách tuyển dụng phổ biến ở các công ty IT vừa và nhỏ tại Việt Nam. **Chưa phỏng vấn người dùng thật.** Thời gian và số lượng ở mục 1.4, 1.6 là ước tính để thấy độ lớn của vấn đề, không phải số liệu đo được. Mục 1.7 liệt kê những giả định cần kiểm chứng.

### 1.2. Các bên tham gia

| Bên | Vai trò trong quy trình | Có trong hệ thống? |
|---|---|---|
| Ứng viên | Tìm việc, đọc JD, nộp CV, chờ phản hồi | Có (CANDIDATE) |
| Nhà tuyển dụng / HR | Viết và đăng JD, nhận và sàng lọc CV, liên hệ ứng viên | Có (RECRUITER) |
| Trưởng nhóm kỹ thuật (hiring manager) | Đưa ra nhu cầu tuyển, duyệt danh sách rút gọn, quyết định mời phỏng vấn | **Không** — MVP chỉ có recruiter; xem mục 1.7 |
| Các trang tuyển dụng, group mạng xã hội | Kênh đăng tin và nhận CV | Hệ thống thay thế vai trò này |

### 1.3. Sơ đồ quy trình

```mermaid
flowchart TB
    subgraph HM[Trưởng nhóm kỹ thuật]
        H1[Đưa nhu cầu tuyển:<br/>vị trí, kỹ năng, số lượng]:::step
        H2{Duyệt danh sách<br/>rút gọn}:::decision
    end
    subgraph HR[Nhà tuyển dụng / HR]
        R1[Viết JD<br/>thường sửa từ JD cũ]:::step
        R2[Đăng tin lên 2–3 trang<br/>tuyển dụng và group]:::step
        R3[Nhận CV từ nhiều kênh:<br/>email, dashboard từng trang]:::step
        R4[Gom CV vào Drive<br/>và bảng Excel]:::pain
        R5[Đọc lướt từng CV,<br/>đánh giá theo cảm nhận]:::pain
        R6[Gửi danh sách rút gọn<br/>cho trưởng nhóm]:::step
        R7[Hẹn phỏng vấn<br/>người được chọn]:::step
        R8[Báo kết quả cho người<br/>không được chọn]:::pain
    end
    subgraph C[Ứng viên]
        C1[Tìm việc trên nhiều trang<br/>bằng từ khoá]:::pain
        C2[Đọc JD, tự đoán<br/>mình có hợp không]:::step
        C3[Nộp cùng một CV<br/>cho nhiều tin]:::step
        C4[Chờ phản hồi]:::pain
    end

    H1 --> R1 --> R2
    R2 -.tin xuất hiện.-> C1
    C1 --> C2 --> C3 --> C4
    C3 -.CV.-> R3
    R3 --> R4 --> R5 --> R6 --> H2
    H2 -- Đồng ý --> R7
    H2 -- Chưa đủ, cần thêm --> R5
    R7 -.lời mời.-> C4
    R6 -.-> R8
    R8 -.thường bị bỏ qua.-> C4

    classDef step fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef decision fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef pain fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
```

### 1.4. Chi tiết từng bước

| # | Bước | Ai | Công cụ | Thời gian ước tính (1 tin, ~100 CV) | Vấn đề |
|---|---|---|---|---|---|
| H1 | Đưa nhu cầu tuyển | Trưởng nhóm | Chat, họp | 30 phút | Yêu cầu nói miệng, không ghi rõ kỹ năng bắt buộc và kỹ năng cộng điểm |
| R1 | Viết JD | HR | Word, JD cũ | 1 giờ | JD chung chung, liệt kê nhiều công nghệ, khó dùng làm tiêu chí lọc |
| R2 | Đăng tin | HR | 2–3 trang tuyển dụng, group Facebook | 1 giờ | Đăng lại cùng nội dung ở nhiều nơi |
| C1 | Tìm việc | Ứng viên | Các trang tuyển dụng | 30–60 phút mỗi lần | Tìm theo từ khoá: "Node.js" không ra tin ghi "NodeJS" hay "backend JavaScript" |
| C2 | Đọc JD, tự đánh giá | Ứng viên | | 5–10 phút mỗi tin | Không biết mình đáp ứng bao nhiêu phần trăm yêu cầu |
| C3 | Nộp CV | Ứng viên | Nút ứng tuyển, email | 5 phút mỗi tin | Dùng một CV cho mọi tin; ít khi chỉnh CV theo từng JD vì không biết chỉnh gì |
| R3 | Nhận CV | HR | Email, dashboard từng trang | Rải rác cả tuần | CV nằm ở nhiều nơi, dễ sót |
| R4 | Gom và ghi chép | HR | Google Drive, Excel | ~1 phút mỗi CV → ~1.5 giờ | Nhập tay tên, email, nguồn; dễ trùng hoặc thiếu |
| R5 | Sàng lọc | HR | Đọc PDF | 2–4 phút mỗi CV → **3–7 giờ** | Bước tốn thời gian nhất; định dạng CV khác nhau nên khó so sánh; đọc càng về sau càng nhanh và cảm tính |
| R6 | Gửi danh sách rút gọn | HR | Email, Excel | 30 phút | Chỉ có tên và file CV, thiếu lý do vì sao chọn người này |
| H2 | Duyệt danh sách | Trưởng nhóm | Đọc lại CV | 1–2 giờ | Đọc lại từ đầu vì không có tóm tắt; hay trả về "cần thêm người" |
| R7 | Hẹn phỏng vấn | HR | Email, điện thoại | 10 phút mỗi người | |
| R8 | Báo kết quả không đạt | HR | Email | Thường không làm | Ứng viên không biết kết quả, không biết vì sao trượt |
| C4 | Chờ phản hồi | Ứng viên | | 1–3 tuần | Không biết hồ sơ đang ở đâu |

### 1.5. Điểm nghẽn

| Mã | Điểm nghẽn | Ai chịu | Mức độ | Hậu quả |
|---|---|---|---|---|
| P1 | Tìm việc theo từ khoá bỏ sót tin phù hợp do cách viết khác nhau | Ứng viên | Cao | Bỏ lỡ việc hợp; nhà tuyển dụng ít ứng viên phù hợp hơn |
| P2 | Không biết CV hợp với tin đến đâu, không biết cần sửa gì | Ứng viên | Cao | Nộp đại trà, tỉ lệ được gọi thấp |
| P3 | Không có phản hồi, không biết trạng thái hồ sơ | Ứng viên | Trung bình | Lo lắng, không rút được kinh nghiệm |
| P4 | CV đến từ nhiều kênh, phải gom tay | HR | Trung bình | Sót CV, tốn ~1.5 giờ mỗi tin cho việc nhập liệu |
| P5 | Đọc thủ công từng CV mất 3–7 giờ mỗi tin | HR | **Rất cao** | Chậm phản hồi, người giỏi đã nhận việc nơi khác |
| P6 | Đánh giá thiếu nhất quán: tiêu chí không ghi ra, phụ thuộc thứ tự đọc và độ mệt | HR | Cao | Bỏ sót người giỏi, khó giải thích lý do chọn |
| P7 | CV nhiều định dạng, thông tin nằm ở chỗ khác nhau | HR | Trung bình | Khó so sánh các ứng viên với nhau |
| P8 | Theo dõi trạng thái ứng viên bằng Excel | HR | Trung bình | Không biết ai đã được liên hệ, ai đang chờ |
| P9 | Danh sách rút gọn không kèm lý do | Trưởng nhóm | Trung bình | Phải đọc lại toàn bộ CV, kéo dài vòng duyệt |
| P10 | JD chung chung, không tách yêu cầu bắt buộc và yêu cầu cộng điểm | HR, ứng viên | Trung bình | Ứng viên tự đánh giá sai; tiêu chí lọc mơ hồ |

### 1.6. Ước tính chi phí thời gian cho một tin (~100 CV)

| Ai | Bước | Thời gian |
|---|---|---|
| HR | R1–R2 viết và đăng tin | ~2 giờ |
| HR | R3–R4 nhận và gom CV | ~1.5 giờ |
| HR | R5 sàng lọc | 3–7 giờ |
| HR | R6–R8 rút gọn, liên hệ | ~1.5 giờ |
| Trưởng nhóm | H1–H2 | 1.5–2.5 giờ |
| **Tổng phía công ty** | | **khoảng 10–15 giờ mỗi tin** |

Với 3–5 tin mỗi tháng (persona chị Hà), HR dành khoảng 15–40 giờ/tháng riêng cho việc nhận, gom và sàng lọc CV (R3–R5: 4.5–8.5 giờ mỗi tin). **R5 chiếm phần lớn nhất** và là nơi hệ thống có thể giảm nhiều nhất.

### 1.7. Giả định cần kiểm chứng và vấn đề chuyển sang các task sau

**Giả định** (kiểm chứng bằng phỏng vấn 1 người làm HR và 2–3 sinh viên đang tìm việc, khoảng 30 phút mỗi người, task S0-11; kết quả ghi bổ sung vào mục này):
- A1: Sàng lọc mất trung bình 2–4 phút mỗi CV.
- A2: HR theo dõi ứng viên chủ yếu bằng Excel hoặc Google Sheet.
- A3: Phần lớn ứng viên không chỉnh CV theo từng tin.
- A4: Ứng viên trượt thường không nhận được phản hồi.
- A5: Trưởng nhóm kỹ thuật thường đọc lại CV thay vì tin vào danh sách rút gọn.

**Chuyển sang task sau:**
- → **BA-02:** điểm nghẽn nào hệ thống giải quyết, bước nào bỏ được, bước nào vẫn cần người. Ánh xạ sơ bộ:

  | Điểm nghẽn | Story đang có |
  |---|---|
  | P1 | AI-03 tìm việc theo ngữ nghĩa |
  | P2 | AI-04 gợi ý sửa CV |
  | P3 | APP-02 theo dõi đơn, NOTI-03 |
  | P4 | APP-01 nộp đơn tập trung, APP-04 |
  | P5, P6 | AI-02 chấm điểm, APP-04 sắp theo điểm |
  | P7 | AI-01 parse CV về một cấu trúc chung |
  | P8 | APP-05 trạng thái và lịch sử đơn |
  | P9 | AI-02 phần giải thích (`match_result`) |
  | P10 | **Chưa có story** |

- → **BA-07** (câu hỏi cần chốt):
  - **P10:** có nên tách "kỹ năng bắt buộc" và "kỹ năng cộng điểm" trong form tạo tin (JOB-02) không? Việc này giúp AI chấm điểm sát hơn và ứng viên tự đánh giá đúng hơn.
  - **P3:** APP-02 AC1 đang ẩn điểm AI với ứng viên, nhưng P3 cho thấy ứng viên rất cần biết vì sao trượt. Có thể cho ứng viên xem phần "kỹ năng còn thiếu" mà không lộ điểm?
  - **Trưởng nhóm kỹ thuật** không có vai trò trong hệ thống. MVP để recruiter chia sẻ kết quả ra ngoài (P9). Cần ghi rõ là ngoài phạm vi hay thêm cách chia sẻ đơn giản (ví dụ xuất danh sách rút gọn).

---

## 2. Quy trình tương lai (to-be)

### 2.1. Nguyên tắc thiết kế quy trình

1. **Một nơi duy nhất:** tin, CV, đơn và trạng thái nằm trong hệ thống; không còn gom CV từ nhiều kênh (P4, P8).
2. **AI hỗ trợ, con người quyết định** (BR-06): AI đọc, tóm tắt, chấm điểm và gợi ý; mọi quyết định chọn hay loại ứng viên do recruiter bấm. Hệ thống **không tự loại** đơn nào, kể cả đơn điểm thấp.
3. **Không AI vẫn chạy được:** khi AI lỗi hoặc chưa chấm xong, recruiter vẫn xem CV và xử lý đơn như cách thủ công; ứng viên vẫn tìm việc bằng từ khoá.
4. **Không bắt người dùng chờ AI:** nộp đơn, upload CV trả kết quả ngay; AI làm nền và báo trạng thái.

### 2.2. Sơ đồ quy trình

```mermaid
flowchart TB
    subgraph HM[Trưởng nhóm kỹ thuật · ngoài hệ thống]
        H1[Đưa nhu cầu tuyển]:::human
        H2{Duyệt danh sách rút gọn<br/>kèm giải thích của AI}:::decision
    end
    subgraph HR[Nhà tuyển dụng]
        R1[Tạo tin trên form có cấu trúc:<br/>kỹ năng, cấp bậc, hình thức, lương]:::human
        R2[Đăng tin · một nơi]:::human
        R3[Mở danh sách ứng viên<br/>đã xếp theo điểm]:::human
        R4[Đọc giải thích AI,<br/>đọc kỹ CV nhóm đầu]:::human
        R5[Đổi trạng thái:<br/>Shortlisted / Rejected]:::human
        R6[Hẹn phỏng vấn]:::human
    end
    subgraph SYS[Hệ thống]
        S1[Tạo embedding cho tin]:::ai
        S2[Parse CV thành<br/>dữ liệu có cấu trúc]:::ai
        S3[Báo recruiter có đơn mới]:::auto
        S4[Chấm điểm CV so với JD<br/>kèm giải thích]:::ai
        S5[Email báo ứng viên<br/>khi đổi trạng thái]:::auto
    end
    subgraph C[Ứng viên]
        C1[Upload CV một lần]:::human
        C2[Tìm việc bằng câu mô tả<br/>hoặc theo CV của mình]:::ai
        C3[Xin gợi ý sửa CV<br/>cho tin muốn nộp]:::ai
        C4[Nộp đơn, chọn CV]:::human
        C5[Theo dõi trạng thái đơn]:::human
    end

    H1 --> R1 --> R2 --> S1
    C1 --> S2
    S1 -.-> C2
    S2 -.-> C2
    C2 --> C3 --> C4
    C2 -- bỏ qua gợi ý --> C4
    C4 --> S3 & S4
    S3 -.-> R3
    S4 --> R3 --> R4 --> R5
    R5 -- Shortlisted --> H2
    H2 -- Đồng ý --> R6
    H2 -- Cần thêm --> R4
    R5 --> S5 -.-> C5
    C4 --> C5

    classDef human fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef auto fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef decision fill:#fef3c7,stroke:#d97706,color:#78350f
```

### 2.3. So sánh as-is và to-be

| Bước as-is | Bước to-be | Thay đổi | Ai làm | Story | Thời gian ước tính (1 tin, ~100 đơn) |
|---|---|---|---|---|---|
| R1 Viết JD từ JD cũ | R1 Tạo tin trên form có cấu trúc | Trường riêng cho kỹ năng, cấp bậc, hình thức, lương thay vì văn bản tự do | Người | JOB-02 | 1 giờ → 45 phút |
| R2 Đăng lên 2–3 trang | R2 Đăng tin một nơi | Một nút chuyển `OPEN` | Người | JOB-03 | 1 giờ → 5 phút |
| — | S1 Tạo embedding cho tin | Mới, chạy nền | Hệ thống | AI-03 | 0 |
| C1 Tìm bằng từ khoá | C2 Tìm bằng câu mô tả hoặc theo CV | Tìm theo nghĩa, không phụ thuộc cách viết | Người + AI | AI-03 | 30–60 → 10–15 phút |
| C2 Tự đoán mình có hợp không | C3 Xin gợi ý sửa CV | Biết kỹ năng thiếu và câu nên viết lại | Người + AI | AI-04 | 5–10 phút/tin, nhưng có kết quả cụ thể |
| C3 Một CV cho mọi tin | C1 + C4 Upload một lần, chọn CV khi nộp | Có thể giữ nhiều bản CV cho các hướng khác nhau | Người | CV-01, APP-01 | 5 phút → 1 phút |
| R3 Nhận CV nhiều kênh | S3 Báo có đơn mới | Tự động | Hệ thống | NOTI-01 | rải rác → 0 |
| R4 Gom vào Excel | S2 Parse CV | Tự động; mọi CV về cùng một cấu trúc | Hệ thống | AI-01 | ~1.5 giờ → 0 |
| R5 Đọc lướt từng CV | S4 + R3 + R4 Chấm điểm, xếp hạng, recruiter đọc giải thích và đọc kỹ nhóm đầu | AI làm lần lọc đầu; người đọc kỹ ít CV hơn | AI + Người | AI-02, APP-04, APP-05 | **3–7 giờ → ~2 giờ** (đọc giải thích ~30 giây × 100 đơn, đọc kỹ ~20 CV × 3 phút) |
| R6 Gửi tên + file cho trưởng nhóm | R5 → H2 Gửi kèm giải thích của AI | Trưởng nhóm có lý do sẵn, không phải đọc lại từ đầu | Người | AI-02 (`match_result`) | H2: 1–2 giờ → 30–45 phút |
| Excel theo dõi trạng thái | R5 Đổi trạng thái trong hệ thống | Có lịch sử ai đổi, lúc nào | Người | APP-05 | |
| R8 Báo trượt, thường bỏ qua | S5 Email tự động khi đổi trạng thái | Ứng viên luôn nhận kết quả | Hệ thống | NOTI-03 | không làm → 0 |
| C4 Chờ, không biết hồ sơ ở đâu | C5 Theo dõi trạng thái | Thấy trạng thái bất cứ lúc nào | Người | APP-02 | |
| R7 Hẹn phỏng vấn | R6 Hẹn phỏng vấn | Không đổi, ngoài hệ thống | Người | — | |

**Tổng phía công ty:** khoảng 10–15 giờ → **khoảng 4–6 giờ mỗi tin** (ước tính, cần kiểm chứng cùng giả định A1 ở mục 1.7). Phần tiết kiệm lớn nhất đến từ bỏ việc gom CV (R3, R4) và rút ngắn sàng lọc (R5).

### 2.4. Phân công giữa người, hệ thống và AI

| Loại | Việc | Ghi chú |
|---|---|---|
| **Hệ thống tự động** (không cần AI) | Nhận đơn, báo đơn mới, lưu trạng thái và lịch sử, gửi email khi đổi trạng thái, chặn nộp trùng, ẩn tin và chặn nộp đơn khi quá hạn (JOB-03 AC2) | Quy tắc cố định, kết quả luôn giống nhau |
| **AI hỗ trợ** | Parse CV, chấm điểm và giải thích, tìm theo ngữ nghĩa, gợi ý sửa CV | Kết quả có thể sai; luôn hiển thị như "gợi ý", người xem được dữ liệu gốc (file CV) để đối chiếu |
| **Người quyết định** | Viết nội dung tin, chọn tin để nộp, sửa CV, chọn/loại ứng viên, mời phỏng vấn | Hệ thống không làm thay |

Những việc **hệ thống cố ý không làm** trong MVP:
- Tự loại đơn dưới một ngưỡng điểm.
- Tự viết lại CV thay ứng viên (chỉ gợi ý, nhắc không bịa kinh nghiệm — AI-04 AC1).
- Dùng tuổi, giới tính, ảnh, quê quán khi chấm điểm (AI-02 AC4).
- Đặt lịch phỏng vấn, gửi offer.

### 2.5. Khi AI lỗi hoặc chưa xong

| Tình huống | Quy trình vẫn chạy thế nào |
|---|---|
| CV chưa parse xong hoặc parse lỗi | Ứng viên vẫn nộp được bằng file CV (APP-01 AC4) và bấm "Phân tích lại" khi lỗi không do ảnh scan (AI-01 AC4); recruiter đọc file PDF như cách thủ công |
| Đơn chưa có điểm hoặc chấm lỗi | Đơn vẫn nằm trong danh sách, ở cuối, nhãn "Đang chấm" hoặc nút "Chấm lại" (APP-04 AC2) |
| Tìm theo ngữ nghĩa lỗi | Tự chuyển sang tìm theo từ khoá (AI-03 AC4) |
| Gợi ý sửa CV lỗi | Báo lỗi, cho thử lại; không ảnh hưởng việc nộp đơn |

### 2.6. Đối chiếu điểm nghẽn

| Điểm nghẽn | Giải quyết ở bước to-be | Mức giải quyết |
|---|---|---|
| P1 Tìm theo từ khoá bỏ sót | C2 | Đầy đủ |
| P2 Không biết CV hợp đến đâu | C3 | Một phần — ứng viên biết cần sửa gì, nhưng không thấy điểm (APP-02 AC1) |
| P3 Không có phản hồi | S5, C5 | Một phần — biết kết quả, chưa biết lý do. NOTI-03 đang là Could |
| P4 CV nhiều kênh | S3 | Đầy đủ trong phạm vi hệ thống |
| P5 Sàng lọc thủ công lâu | S4, R3, R4 | Phần lớn |
| P6 Đánh giá thiếu nhất quán | S4 | Phần lớn — mọi CV chấm cùng tiêu chí; người vẫn quyết |
| P7 CV nhiều định dạng | S2 | Đầy đủ |
| P8 Theo dõi bằng Excel | R5 | Đầy đủ |
| P9 Danh sách rút gọn thiếu lý do | R5 → H2 | Một phần — có giải thích, nhưng trưởng nhóm không vào hệ thống được |
| P10 JD không tách bắt buộc/cộng điểm | R1 | **Chưa** — form tạo tin chưa tách |

### 2.7. Đề xuất thay đổi yêu cầu (đưa sang BA-07 để chốt)

| Mã | Đề xuất | Lý do | Ảnh hưởng |
|---|---|---|---|
| CR-01 | Tách kỹ năng trong tin thành **bắt buộc** và **cộng điểm** | Giải quyết P10; AI chấm sát hơn; ứng viên tự đánh giá đúng hơn | JOB-02, AI-02, bảng `jobs` (thêm cột), prompt chấm điểm |
| CR-02 | Nâng NOTI-03 (email khi đổi trạng thái) từ **Could** lên **Should** | P3 là vấn đề lớn của ứng viên; thông báo trượt là phần chính của to-be | Kế hoạch S5 (đã có trong S5-05) |
| CR-03 | Thêm story **đổi trạng thái hàng loạt** (chọn nhiều đơn → Rejected) | Không có thì recruiter vẫn ngại xử lý 80 đơn không phù hợp, quay lại thói quen bỏ qua (R8) | Story mới APP-06 (Should), thêm ~2 giờ |
| CR-04 | Cho ứng viên xem **kỹ năng còn thiếu** của đơn đã bị từ chối, không lộ điểm | Giải quyết phần còn lại của P2, P3 | APP-02 AC1, quy tắc hiển thị `match_result` |
| CR-05 | **Xuất danh sách rút gọn** (PDF hoặc link chỉ đọc có hạn) để gửi trưởng nhóm | P9; trưởng nhóm không có tài khoản | Story mới (Could); hoặc ghi rõ ngoài phạm vi MVP |

---

## 3. Phân tích cạnh tranh

### 3.1. Phạm vi và cách làm

- **Đối tượng:** TopCV, ITviec, VietnamWorks (ba trang tuyển dụng lớn tại Việt Nam; ITviec chuyên ngành IT) và LinkedIn (chuẩn so sánh quốc tế).
- **Chỉ so sánh** các tính năng liên quan tới phạm vi dự án: tìm việc, đánh giá độ phù hợp, hỗ trợ sửa CV, sàng lọc ứng viên, quy trình xử lý đơn.
- **Nguồn:** tra cứu web ngày 07/12/2026, chủ yếu từ trang giới thiệu, blog và FAQ của chính các công ty (danh sách ở mục 3.6). Đó là mô tả của nhà cung cấp, **chưa dùng thử trực tiếp** và chưa có đánh giá độc lập. Ô ghi "Không tìm thấy" nghĩa là không tìm được thông tin công khai, **không** có nghĩa là sản phẩm chắc chắn không có tính năng đó.

### 3.2. Từng đối thủ

**TopCV**
- Tự định vị là công ty công nghệ nhân sự với AI là năng lực lõi; ra mắt "CV Scout – Trinh sát viên AI" từ 03/2021 (không tìm thấy mô tả chi tiết).
- Phía ứng viên: hệ thống tự gợi ý việc làm phù hợp theo CV; mạnh về công cụ tạo CV.
- Phía nhà tuyển dụng: nền tảng quản lý tuyển dụng **SHiring.ai** tự thu thập và trích xuất CV, đồng bộ CV từ nhiều trang tuyển dụng (TopCV, Indeed, VietnamWorks, CareerBuilder...) về một nơi và tự phân loại vào pipeline từng vị trí. Lãnh đạo công ty nói hệ thống nhập 10–15 CV mỗi phút, chính xác hơn 90% (số liệu tự công bố).
- Nhận xét: giải quyết trực tiếp điểm nghẽn **P4 (CV nhiều kênh) và P7 (CV nhiều định dạng)** — kể cả CV từ trang của đối thủ.

**ITviec**
- **AI Match** cho nhà tuyển dụng: phân tích JD, so với CV theo kỹ năng, kinh nghiệm, ngành, địa điểm, xu hướng tìm việc; **mỗi CV có điểm phù hợp kèm giải thích**.
- Gợi ý ứng viên từ kho CV IT: hiện quá trình làm việc và dự án nhưng **ẩn thông tin liên hệ** cho tới khi ứng viên đồng ý chia sẻ CV sau lời mời.
- Chỉ dùng được với tin đăng gói cao (Hot Job Plus, Super Hot Job Plus).
- TalentConnect: tìm ứng viên trong kho CV mà không cần đăng tin.

**VietnamWorks**
- **AI Candidates Recommendation:** sau khi đăng tin, hệ thống gợi ý ứng viên có hồ sơ khớp yêu cầu; bản mới dùng semantic search và AI tạo sinh; nhà tuyển dụng mời ứng viên ứng tuyển. FAQ vẫn khuyên nhà tuyển dụng tự xem lại gợi ý.
- **AI Application Screening / Application Scoring:** tự đánh giá hồ sơ ứng tuyển theo **4 tiêu chí: kỹ năng, chức danh, kinh nghiệm, học vấn**.
- **Job Post AI** (ra mắt 04/2026): AI hỗ trợ trong các bước đăng tin (chưa xác nhận chi tiết).
- Một số nguồn nhắc công cụ phía ứng viên như AI CV Review và điểm phù hợp (chưa xác nhận trên trang chính thức).

**LinkedIn**
- Ứng viên: **tìm việc bằng ngôn ngữ tự nhiên** (mô tả công việc mong muốn thay vì gõ từ khoá); **Job Match** cho biết mức phù hợp giữa hồ sơ và tin — Premium xem chi tiết hơn theo mức cao/trung bình/thấp và nhãn "Top applicant" (nằm trong top 50% ứng viên).
- Nhà tuyển dụng: **Hiring Assistant** (gói bổ sung của LinkedIn Recruiter) đánh giá và xếp hạng ứng viên, học từ hành động của recruiter (xem, liên hệ, chuyển vòng); 2026 tăng mức minh bạch về cách xếp hạng. LinkedIn nêu rõ **không tự động chuyển vòng hay loại ứng viên** trừ khi khách hàng tự bật.
- AI hỗ trợ viết tin và tự tạo tiêu chí nhắm đối tượng từ JD.

### 3.3. Bảng so sánh tính năng

| Tính năng | TopCV | ITviec | VietnamWorks | LinkedIn | **Dự án** |
|---|---|---|---|---|---|
| Tìm việc bằng ngôn ngữ tự nhiên / theo nghĩa | Không tìm thấy | Không tìm thấy | Không tìm thấy (phía ứng viên) | **Có** | **Có** (AI-03) |
| Gợi ý việc theo CV / hồ sơ | **Có** | Không tìm thấy | Không tìm thấy | **Có** | **Có** (AI-03 AC3) |
| Ứng viên biết mức phù hợp với một tin | Không tìm thấy | Không tìm thấy | Chưa xác nhận | **Có** (chi tiết hơn với Premium) | Chưa — đang ẩn (APP-02 AC1), xem CR-04 |
| Gợi ý sửa CV theo **một tin cụ thể** | Không tìm thấy | Không tìm thấy | Chưa xác nhận | Không tìm thấy | **Có** (AI-04) |
| Parse CV về dữ liệu có cấu trúc | **Có** (SHiring.ai) | Không tìm thấy | Không tìm thấy | Không tìm thấy | **Có** (AI-01) |
| Chấm điểm đơn ứng tuyển so với JD | Không rõ (CV Scout) | **Có**, kèm giải thích | **Có**, 4 tiêu chí | **Có**, xếp hạng | **Có**, kèm giải thích (AI-02) |
| Gợi ý ứng viên từ kho CV (sourcing) | Không tìm thấy | **Có** | **Có** | **Có** | Không — ngoài phạm vi |
| Gom CV từ nhiều trang khác | **Có** | Không | Không | Có (qua tích hợp ATS) | Không |
| AI hỗ trợ viết tin tuyển dụng | Không tìm thấy | Không tìm thấy | **Có** (Job Post AI) | **Có** | Không |
| Nêu rõ người quyết định, AI không tự loại | Không tìm thấy | Không tìm thấy | Có khuyến nghị tự xem lại | **Có** | **Có** (BR-06) |
| Chi phí tính năng AI cho nhà tuyển dụng | Gói trả phí | Gói tin cao cấp | Không rõ | Gói bổ sung | Miễn phí (dự án demo) |

### 3.4. Nhận định

1. **Các tính năng AI cốt lõi của dự án đều đã có trên thị trường.** Chấm điểm CV so với JD có ở ITviec, VietnamWorks, LinkedIn; tìm việc theo ngôn ngữ tự nhiên có ở LinkedIn; parse CV có ở TopCV. Dự án **không** nên tự giới thiệu là "ý tưởng mới". Giá trị của nó là **tái hiện các tính năng này với kiến trúc đúng** — đó cũng chính là điều nhà tuyển dụng backend muốn thấy.
2. **AI trên thị trường phục vụ nhà tuyển dụng nhiều hơn ứng viên.** Chấm điểm, xếp hạng, gợi ý ứng viên đều là tính năng phía nhà tuyển dụng và thường nằm trong gói trả phí. Phía ứng viên, chỉ LinkedIn cho biết rõ mức phù hợp, và không tìm thấy kênh nào gợi ý sửa CV theo **từng tin cụ thể**.
3. **Minh bạch và quyền quyết định của con người đang thành chuẩn.** LinkedIn nói rõ không tự loại ứng viên và tăng minh bạch về cách xếp hạng; VietnamWorks khuyên tự xem lại gợi ý. Nguyên tắc BR-06 của dự án đi đúng hướng.
4. **Sourcing (tìm ứng viên trong kho CV) là thế mạnh của các trang lớn** nhờ dữ liệu sẵn có. Dự án không có kho dữ liệu nên giữ nguyên quyết định để ngoài phạm vi.

### 3.5. Điểm khác biệt của dự án và bài học áp dụng

**Định vị:** *Nền tảng tuyển dụng nhỏ, minh bạch cho cả hai phía — ứng viên biết mình thiếu gì và sửa CV theo từng tin trước khi nộp; nhà tuyển dụng có điểm kèm giải thích nhưng luôn là người quyết định.*

| # | Điểm khác biệt | Dựa trên |
|---|---|---|
| D1 | **Vòng khép kín cho ứng viên:** tìm việc theo nghĩa → biết mình thiếu gì → sửa CV theo đúng tin → nộp, trong một luồng | AI-03, AI-04, APP-01 |
| D2 | **Minh bạch hai phía:** cùng một kết quả phân tích, recruiter thấy điểm và giải thích, ứng viên thấy kỹ năng còn thiếu | AI-02, CR-04 |
| D3 | **AI có trách nhiệm, kiểm chứng được:** không tự loại; không dùng tuổi, giới tính, ảnh, quê quán — và có test cho điều đó | BR-06, AI-02 AC4 |
| D4 | **Vẫn chạy khi AI lỗi:** mọi tính năng AI có đường dự phòng | business-analysis 2.5, NFR-04 |
| D5 | **Miễn phí cho nhà tuyển dụng nhỏ** (trong bối cảnh demo) — đối thủ để AI trong gói cao | |

**Bài học áp dụng** (đề xuất thay đổi, đưa sang BA-07 cùng CR-01 → CR-05):

| Mã | Đề xuất | Học từ | Ảnh hưởng |
|---|---|---|---|
| CR-06 | Kết quả chấm điểm có **điểm thành phần theo tiêu chí** (kỹ năng, kinh nghiệm, học vấn, mức độ phù hợp cấp bậc) ngoài điểm tổng | VietnamWorks (4 tiêu chí), ITviec (điểm theo nhiều yếu tố) | AI-02 AC1, schema `match_result`; giải thích rõ hơn và dễ kiểm tra hơn |
| CR-07 | Ứng viên thấy **mức phù hợp dạng nhãn** (cao / trung bình / thấp) thay vì con số — làm cách hiển thị cho CR-04 | LinkedIn Job Match | APP-02 AC1, CR-04 |
| CR-08 | AI **gợi ý tách kỹ năng bắt buộc / cộng điểm** từ mô tả tin khi recruiter tạo tin | VietnamWorks Job Post AI, LinkedIn AI viết tin | Đi kèm CR-01; Could, chỉ làm nếu còn thời gian |

Không áp dụng: sourcing từ kho CV, gom CV từ trang khác, học từ hành động của recruiter — cần dữ liệu lớn hoặc tích hợp bên ngoài, vượt phạm vi dự án 10 tuần.

### 3.6. Nguồn

Tra cứu ngày 07/12/2026.
- TopCV: [Giới thiệu](https://www.topcv.vn/gioi-thieu) · [SHiring là gì](https://www.topcv.vn/shiring-la-gi) · [VnEconomy: AI và Big Data giúp tối ưu tuyển dụng](https://vneconomy.vn/techconnect/ai-va-big-data-giup-toi-uu-hoa-hieu-qua-tuyen-dung-cho-doanh-nghiep.htm)
- ITviec: [AI Match – giới thiệu](https://itviec.com/blog/ai-match-gioi-thieu/) · [AI Match](https://itviec.com/ai-match) · [TalentConnect](https://itviec.com/blog/itviec-talentconnect-introduction)
- VietnamWorks: [AI Candidates Recommendation](https://faq.vietnamworks.com/employers-en/new-updated-features/candidates-recommendation) · [AI Application Screening](https://www.vietnamworks.com/hrinsider/sang-loc-nhanh-chong-toan-bo-ho-so-ung-tuyen-voi-ai-application-screening.html) · [Application Scoring](https://www.vietnamworks.com/hrinsider/application-scoring-feature-danh-gia-nhanh-ung-vien-day-manh-hieu-qua-tuyen-dung.html) · [Đánh giá ứng viên bằng VietnamWorks AI](https://faq.vietnamworks.com/employers-en/new-updated-features/use-vietnamworks-ai-to-evaluate-candidates)
- LinkedIn: [Hiring Assistant](https://business.linkedin.com/hire/hiring-assistant) · [2026 Hiring Release Wave 1](https://business.linkedin.com/hire/product-update/wave1-2026) · [AI Transparency – Hire](https://business.linkedin.com/hire/ai-transparency/hire) · [Premium – Top applicant](https://premium.linkedin.com/careers/top-applicant) · [Engadget: LinkedIn AI job search](https://www.engadget.com/social-media/linkedin-wants-you-to-tell-its-ai-about-your-dream-job-133046457.html) · [TechCrunch: AI tools for job hunters](https://techcrunch.com/2025/01/15/linkedin-ads-free-ai-tools-for-job-hunters-and-recruiters/)

---

## 4. Use case

### 4.1. Tác nhân

| Tác nhân | Loại | Mô tả |
|---|---|---|
| Khách | Chính | Người chưa đăng nhập: xem tin, đăng ký, đăng nhập |
| Ứng viên | Chính | Người dùng vai trò `CANDIDATE` |
| Nhà tuyển dụng | Chính | Người dùng vai trò `RECRUITER` |
| Admin | Chính | Người dùng vai trò `ADMIN` |
| Hệ thống (worker, lịch định kỳ) | Phụ, tự kích hoạt | Các việc chạy nền: parse CV, chấm điểm, embedding, gửi email, dọn tác vụ kẹt |
| LLM API | Phụ, bên ngoài | Sinh kết quả AI và embedding |
| Dịch vụ email | Phụ, bên ngoài | Gửi email thông báo |

Ứng viên, nhà tuyển dụng và admin đều kế thừa các use case của "Người dùng đã đăng nhập" (UC-02, UC-03).

### 4.2. Danh sách use case

| Mã | Use case | Tác nhân chính | Story |
|---|---|---|---|
| UC-01 | Đăng ký | Khách | AUTH-01 |
| UC-02 | Đăng nhập, duy trì phiên, đăng xuất | Khách, người dùng | AUTH-02, AUTH-03, AUTH-04 |
| UC-03 | Quản lý hồ sơ cá nhân, đổi mật khẩu | Người dùng | AUTH-06 |
| UC-04 | Xem chi tiết tin và công ty | Khách, ứng viên | JOB-06 |
| UC-05 | Tìm việc theo từ khoá và bộ lọc | Khách, ứng viên | JOB-05 |
| **UC-06** | **Tìm việc theo ngữ nghĩa** | Ứng viên | AI-03 |
| UC-07 | Xem việc hợp với CV của tôi | Ứng viên | AI-03 AC3 |
| UC-08 | Quản lý CV: upload, xem, tải, xoá | Ứng viên | CV-01, CV-02, AI-01 AC3 |
| UC-09 | Phân tích lại CV lỗi | Ứng viên | AI-01 AC4 |
| UC-10 | Xin gợi ý sửa CV theo một tin | Ứng viên | AI-04 |
| **UC-11** | **Nộp đơn** | Ứng viên | APP-01 |
| UC-12 | Theo dõi đơn của tôi | Ứng viên | APP-02 |
| UC-13 | Rút đơn | Ứng viên | APP-03 |
| UC-14 | Quản lý hồ sơ công ty | Nhà tuyển dụng | JOB-01 |
| UC-15 | Quản lý tin: tạo, sửa, đăng, đóng, xoá | Nhà tuyển dụng | JOB-02, JOB-03 |
| UC-16 | Xem danh sách tin của tôi | Nhà tuyển dụng | JOB-04 |
| **UC-17** | **Sàng lọc ứng viên bằng điểm AI** | Nhà tuyển dụng | APP-04, APP-05, AI-02 |
| UC-18 | Chấm lại đơn | Nhà tuyển dụng | AI-02 AC3 |
| UC-19 | Quản lý người dùng: tìm, khoá, mở khoá | Admin | ADMIN-01 |
| UC-20 | Gỡ tin vi phạm | Admin | ADMIN-02 |
| UC-21 | Xem thống kê | Admin | ADMIN-03 |
| UC-S1 | Parse CV | Hệ thống | AI-01 |
| UC-S2 | Chấm điểm đơn | Hệ thống | AI-02 |
| UC-S3 | Tạo embedding cho tin | Hệ thống | AI-03 AC1 |
| UC-S4 | Gửi email thông báo | Hệ thống | NOTI-01 → NOTI-04 |
| UC-S5 | Dọn và chạy lại tác vụ AI bị kẹt | Hệ thống | NFR-04, NFR-05 |

### 4.3. Sơ đồ use case

Mermaid không có loại sơ đồ use case riêng; dưới đây dùng flowchart: hình tròn là tác nhân, hình bo tròn là use case, khung là ranh giới hệ thống. Nét đứt là quan hệ `include` (luôn gọi) hoặc `extend` (gọi khi có điều kiện).

**Ứng viên và khách**

```mermaid
flowchart LR
    G((Khách)):::actor
    C((Ứng viên)):::actor
    subgraph SYS[AI Job Platform]
        UC01([UC-01 Đăng ký]):::core
        UC02([UC-02 Đăng nhập, đăng xuất]):::core
        UC04([UC-04 Xem chi tiết tin]):::core
        UC05([UC-05 Tìm theo từ khoá]):::core
        UC06([UC-06 Tìm theo ngữ nghĩa]):::ai
        UC07([UC-07 Việc hợp với CV]):::ai
        UC08([UC-08 Quản lý CV]):::core
        UC09([UC-09 Phân tích lại CV]):::ai
        UC10([UC-10 Gợi ý sửa CV]):::ai
        UC11([UC-11 Nộp đơn]):::core
        UC12([UC-12 Theo dõi đơn]):::core
        UC13([UC-13 Rút đơn]):::core
        US1([UC-S1 Parse CV]):::ai
        US2([UC-S2 Chấm điểm đơn]):::ai
    end
    LLM((LLM API)):::ext

    G --- UC01 & UC02 & UC04 & UC05
    C --- UC04 & UC05 & UC06 & UC07 & UC08 & UC10 & UC11 & UC12
    UC06 -. "extend: AI lỗi" .-> UC05
    UC08 -. include .-> US1
    UC09 -. "extend: CV lỗi" .-> UC08
    UC11 -. include .-> US2
    UC10 -. "extend: trước khi nộp" .-> UC11
    UC13 -. "extend: đơn còn mở" .-> UC12
    UC06 & UC10 & US1 & US2 --- LLM

    classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef ext fill:#fef3c7,stroke:#d97706,color:#78350f
```

**Nhà tuyển dụng và admin**

```mermaid
flowchart LR
    R((Nhà tuyển dụng)):::actor
    A((Admin)):::admin
    subgraph SYS[AI Job Platform]
        UC14([UC-14 Hồ sơ công ty]):::core
        UC15([UC-15 Quản lý tin]):::core
        UC16([UC-16 Tin của tôi]):::core
        UC17([UC-17 Sàng lọc ứng viên bằng điểm AI]):::ai
        UC18([UC-18 Chấm lại đơn]):::ai
        UC19([UC-19 Quản lý người dùng]):::admin
        UC20([UC-20 Gỡ tin vi phạm]):::admin
        UC21([UC-21 Thống kê]):::admin
        US2([UC-S2 Chấm điểm đơn]):::ai
        US3([UC-S3 Embedding tin]):::ai
        US4([UC-S4 Gửi email]):::core
    end
    LLM((LLM API)):::ext
    MAIL((Dịch vụ email)):::ext

    R --- UC14 & UC15 & UC16 & UC17
    A --- UC19 & UC20 & UC21
    UC15 -. "include: khi đăng hoặc sửa tin" .-> US3
    UC18 -. "extend: đơn lỗi hoặc JD đã sửa" .-> UC17
    UC18 -. include .-> US2
    UC17 -. "include: khi đổi trạng thái" .-> US4
    US2 & US3 --- LLM
    US4 --- MAIL

    classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef admin fill:#fce7f3,stroke:#db2777,color:#831843
    classDef ext fill:#fef3c7,stroke:#d97706,color:#78350f
```

**Việc chạy nền của hệ thống**

```mermaid
flowchart LR
    T((Hệ thống<br/>worker, lịch định kỳ)):::actor
    subgraph SYS[AI Job Platform]
        US1([UC-S1 Parse CV]):::ai
        US2([UC-S2 Chấm điểm đơn]):::ai
        US3([UC-S3 Embedding tin]):::ai
        US4([UC-S4 Gửi email]):::core
        US5([UC-S5 Dọn tác vụ kẹt]):::maint
    end
    LLM((LLM API)):::ext
    MAIL((Dịch vụ email)):::ext
    T --- US1 & US2 & US3 & US4 & US5
    US5 -. "chạy lại" .-> US1 & US2 & US3
    US1 & US2 & US3 --- LLM
    US4 --- MAIL

    classDef actor fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef ai fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef maint fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef ext fill:#fef3c7,stroke:#d97706,color:#78350f
```

### 4.4. Đặc tả UC-11: Nộp đơn

| Mục | Nội dung |
|---|---|
| Tác nhân chính | Ứng viên |
| Tác nhân phụ | Hệ thống (UC-S2 chấm điểm, UC-S4 gửi email) |
| Mục tiêu | Gửi một CV vào một tin tuyển dụng để được xét |
| Story | APP-01; liên quan NOTI-01, NOTI-02, AI-02 |
| Tiền điều kiện | Ứng viên đã đăng nhập, tài khoản `ACTIVE`; tin đang hiển thị (`OPEN`, còn hạn theo BR-08, không bị ẩn hay xoá) |
| Kích hoạt | Bấm "Ứng tuyển" trên trang chi tiết tin |
| Hậu điều kiện (thành công) | Có đúng 1 đơn `SUBMITTED`, `ai_status = PENDING`, gắn đúng bản CV đã chọn (BR-07); lịch sử có dòng `null → SUBMITTED`; việc chấm điểm và email nằm trong hàng đợi |
| Hậu điều kiện (thất bại) | Không có đơn nào được tạo, dữ liệu không đổi |

**Luồng chính**
1. Ứng viên bấm "Ứng tuyển".
2. Hệ thống hiện form: danh sách CV chưa ẩn (chọn sẵn CV mặc định, kèm trạng thái phân tích), ô thư giới thiệu, nút "Gợi ý sửa CV cho tin này".
3. Ứng viên chọn CV, nhập thư giới thiệu (tuỳ chọn), bấm "Nộp".
4. Hệ thống kiểm tra: tin vẫn hiển thị; CV thuộc ứng viên và chưa ẩn; ứng viên chưa có đơn cho tin này; thư ≤ 2.000 ký tự.
5. Hệ thống tạo đơn và dòng lịch sử trong một transaction.
6. Hệ thống đưa vào hàng đợi: chấm điểm (UC-S2), email báo nhà tuyển dụng (NOTI-01), email xác nhận cho ứng viên (NOTI-02).
7. Hệ thống báo nộp thành công trong < 500 ms và chuyển tới "Đơn của tôi" (UC-12).

**Luồng thay thế**
- **A1 — Chưa đăng nhập** (bước 1): chuyển tới trang đăng nhập; đăng nhập xong quay lại đúng tin đó. Tài khoản không phải ứng viên thì không thấy nút "Ứng tuyển".
- **A2 — Chưa có CV** (bước 2): form hiện nút upload (UC-08). Upload xong quay lại bước 2 với CV mới được chọn sẵn, **không cần chờ** phân tích xong.
- **A3 — Muốn sửa CV trước** (bước 2): chạy UC-10. Ứng viên có thể upload bản CV đã sửa rồi quay lại bước 2.
- **A4 — CV chưa phân tích xong hoặc phân tích lỗi** (bước 4): vẫn cho nộp (APP-01 AC4); hiển thị lưu ý "Điểm phù hợp sẽ có sau khi CV được phân tích".

**Ngoại lệ**
- **E1 — Đã nộp tin này** (bước 4): `409`, thông báo "Bạn đã ứng tuyển tin này" kèm link tới đơn cũ.
- **E2 — Tin vừa đóng hoặc hết hạn** trong lúc điền form (bước 4): `422`, thông báo "Tin đã ngừng nhận hồ sơ".
- **E3 — CV không thuộc ứng viên hoặc đã ẩn** (bước 4): `404`.
- **E4 — Thư giới thiệu quá dài** (bước 4): `400` kèm lỗi theo trường.
- **E5 — Bấm nộp hai lần liên tiếp** (bước 5): ràng buộc unique `(job_id, candidate_id)` đảm bảo chỉ một đơn được tạo; lần thứ hai nhận `409`.
- **E6 — Đẩy hàng đợi lỗi** (bước 6): đơn vẫn được tạo và báo thành công; bản ghi `PENDING` được UC-S5 đẩy lại (NFR-04). Ứng viên không thấy lỗi.

**Quy tắc và yêu cầu liên quan:** BR-03, BR-05, BR-07, BR-08, AUTH-05 AC2, NFR-02.

### 4.5. Đặc tả UC-17: Sàng lọc ứng viên bằng điểm AI

| Mục | Nội dung |
|---|---|
| Tác nhân chính | Nhà tuyển dụng |
| Tác nhân phụ | Hệ thống (UC-S2, UC-S4) |
| Mục tiêu | Nhanh chóng tìm ra ứng viên phù hợp trong số các đơn của một tin và ra quyết định cho từng đơn |
| Story | APP-04, APP-05, AI-02; liên quan NOTI-03 |
| Tiền điều kiện | Nhà tuyển dụng đã đăng nhập, `ACTIVE`, có company; tin thuộc company đó; tin có ít nhất 1 đơn |
| Kích hoạt | Mở một tin trong "Tin của tôi" (UC-16) → tab "Ứng viên" |
| Hậu điều kiện (thành công) | Các đơn đã xử lý có trạng thái mới và dòng lịch sử (ai đổi, lúc nào, từ đâu sang đâu); ứng viên thấy trạng thái mới (UC-12) |
| Hậu điều kiện (thất bại) | Trạng thái đơn không đổi |

**Luồng chính**
1. Nhà tuyển dụng mở danh sách ứng viên của tin.
2. Hệ thống hiển thị các đơn **xếp theo điểm giảm dần**: tên ứng viên, điểm, tóm tắt lý do, trạng thái đơn, trạng thái AI, ngày nộp. Đơn chưa có điểm nằm cuối (APP-04).
3. Nhà tuyển dụng lọc theo trạng thái hoặc khoảng điểm (tuỳ chọn).
4. Nhà tuyển dụng mở chi tiết một đơn.
5. Hệ thống hiển thị: link xem file CV (có thời hạn), dữ liệu đã parse, điểm, điểm mạnh, điểm thiếu, kỹ năng khớp và thiếu, thư giới thiệu, lịch sử trạng thái. Nếu đơn đang `SUBMITTED`, hệ thống tự chuyển sang `REVIEWING` và ghi lịch sử (APP-05 AC3).
6. Nhà tuyển dụng đọc giải thích, đối chiếu với file CV khi cần, rồi chọn trạng thái mới: `SHORTLISTED` hoặc `REJECTED` (hoặc `HIRED` nếu đơn đang `SHORTLISTED`).
7. Hệ thống kiểm tra bước chuyển hợp lệ theo BR-05, cập nhật trạng thái, ghi lịch sử và đưa email báo ứng viên vào hàng đợi (NOTI-03).
8. Nhà tuyển dụng quay lại danh sách và lặp lại bước 4–7 với đơn tiếp theo.

**Luồng thay thế**
- **A1 — Đơn đang chấm** (`PENDING`, `PROCESSING`) (bước 2, 5): hiện nhãn "Đang chấm"; nhà tuyển dụng vẫn mở và đánh giá thủ công bằng file CV.
- **A2 — Đơn chấm lỗi** (`FAILED`) (bước 2, 5): hiện lý do lỗi; nhà tuyển dụng bấm "Chấm lại" (UC-18) hoặc đánh giá thủ công.
- **A3 — JD đã sửa sau khi chấm** (bước 5): nhà tuyển dụng bấm "Chấm lại" để có điểm theo JD mới (AI-02 AC3).
- **A4 — Không đồng ý với điểm AI** (bước 6): nhà tuyển dụng quyết định theo đánh giá của mình. Hệ thống **không chặn** việc chọn đơn điểm thấp hay loại đơn điểm cao (BR-06).
- **A5 — Loại hàng loạt** (bước 6, chỉ khi CR-03 được duyệt): chọn nhiều đơn trên danh sách → `REJECTED` cùng lúc; mỗi đơn vẫn có dòng lịch sử riêng.

**Ngoại lệ**
- **E1 — Tin không thuộc company của nhà tuyển dụng** (bước 1): `404`.
- **E2 — Bước chuyển không hợp lệ**, ví dụ từ trạng thái cuối hoặc nhảy `REVIEWING → HIRED` (bước 7): `422`.
- **E3 — Ứng viên vừa rút đơn** trong lúc nhà tuyển dụng đang xem (bước 7): `422`, thông báo "Ứng viên đã rút đơn", tải lại chi tiết.
- **E4 — Chấm lại quá 3 lần trong ngày** (A2, A3): `429`.
- **E5 — Link xem CV hết hạn** (15 phút) (bước 6): tải lại trang để lấy link mới.

**Quy tắc và yêu cầu liên quan:** BR-05, BR-06, AUTH-05 AC2, AI-02 AC4, NFR-11.

### 4.6. Đặc tả UC-06: Tìm việc theo ngữ nghĩa

| Mục | Nội dung |
|---|---|
| Tác nhân chính | Ứng viên |
| Tác nhân phụ | LLM API (tạo embedding câu truy vấn) |
| Mục tiêu | Tìm được tin phù hợp bằng câu mô tả tự nhiên, không phụ thuộc cách viết từ khoá |
| Story | AI-03; liên quan JOB-05 |
| Tiền điều kiện | Ứng viên đã đăng nhập (xem câu hỏi Q1 ở mục 4.7) |
| Kích hoạt | Nhập câu mô tả vào ô tìm kiếm ở chế độ "Tìm theo mô tả" |
| Hậu điều kiện | Không thay đổi dữ liệu nghiệp vụ; chỉ ghi cache embedding và `ai_calls` |

**Luồng chính**
1. Ứng viên nhập câu mô tả, ví dụ "backend NodeJS cho người mới, làm remote", và có thể chọn thêm bộ lọc (địa điểm, hình thức, cấp bậc, khoảng lương).
2. Hệ thống kiểm tra độ dài câu (3–300 ký tự) và giới hạn request.
3. Hệ thống tạo embedding cho câu truy vấn: tra cache trước, gọi LLM nếu chưa có, chờ tối đa 3 giây.
4. Hệ thống tìm trong các tin đang hiển thị, áp dụng bộ lọc, xếp theo độ tương đồng, phân trang.
5. Hệ thống trả kết quả (p95 < 800 ms, NFR-01). Ứng viên xem danh sách, mở chi tiết (UC-04) hoặc nộp đơn (UC-11).

**Luồng thay thế**
- **A1 — "Việc hợp với CV của tôi"** (UC-07): bỏ bước 1–3; hệ thống dùng embedding của CV mặc định, trả 20 tin phù hợp nhất.
- **A2 — Câu truy vấn rỗng** (bước 2): chạy như UC-05, sắp theo mới nhất.
- **A3 — Câu truy vấn đã có trong cache** (bước 3): không gọi LLM.

**Ngoại lệ**
- **E1 — Tạo embedding lỗi, quá 3 giây hoặc hết giới hạn LLM trong ngày** (bước 3): chuyển sang tìm từ khoá (UC-05) với cùng câu và bộ lọc, trả cờ `fallback: true`; giao diện ghi "Đang hiển thị kết quả theo từ khoá" (AI-03 AC4).
- **E2 — Không có kết quả** (bước 5): gợi ý bỏ bớt bộ lọc hoặc viết câu khác.
- **E3 — Chưa có CV mặc định, hoặc CV chưa phân tích xong** (A1): thông báo tương ứng và gợi ý upload CV (UC-08).
- **E4 — Vượt giới hạn request chung** (bước 2): `429`.

**Quy tắc và yêu cầu liên quan:** BR-08 (tin còn hạn), AI-03, NFR-01, NFR-17.

**Ghi chú:** tin vừa đăng cần vài giây để có embedding (UC-S3), trong khoảng đó chưa xuất hiện ở kết quả tìm theo ngữ nghĩa nhưng vẫn tìm được bằng từ khoá. Chấp nhận được cho MVP.

### 4.7. Phát hiện mới (đưa sang BA-07)

| Mã | Câu hỏi / đề xuất | Lý do |
|---|---|---|
| Q1 | Khách chưa đăng nhập có được tìm theo ngữ nghĩa không? Đề xuất: **có**, với giới hạn request chặt hơn theo IP | AI-03 chỉ ghi "ứng viên", trong khi khách đã xem và tìm tin từ khoá được (JOB-05, JOB-06). Bắt đăng nhập mới tìm được sẽ làm mất người dùng mới; nhưng mỗi lần tìm tốn một lượt gọi LLM |
| Q2 | Khi nộp đơn, ứng viên upload CV mới ngay trong form (UC-11 A2)? Đề xuất: **có** | Story CV-01 và APP-01 tách rời; thiếu luồng này thì người mới phải rời trang tin để upload rồi quay lại |
| Q3 | Chuyển `HIRED` có cần bước xác nhận và có đóng tin khi đủ người không? Đề xuất: chỉ cần hộp thoại xác nhận, không tự đóng tin | `HIRED` là trạng thái cuối, bấm nhầm không sửa được |

---

## 5. Sơ đồ trạng thái

Ba đối tượng có vòng đời quan trọng: **tin tuyển dụng**, **đơn ứng tuyển** và **tác vụ AI**. Mỗi đối tượng có sơ đồ và bảng chuyển trạng thái (ai làm, điều kiện, việc đi kèm). Một bước chuyển không có trong bảng là **không hợp lệ** và API trả `422`.

### 5.1. Tin tuyển dụng

Trạng thái lưu trong cột `status` chỉ có 3 giá trị (BR-04). "Hết hạn", "bị ẩn" và "đã xoá" **không phải trạng thái** mà là điều kiện đi kèm, kiểm tra mỗi khi đọc (JOB-03 AC2, ADMIN-02, JOB-03 AC3). Nhờ vậy không cần job định kỳ để đổi trạng thái khi tới hạn.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Tạo tin
    DRAFT --> OPEN: Đăng tin
    OPEN --> CLOSED: Đóng tin
    DRAFT --> [*]: Xoá
    OPEN --> [*]: Xoá (khi chưa có đơn)
    CLOSED --> [*]: Xoá (khi chưa có đơn)

    state OPEN {
        [*] --> DangNhan
        DangNhan: Đang nhận hồ sơ
        HetHan: Hết hạn (deadline đã qua)
        DangNhan --> HetHan: Qua hết ngày deadline
        HetHan --> DangNhan: Sửa deadline sang ngày sau
    }

    classDef draft fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef active fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef warn fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef closed fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class DRAFT draft
    class DangNhan active
    class HetHan warn
    class CLOSED closed
```

| Từ | Sang | Ai | Điều kiện | Việc đi kèm |
|---|---|---|---|---|
| — | `DRAFT` | Nhà tuyển dụng | Đã có company (JOB-01); dữ liệu hợp lệ (JOB-02) | |
| `DRAFT` | `OPEN` | Nhà tuyển dụng | Đủ trường bắt buộc; deadline ≥ hôm nay (giờ Việt Nam) | Ghi `published_at` lần đầu; tạo embedding (UC-S3) |
| `OPEN` | `CLOSED` | Nhà tuyển dụng | | Ngừng nhận đơn; đơn đã có giữ nguyên, vẫn xử lý được |
| `DRAFT` | xoá mềm | Nhà tuyển dụng | | Ghi `deleted_at` |
| `OPEN`, `CLOSED` | xoá mềm | Nhà tuyển dụng | Tin **chưa có đơn nào** | Ghi `deleted_at` |
| `OPEN` (sửa) | `OPEN` | Nhà tuyển dụng | Dữ liệu hợp lệ | Nội dung đổi → tạo lại embedding; đơn đã chấm **không** tự chấm lại, nhà tuyển dụng tự bấm (AI-02 AC3) |
| bất kỳ | ẩn | Admin | | Ghi `hidden_at`, `hidden_reason`; tin biến khỏi tìm kiếm và không nhận đơn (ADMIN-02) |

Không hợp lệ: `OPEN → DRAFT`, `CLOSED → DRAFT` (BR-04); `CLOSED → OPEN` (chưa có quy định, xem Q4).

**Tin có hiển thị với ứng viên không** = `OPEN` **và** còn hạn **và** không bị ẩn **và** không bị xoá. Chỉ khi đó tin mới hiện trong tìm kiếm và nhận đơn.

### 5.2. Đơn ứng tuyển

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: Ứng viên nộp
    SUBMITTED --> REVIEWING: Recruiter mở chi tiết lần đầu (tự động)
    REVIEWING --> SHORTLISTED: Recruiter chọn
    SHORTLISTED --> HIRED: Recruiter xác nhận tuyển
    SUBMITTED --> REJECTED: Recruiter loại
    REVIEWING --> REJECTED: Recruiter loại
    SHORTLISTED --> REJECTED: Recruiter loại
    SUBMITTED --> WITHDRAWN: Ứng viên rút
    REVIEWING --> WITHDRAWN: Ứng viên rút
    HIRED --> [*]
    REJECTED --> [*]
    WITHDRAWN --> [*]

    classDef pending fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef progress fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef shortlist fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef ok fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef stop fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class SUBMITTED pending
    class REVIEWING progress
    class SHORTLISTED shortlist
    class HIRED ok
    class REJECTED,WITHDRAWN stop
```

| Từ | Sang | Ai | Điều kiện | Việc đi kèm |
|---|---|---|---|---|
| — | `SUBMITTED` | Ứng viên | Tin đang hiển thị; chưa có đơn cho tin này (BR-03) | Lịch sử `null → SUBMITTED`; đẩy chấm điểm; email NOTI-01, NOTI-02 |
| `SUBMITTED` | `REVIEWING` | Hệ thống, khi recruiter mở chi tiết lần đầu | | Lịch sử ghi người đổi là recruiter đó (APP-05 AC3) |
| `REVIEWING` | `SHORTLISTED` | Nhà tuyển dụng | | Lịch sử; email NOTI-03 |
| `SHORTLISTED` | `HIRED` | Nhà tuyển dụng | Xác nhận qua hộp thoại (Q3) | Lịch sử |
| `SUBMITTED`, `REVIEWING`, `SHORTLISTED` | `REJECTED` | Nhà tuyển dụng | | Lịch sử; email NOTI-03 |
| `SUBMITTED`, `REVIEWING` | `WITHDRAWN` | Ứng viên | | Lịch sử (APP-03) |

Không hợp lệ: nhảy bước (`SUBMITTED → SHORTLISTED`, `REVIEWING → HIRED`), rút đơn khi đã `SHORTLISTED`, mọi bước ra khỏi `HIRED`, `REJECTED`, `WITHDRAWN`.

**Đơn và các đối tượng khác:**
- Trạng thái đơn và trạng thái AI của đơn **độc lập**: recruiter đổi trạng thái đơn được dù AI đang chấm hay chấm lỗi (UC-17 A1, A2).
- Tin bị đóng, hết hạn hoặc bị admin ẩn: đơn đã có **giữ nguyên**, recruiter vẫn xử lý tiếp được (JOB-03 AC1).
- Ứng viên bị khoá tài khoản: đơn giữ nguyên, recruiter vẫn xem được.
- Hai người thao tác cùng lúc (ứng viên rút đơn khi recruiter đang chọn): cập nhật có điều kiện trên trạng thái hiện tại (`UPDATE ... WHERE status = :from`), bên đến sau nhận `422` (UC-17 E3).

### 5.3. Tác vụ AI

Dùng chung cho các đối tượng có cột `ai_status`: **CV** (parse), **đơn** (chấm điểm), **gợi ý sửa CV**. Embedding của tin không dùng `ai_status`; trạng thái của nó suy ra từ `embedding` và `embedding_hash` (đã có hay chưa, có khớp nội dung hiện tại không).

```mermaid
stateDiagram-v2
    [*] --> PENDING: Tạo bản ghi, đẩy vào hàng đợi
    PENDING --> PROCESSING: Worker nhận việc
    PENDING --> PENDING: Hết giới hạn LLM trong ngày (chờ sang ngày)
    PENDING --> PENDING: Chấm điểm - CV chưa parse xong (hoãn 30s)
    PENDING --> FAILED: Chấm điểm - CV lỗi hoặc chờ quá 15 phút
    PROCESSING --> DONE: Kết quả hợp lệ
    PROCESSING --> PROCESSING: Lỗi tạm thời, thử lại (tối đa 3 lần)
    PROCESSING --> FAILED: Hết lượt thử hoặc lỗi không thể thử lại
    PROCESSING --> PENDING: Kẹt quá 10 phút (worker chết)
    FAILED --> PENDING: Người dùng bấm thử lại / CV được parse lại
    DONE --> PENDING: Chấm lại sau khi sửa JD
    DONE --> [*]

    classDef pending fill:#f1f5f9,stroke:#64748b,color:#1e293b
    classDef running fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef ok fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef fail fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class PENDING pending
    class PROCESSING running
    class DONE ok
    class FAILED fail
```

| Từ | Sang | Ai / sự kiện | Điều kiện | Ghi chú |
|---|---|---|---|---|
| — | `PENDING` | API | Upload CV, nộp đơn, xin gợi ý | Commit DB xong mới đẩy hàng đợi |
| `PENDING` | `PROCESSING` | Worker | | Ghi `ai_updated_at` |
| `PENDING` | `PENDING` | Worker | Hết giới hạn LLM trong ngày (NFR-17) | Hoãn tới 00:05 giờ Việt Nam hôm sau |
| `PENDING` | `PENDING` | Worker (chấm điểm) | CV chưa parse xong | Hoãn 30 giây, tối đa 30 lần |
| `PENDING` | `FAILED` | Worker (chấm điểm) | CV `FAILED`, hoặc đã hoãn quá 15 phút | Lý do "CV chưa phân tích được" (AI-02 AC2) |
| `PROCESSING` | `DONE` | Worker | Kết quả qua kiểm tra schema | Lưu kết quả; ghi cache, `ai_calls` |
| `PROCESSING` | `PROCESSING` | Worker | Lỗi tạm thời: LLM lỗi, timeout, sai schema, `429` từ LLM | BullMQ thử lại với backoff; tối đa 3 lần |
| `PROCESSING` | `FAILED` | Worker | Hết 3 lượt; hoặc lỗi không thể thử lại (PDF ảnh scan — AI-01 AC2) | Ghi `ai_error` ngắn, không lộ chi tiết nội bộ |
| `PROCESSING` | `PENDING` | `maintenance` (UC-S5) | `ai_updated_at` quá 10 phút | Đẩy lại hàng đợi (NFR-05) |
| `FAILED` | `PENDING` | Ứng viên (parse lại), nhà tuyển dụng (chấm lại) | Trong giới hạn 3 lần/ngày (AI-01 AC4, AI-02 AC3) | PDF ảnh scan không được parse lại |
| `FAILED` | `PENDING` | Hệ thống | CV vừa parse lại thành công → các đơn dùng CV đó đang `FAILED` vì CV lỗi | AI-01 AC4 |
| `DONE` | `PENDING` | Nhà tuyển dụng (chấm lại) | JD đã sửa; trong giới hạn 3 lần/ngày | Nội dung không đổi thì trả lại kết quả trong cache |

**Người dùng thấy gì:**

| `ai_status` | Ứng viên (CV) | Nhà tuyển dụng (đơn) |
|---|---|---|
| `PENDING`, `PROCESSING` | "Đang phân tích CV" | "Đang chấm", đơn nằm cuối danh sách |
| `DONE` | Dữ liệu đã trích xuất | Điểm và giải thích |
| `FAILED` | Lý do + nút "Phân tích lại" (trừ PDF ảnh scan) | Lý do + nút "Chấm lại"; vẫn đọc được file CV |

### 5.4. Các đối tượng khác (không cần sơ đồ)

| Đối tượng | Trạng thái | Chuyển |
|---|---|---|
| Tài khoản | `ACTIVE` ↔ `LOCKED` | Admin khoá/mở (ADMIN-01); khoá thì thu hồi mọi phiên |
| CV | Đang dùng → Ẩn hoặc Xoá | CV đã dùng trong đơn chỉ ẩn; chưa dùng thì xoá hẳn (CV-02 AC1); đơn luôn giữ bản CV lúc nộp (BR-07) |
| Refresh token | Hợp lệ → Đã thay / Đã thu hồi / Hết hạn | Xem architecture.md mục 5.4 |

### 5.5. Phát hiện mới (đưa sang BA-07)

| Mã | Câu hỏi / đề xuất | Lý do |
|---|---|---|
| Q4 | Có cho **mở lại** tin đã đóng (`CLOSED → OPEN`) không? Đề xuất: **có**, nếu deadline còn hạn | Recruiter đóng nhầm hoặc cần tuyển thêm; hiện BR-04 không nói, nếu cấm thì phải tạo tin mới và mất danh sách ứng viên cũ |
| Q5 | Admin có **bỏ ẩn** tin được không? Đề xuất: **có**, ghi `audit_logs` | ADMIN-02 chỉ có ẩn; ẩn nhầm thì không khôi phục được |
| Q6 | Sửa nội dung tin **đã có đơn**: có hạn chế gì không? Đề xuất: cho sửa, hiện cảnh báo "Các đơn đã chấm theo nội dung cũ" kèm nút chấm lại tất cả | Sửa JD làm điểm cũ mất ý nghĩa; nhưng chấm lại hàng loạt tốn lượt LLM, nên để người dùng chủ động |
| Q7 | Trong `PROCESSING`, các lần thử lại có hiện cho người dùng không? Đề xuất: **không**, vẫn hiện "Đang phân tích" | Tránh trạng thái nhấp nháy; số lần thử chỉ ghi log |

---

## 6. Kết quả chốt yêu cầu (BA-07)

Ngày 2026-12-07. Danh sách quyết định đầy đủ nằm ở **requirements.md mục 8**. Tóm tắt:

- **Duyệt:** CR-01 → CR-07; Q1 → Q10 theo đề xuất.
- **Không duyệt:** CR-08 (AI gợi ý tách kỹ năng khi tạo tin) — để sau MVP.
- **Story mới:** APP-06 Loại nhiều đơn cùng lúc (Should), APP-07 Xuất danh sách rút gọn (Should).
- **Đổi mức ưu tiên:** NOTI-03 từ Could lên Should.
- **Câu hỏi mở cũ:** ứng viên không thấy điểm số nhưng thấy nhãn mức phù hợp và kỹ năng thiếu khi bị từ chối; không xác thực email; một company một recruiter.

### 6.1. Điểm nghẽn sau khi chốt

| Điểm nghẽn | Trước BA-07 | Sau BA-07 |
|---|---|---|
| P2 Không biết CV hợp đến đâu | Một phần | Phần lớn — có gợi ý sửa CV và, khi bị từ chối, biết mức phù hợp và kỹ năng thiếu |
| P3 Không có phản hồi | Một phần | Phần lớn — email khi đổi trạng thái (Should), loại hàng loạt giúp recruiter chịu báo kết quả |
| P9 Danh sách rút gọn thiếu lý do | Một phần | Đầy đủ — link chỉ đọc cho trưởng nhóm (APP-07) |
| P10 JD không tách bắt buộc / cộng điểm | Chưa | Đầy đủ — JOB-02 AC4 |

### 6.2. Việc cập nhật ở BA-08 (đã làm)

| Tài liệu | Thay đổi |
|---|---|
| erd.md | `jobs`: thay `skills` bằng `required_skills`, `nice_to_have_skills`; `match_result` thêm điểm thành phần; `jobs.rescore_all_at` (giới hạn chấm lại tất cả 1 lần/ngày) hoặc bộ đếm Redis; bảng mới `shortlist_shares` (token hash, job, hết hạn, thu hồi) cho APP-07 |
| architecture.md | Endpoint công khai cho link chỉ đọc (APP-07); rate limit tìm theo mô tả cho khách; prompt chấm điểm dùng kỹ năng bắt buộc / cộng điểm và trả điểm thành phần; luồng chấm lại tất cả |
| wireframes | Bỏ ký hiệu "chỉ khi được duyệt" ở các phần đã duyệt; bỏ ô "AI gợi ý tách kỹ năng" (CR-08) trên W11; thêm nút "Chia sẻ danh sách rút gọn" trên W12 |
| plan.md | Thêm khoảng **16 giờ** cho các quyết định trên; cân lại S5 (dồn nhiều việc nhất) và S7 |

Ước lượng giờ thêm: CR-01 1.5 · CR-03 2 · CR-04 + CR-07 2 · CR-05 3 · CR-06 1 · Q1 0.5 · Q2 1 · Q3 0.5 · Q4 0.5 · Q5 0.5 · Q6 1.5 · Q8 1 · Q9 0.5 · Q10 0.5 → **khoảng 16 giờ**.

### 6.3. Kết quả BA-08

- **erd.md, architecture.md** lên bản 0.3; **wireframes** lên bản 0.2 (thêm W17 cho link chia sẻ, bỏ mọi ghi chú "chỉ khi được duyệt").
- **plan.md** lên bản 0.4: 16 giờ việc mới được chia vào S2, S4 → S8. Tổng ~190 giờ vượt năng lực 10 tuần nên thêm **S9** (15/02 – 21/02/2027), M4 lùi 1 tuần sang 21/02 (đã chốt 07/12/2026, giữ nguyên phạm vi).
- **requirements.md** lên **1.0** (mốc M0): rà theo checklist ở mục 9, thêm AC cho APP-03 và NOTI-02; thay đổi sau đó phải ghi vào bảng quản lý thay đổi.
- Giả định A1–A5 (mục 1.7) được kiểm chứng bằng phỏng vấn 1 HR và 2–3 sinh viên ở task S0-11 (chốt 07/12/2026); kết quả ghi vào mục 1.7.
