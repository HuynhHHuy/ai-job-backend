# Requirements: AI Job Platform

Ngày: 2026-12-07 · Phiên bản: **1.2** · Trạng thái: **đã duyệt** (mốc M0, BA-08); thay đổi sau bản này theo mục 9 · Liên quan: [design.md](design.md), [architecture.md](architecture.md), [erd.md](erd.md), [plan.md](plan.md)

## 1. Giới thiệu

### 1.1. Mục đích
Tài liệu mô tả **cái gì** hệ thống phải làm cho bản MVP: người dùng là ai, họ cần gì (user story), khi nào một yêu cầu được coi là xong (tiêu chí chấp nhận), và các yêu cầu phi chức năng. **Làm thế nào** thì nằm ở `design.md` và `architecture.md`.

### 1.2. Phạm vi
Nền tảng tuyển dụng trên web: nhà tuyển dụng đăng tin, ứng viên tìm việc và nộp CV. AI hỗ trợ 4 việc: parse CV, chấm điểm CV so với JD, tìm việc theo ngữ nghĩa, gợi ý sửa CV.

**Ngoài phạm vi MVP:** chat realtime, thanh toán, app mobile, microservices, đa ngôn ngữ (giao diện chỉ tiếng Việt), đăng nhập bằng mạng xã hội, xác thực email, quên mật khẩu qua email (admin không đặt lại mật khẩu hộ; người dùng tạo tài khoản mới nếu quên), phỏng vấn trực tuyến, quản lý nhiều recruiter cho một company, OCR cho CV dạng ảnh.

### 1.3. Thuật ngữ
| Thuật ngữ | Nghĩa |
|---|---|
| JD | Job description: nội dung tin tuyển dụng |
| CV | File PDF của ứng viên và dữ liệu trích xuất từ nó |
| Đơn ứng tuyển (Application) | Một lần ứng viên nộp một CV vào một tin |
| Điểm phù hợp (match score) | Số nguyên 0–100 do AI chấm, kèm giải thích |
| Trạng thái AI (ai_status) | `PENDING` → `PROCESSING` → `DONE` hoặc `FAILED` |
| Embedding | Vector biểu diễn ngữ nghĩa của văn bản, dùng cho semantic search |

### 1.4. Mức ưu tiên
- **Must:** bắt buộc cho MVP; thiếu thì demo không đủ.
- **Should:** nên có; bỏ được nếu trễ tiến độ.
- **Could:** làm nếu dư thời gian.

## 2. Personas

| Persona | Mô tả | Mục tiêu chính | Nỗi đau hiện tại |
|---|---|---|---|
| **Ứng viên** (CANDIDATE) — Minh, 22 tuổi, sinh viên năm cuối ngành CNTT | Tìm việc fresher/intern, có 1 CV PDF, dùng laptop và điện thoại | Tìm đúng việc hợp kỹ năng, biết CV mình hợp tin nào, sửa CV cho từng tin | Tìm theo từ khoá bỏ sót việc phù hợp; nộp nhiều nơi không biết vì sao trượt |
| **Nhà tuyển dụng** (RECRUITER) — Chị Hà, HR của công ty phần mềm 50 người | Đăng 3–5 tin mỗi tháng, mỗi tin nhận 50–200 CV | Lọc nhanh ứng viên phù hợp nhất | Đọc thủ công hàng trăm CV, dễ bỏ sót người giỏi |
| **Quản trị** (ADMIN) — người vận hành nền tảng | Kiểm duyệt nội dung, xử lý tài khoản vi phạm | Giữ nền tảng sạch, xem tình hình sử dụng | Không có công cụ khoá tài khoản hoặc gỡ tin vi phạm |

## 3. Yêu cầu chức năng (user stories)

Định dạng: *Là [vai trò], tôi muốn [hành động], để [lợi ích].* Tiêu chí chấp nhận (AC) viết theo Given / When / Then khi cần. Mã story dùng để đặt tên issue, nhánh và commit.

### 3.1. Epic AUTH: Tài khoản và phân quyền (Sprint 1, 8)

**AUTH-01 · Đăng ký** · Must
Là khách, tôi muốn đăng ký bằng email và mật khẩu, chọn vai trò ứng viên hoặc nhà tuyển dụng, để dùng nền tảng.
- AC1: Email hợp lệ và chưa tồn tại (không phân biệt hoa thường); mật khẩu ≥ 8 ký tự, có chữ và số. Sai thì trả `400` kèm lỗi theo từng trường.
- AC2: Email đã tồn tại → `409`.
- AC3: Không thể tự đăng ký vai trò ADMIN.
- AC4: Mật khẩu lưu dạng hash argon2id, không bao giờ trả về trong response.
- AC5: Đăng ký thành công trả về access token và refresh token như khi đăng nhập.

**AUTH-02 · Đăng nhập** · Must
Là người dùng, tôi muốn đăng nhập bằng email và mật khẩu để truy cập chức năng theo vai trò.
- AC1: Đúng thông tin → trả access token (hết hạn 15 phút) và refresh token (hết hạn 7 ngày).
- AC2: Sai email hoặc mật khẩu → `401` với cùng một thông báo, không tiết lộ email có tồn tại hay không.
- AC3: Tài khoản bị khoá → `403`.
- AC4: Quá 5 lần **sai** trong 15 phút với cùng cặp IP + email → `429` cho tới hết cửa sổ 15 phút. Chỉ đếm lần sai; đăng nhập đúng thì xoá bộ đếm.

**AUTH-03 · Làm mới phiên** · Must
Là người dùng, tôi muốn phiên được gia hạn tự động để không phải đăng nhập lại liên tục.
- AC1: Gửi refresh token hợp lệ → nhận cặp token mới; refresh token cũ bị vô hiệu (rotation).
- AC2: Dùng lại refresh token đã bị thay → `401` và thu hồi toàn bộ phiên của người dùng đó (phát hiện token bị đánh cắp).

**AUTH-04 · Đăng xuất** · Must
Là người dùng, tôi muốn đăng xuất để thu hồi phiên trên thiết bị hiện tại.
- AC1: Refresh token hiện tại bị thu hồi; dùng lại → `401`.

**AUTH-05 · Phân quyền theo vai trò** · Must
Là hệ thống, tôi cần chặn người dùng truy cập chức năng không thuộc vai trò của họ.
- AC1: Thiếu hoặc sai token → `401`; đúng token nhưng sai vai trò → `403`.
- AC2: Recruiter chỉ sửa được tin của company mình; candidate chỉ xem được CV và đơn của mình. Truy cập tài nguyên của người khác → `404` (không tiết lộ tài nguyên tồn tại).

**AUTH-06 · Xem và sửa hồ sơ cá nhân** · Should
Là người dùng, tôi muốn xem và sửa họ tên, số điện thoại, đổi mật khẩu.
- AC1: Đổi mật khẩu phải nhập đúng mật khẩu cũ; sau khi đổi, các refresh token khác bị thu hồi.

### 3.2. Epic JOB: Công ty và tin tuyển dụng (Sprint 2, 4)

**JOB-01 · Tạo hồ sơ công ty** · Must
Là nhà tuyển dụng, tôi muốn tạo hồ sơ công ty (tên, mô tả, website, địa chỉ, quy mô) để gắn với các tin đăng.
- AC1: Mỗi recruiter thuộc đúng 1 company; phải có company mới đăng tin được.

**JOB-02 · Tạo tin tuyển dụng** · Must
Là nhà tuyển dụng, tôi muốn tạo tin gồm tiêu đề, mô tả, yêu cầu, kỹ năng bắt buộc, kỹ năng cộng điểm, địa điểm, hình thức làm việc (onsite/hybrid/remote), cấp bậc, mức lương (tuỳ chọn), hạn nộp.
- AC1: Tin mới ở trạng thái `DRAFT`; chỉ tin `OPEN` mới hiện với ứng viên.
- AC2: Lương tối thiểu ≤ lương tối đa; hạn nộp từ hôm nay trở đi (theo giờ Việt Nam), kiểm tra khi tạo, sửa, đăng và mở lại tin.
- AC3: Tiêu đề 5–150 ký tự; mô tả tối đa 10.000 ký tự.
- AC4: Kỹ năng chia hai danh sách: **bắt buộc** (ít nhất 1, tối đa 15) và **cộng điểm** (tối đa 15); một kỹ năng không nằm ở cả hai. Chuẩn hoá chữ thường khi lưu. *(CR-01)*

**JOB-03 · Sửa, đăng, đóng tin** · Must
Là nhà tuyển dụng, tôi muốn sửa tin và chuyển trạng thái `DRAFT` → `OPEN` → `CLOSED`, và mở lại tin đã đóng khi cần.
- AC1: Tin `CLOSED` không nhận đơn mới, vẫn xem được danh sách ứng viên cũ.
- AC2: Tin quá hạn nộp được coi như đã đóng: không hiện trong tìm kiếm (JOB-05) và không nhận đơn (APP-01), dù `status` vẫn là `OPEN`. Không có job tự đổi `status`.
- AC3: Xoá tin là xoá mềm; tin đã có đơn chỉ được đóng, không được xoá.
- AC4: "Còn hạn" nghĩa là `deadline` ≥ ngày hiện tại theo giờ Việt Nam (`Asia/Ho_Chi_Minh`); hạn nộp là hết ngày `deadline` theo giờ Việt Nam.
- AC5: Mở lại tin `CLOSED` → `OPEN` được, với điều kiện deadline còn hạn (gia hạn trước nếu cần). Đơn cũ giữ nguyên. *(Q4)*
- AC6: Sửa nội dung tin đã có đơn được chấm: hiện cảnh báo "Các đơn đã chấm theo nội dung cũ"; sau khi lưu đề nghị **chấm lại tất cả**. Chấm lại tất cả chỉ đẩy đơn chưa ở trạng thái cuối, mỗi tin tối đa 1 lần/ngày, và tính vào giới hạn LLM mỗi ngày. *(Q6)*

**JOB-04 · Danh sách tin của tôi** · Must
Là nhà tuyển dụng, tôi muốn xem các tin của company mình kèm số đơn ứng tuyển của mỗi tin.
- AC1: Mỗi tin hiển thị tổng số đơn và số đơn **mới** (`SUBMITTED`, recruiter chưa mở). *(Q9)*
- AC2: Tin `OPEN` đã quá hạn có nhãn "Hết hạn"; tin bị admin ẩn có nhãn kèm lý do.

**JOB-05 · Tìm và lọc việc làm** · Must
Là ứng viên, tôi muốn tìm việc theo từ khoá và lọc theo địa điểm, hình thức, cấp bậc, khoảng lương.
- AC1: Chỉ trả tin `OPEN` còn hạn.
- AC2: Phân trang (mặc định 20, tối đa 100 mỗi trang); sắp xếp theo mới nhất (`published_at`) hoặc lương (theo `salary_max`; tin không ghi lương xếp cuối).
- AC3: Từ khoá tìm trong tiêu đề, mô tả và kỹ năng, không phân biệt hoa thường.

**JOB-06 · Xem chi tiết tin** · Must
Là ứng viên hoặc khách, tôi muốn xem chi tiết tin và thông tin công ty.
- AC1: Khách chưa đăng nhập xem được; muốn nộp đơn thì phải đăng nhập.

### 3.3. Epic CV: Quản lý CV (Sprint 3, 5)

**CV-01 · Upload CV** · Must
Là ứng viên, tôi muốn upload CV dạng PDF để dùng khi nộp đơn.
- AC1: Chỉ nhận PDF (kiểm tra nội dung file, không chỉ đuôi), tối đa 5 MB; sai → `400` hoặc `413`.
- AC2: Mỗi ứng viên lưu tối đa 5 CV; chọn được 1 CV mặc định.
- AC3: File lưu ở object storage, không lưu trong DB; link tải là link có thời hạn.
- AC4: Upload xong trả về ngay với `ai_status = PENDING`; việc parse chạy nền (xem AI-01).

**CV-02 · Xem, tải và xoá CV** · Must
Là ứng viên, tôi muốn xem danh sách CV, tải lại file và xoá CV không dùng.
- AC1: CV đã dùng để nộp đơn thì không xoá file, chỉ ẩn khỏi danh sách của ứng viên (recruiter vẫn xem được trong đơn).

### 3.4. Epic APP: Ứng tuyển (Sprint 3, 5, 6, 8)

**APP-01 · Nộp đơn** · Must
Là ứng viên, tôi muốn chọn một CV và nộp vào một tin, kèm thư giới thiệu (tuỳ chọn, tối đa 2.000 ký tự).
- AC1: Mỗi ứng viên nộp tối đa 1 đơn cho 1 tin; nộp lại → `409`.
- AC2: Tin không `OPEN` hoặc quá hạn → `422`.
- AC3: Nộp thành công trả về ngay (< 500 ms); việc chấm điểm AI chạy nền (AI-02).
- AC4: Được nộp bằng CV chưa parse xong hoặc parse lỗi; đơn vẫn tạo bình thường (xem AI-02 AC2).
- AC5: Ứng viên chưa có CV (hoặc muốn dùng CV mới) upload được ngay trong form nộp đơn; CV mới được chọn sẵn, không cần chờ phân tích xong. Áp dụng mọi kiểm tra của CV-01. *(Q2)*

**APP-02 · Theo dõi đơn của tôi** · Must
Là ứng viên, tôi muốn xem các đơn đã nộp và trạng thái: `SUBMITTED`, `REVIEWING`, `SHORTLISTED`, `REJECTED`, `HIRED`, `WITHDRAWN`.
- AC1: Ứng viên **không** thấy điểm số, điểm thành phần và phần giải thích chi tiết của AI.
- AC2: Khi đơn `REJECTED` và đã có kết quả chấm, ứng viên thấy **mức phù hợp dạng nhãn** (Cao ≥ 75, Trung bình 50–74, Thấp < 50) và **danh sách kỹ năng còn thiếu** so với tin. Đơn ở các trạng thái khác không hiện. *(CR-04, CR-07)*
- AC3: Tên trạng thái hiển thị cho ứng viên: `SUBMITTED` "Đã nộp", `REVIEWING` "Đang xem xét", `SHORTLISTED` "Vào vòng tiếp theo", `HIRED` "Trúng tuyển", `REJECTED` "Không phù hợp", `WITHDRAWN` "Đã rút". Dùng chung cho giao diện và email. *(Q10)*

**APP-03 · Rút đơn** · Should
Là ứng viên, tôi muốn rút đơn khi đơn còn ở `SUBMITTED` hoặc `REVIEWING`.
- AC1: Hỏi xác nhận trước khi rút; đơn chuyển `WITHDRAWN` ("Đã rút") và ghi lịch sử trạng thái.
- AC2: Đơn ở trạng thái khác, hoặc vừa bị recruiter đổi trạng thái cùng lúc, trả `422` kèm trạng thái hiện tại (BR-05).
- AC3: Đã rút thì không nộp lại cùng tin (APP-01 AC1).

**APP-04 · Danh sách ứng viên của một tin** · Must
Là nhà tuyển dụng, tôi muốn xem các đơn của một tin, sắp xếp theo điểm AI giảm dần, lọc theo trạng thái và khoảng điểm.
- AC1: Mỗi đơn hiển thị tên ứng viên, điểm, tóm tắt lý do, trạng thái AI, ngày nộp.
- AC2: Đơn chưa có điểm (`PENDING`/`PROCESSING`) hiện ở cuối kèm nhãn "Đang chấm"; đơn `FAILED` hiện ở cuối kèm lý do và nút chấm lại.

**APP-05 · Xem chi tiết đơn và đổi trạng thái** · Must
Là nhà tuyển dụng, tôi muốn xem CV, dữ liệu đã parse, điểm và giải thích chi tiết, rồi chuyển trạng thái đơn.
- AC1: Mỗi lần đổi trạng thái được ghi lại (ai đổi, lúc nào, từ đâu sang đâu).
- AC2: Chuyển trạng thái theo BR-05; chuyển sai luồng → `422`.
- AC3: Lần đầu recruiter mở chi tiết một đơn `SUBMITTED`, đơn tự chuyển `REVIEWING` (ghi lịch sử với người đổi là recruiter đó).
- AC4: Chuyển sang `HIRED` phải xác nhận qua hộp thoại, vì là trạng thái cuối. Không tự đóng tin. *(Q3)*
- AC5: Trang chi tiết có nút **‹ Trước / Sau ›** chuyển sang đơn kế tiếp theo thứ tự và bộ lọc đang dùng ở APP-04. *(Q8)*

**APP-06 · Loại nhiều đơn cùng lúc** · Should · *(CR-03)*
Là nhà tuyển dụng, tôi muốn chọn nhiều đơn trong danh sách và chuyển chúng sang `REJECTED` cùng lúc, để không bỏ qua việc báo kết quả cho người không phù hợp.
- AC1: Chọn tối đa 100 đơn mỗi lần; chỉ đơn chưa ở trạng thái cuối được đổi, các đơn còn lại bị bỏ qua và được liệt kê trong kết quả.
- AC2: Mỗi đơn có dòng lịch sử riêng và email riêng (NOTI-03).
- AC3: Hỏi xác nhận kèm số đơn sẽ bị đổi.

**APP-07 · Xuất danh sách rút gọn** · Should · *(CR-05)*
Là nhà tuyển dụng, tôi muốn xuất danh sách ứng viên `SHORTLISTED` của một tin để gửi cho trưởng nhóm kỹ thuật, người không có tài khoản trên hệ thống.
- AC1: Xuất thành **link chỉ đọc** có hạn 7 ngày; recruiter thu hồi được link bất cứ lúc nào.
- AC2: Trang chỉ đọc hiển thị cho mỗi ứng viên: họ tên, điểm, điểm thành phần, tóm tắt, điểm mạnh, còn thiếu, link mở CV (link file có hạn 15 phút như NFR-11). Không hiện email, số điện thoại.
- AC3: Link là chuỗi ngẫu nhiên khó đoán; truy cập link đã hết hạn hoặc bị thu hồi → `404`.

### 3.5. Epic AI: Tính năng AI (Sprint 4–7)

Quy tắc chung cho mọi tính năng AI:
- Không gọi LLM sinh văn bản trong request HTTP. Request chỉ tạo bản ghi `PENDING` và đẩy job vào queue. Ngoại lệ duy nhất: tạo embedding cho câu truy vấn khi tìm theo ngữ nghĩa (AI-03), có timeout 3 giây và dự phòng tìm từ khoá.
- Kết quả LLM phải qua validate schema; sai schema tính là lỗi và được retry.
- Retry tối đa 3 lần với exponential backoff; hết lượt → `FAILED` kèm lý do ngắn, không lộ chi tiết nội bộ.
- Cùng nội dung đầu vào thì dùng lại kết quả trong cache, không gọi LLM lần nữa.
- Có giới hạn cứng số lần gọi LLM mỗi ngày cho toàn hệ thống (NFR-17). Vượt giới hạn: job AI giữ `PENDING` và được chạy lại vào ngày hôm sau; tìm theo ngữ nghĩa chuyển sang tìm từ khoá.

**AI-01 · Parse CV** · Must · Sprint 4
Là hệ thống, khi ứng viên upload CV, tôi cần trích xuất thông tin có cấu trúc để các tính năng khác dùng.
- AC1: Kết quả gồm: họ tên, email, số điện thoại, tóm tắt, kỹ năng (danh sách), kinh nghiệm (công ty, vị trí, thời gian, mô tả), học vấn, chứng chỉ, ngôn ngữ, tổng số năm kinh nghiệm. **Email và số điện thoại trích bằng regex trong worker**, sau đó được che (`[EMAIL]`, `[PHONE]`) trước khi gửi text cho LLM (NFR-11); LLM trích các trường còn lại.
- AC2: PDF không có lớp chữ (ảnh scan) → `FAILED` với lý do "Không đọc được nội dung CV". *OCR ngoài phạm vi MVP.*
- AC3: Ứng viên xem được dữ liệu đã parse và trạng thái xử lý (polling).
- AC4: CV `FAILED` vì lỗi khác ảnh scan (LLM lỗi, hết lượt retry) có nút "Phân tích lại" cho ứng viên, tối đa 3 lần mỗi CV mỗi ngày. Khi parse lại thành công, các đơn dùng CV đó đang `FAILED` do CV lỗi được tự đẩy chấm lại.

**AI-02 · Chấm điểm CV so với JD** · Must · Sprint 5
Là nhà tuyển dụng, tôi muốn mỗi đơn có điểm phù hợp 0–100 kèm giải thích để lọc ứng viên nhanh.
- AC1: Kết quả gồm: điểm tổng (số nguyên 0–100), **điểm thành phần** 0–100 cho kỹ năng, kinh nghiệm, học vấn, mức phù hợp cấp bậc *(CR-06)*, điểm mạnh, điểm thiếu so với yêu cầu, kỹ năng khớp, kỹ năng thiếu, tóm tắt 1–2 câu. Thiếu kỹ năng **bắt buộc** bị trừ điểm nặng hơn thiếu kỹ năng **cộng điểm** (JOB-02 AC4).
- AC2: Chấm sau khi CV đã parse xong; nếu CV parse lỗi thì đơn chuyển `FAILED` với lý do "CV chưa phân tích được" (recruiter vẫn đọc file PDF). Nếu CV chưa parse xong sau 15 phút thì đơn cũng chuyển `FAILED`.
- AC3: Recruiter bấm chấm lại được với đơn `FAILED`, hoặc khi đã sửa JD; tối đa 3 lần mỗi đơn mỗi ngày (đếm trong Redis), vượt → `429`. Chấm lại khi CV và JD không đổi sẽ trả lại kết quả trong cache.
- AC4: Giải thích chỉ dựa trên nội dung CV và JD; không dùng tuổi, giới tính, ảnh, quê quán (prompt cấm rõ và được kiểm tra trong test).

**AI-03 · Tìm việc theo ngữ nghĩa** · Must · Sprint 6
Là ứng viên hoặc khách, tôi muốn tìm việc bằng câu mô tả tự nhiên (ví dụ "backend NodeJS cho người mới, làm remote"); là ứng viên, tôi muốn tìm theo CV của mình.
- AC0: Khách chưa đăng nhập dùng được tìm theo mô tả, giới hạn 20 lần/giờ mỗi IP; vượt thì trả kết quả tìm từ khoá kèm `fallback: true` (không trả `429`). Người đã đăng nhập: 20 câu khác nhau/giờ mỗi người, vượt thì xử lý như khách. "Việc hợp với CV" chỉ dành cho ứng viên. *(Q1)*
- AC1: Embedding của tin được tạo nền khi tin chuyển `OPEN` hoặc khi sửa nội dung.
- AC2: Kết quả xếp theo độ tương đồng, kết hợp được với bộ lọc của JOB-05.
- AC3: "Việc hợp với CV của tôi": dùng embedding CV mặc định, trả 20 tin phù hợp nhất.
- AC4: Tin chưa có embedding vẫn tìm được bằng từ khoá (không mất kết quả). Tạo embedding câu truy vấn lỗi, quá 3 giây hoặc hết giới hạn LLM trong ngày → trả kết quả tìm từ khoá kèm cờ `fallback: true`.

**AI-04 · Gợi ý sửa CV theo một tin** · Should · Sprint 7
Là ứng viên, tôi muốn nhận gợi ý cụ thể để chỉnh CV cho phù hợp một tin trước khi nộp.
- AC1: Gợi ý gồm: kỹ năng nên làm nổi bật, câu mô tả kinh nghiệm nên viết lại (trước/sau), điểm còn thiếu, và nhắc rõ không bịa kinh nghiệm.
- AC2: Giới hạn 10 lần mỗi ứng viên mỗi ngày → vượt thì `429`.
- AC3: Gợi ý được lưu để xem lại.

### 3.6. Epic NOTI: Thông báo (Sprint 3, 5)

**NOTI-01 · Email khi có đơn mới** · Must
Là nhà tuyển dụng, tôi muốn nhận email khi có người nộp vào tin của tôi.
- AC1: Gửi qua queue; gửi lỗi thì retry, không làm hỏng việc nộp đơn.

**NOTI-02 · Email xác nhận nộp đơn** · Should
Là ứng viên, tôi muốn nhận email xác nhận đã nộp đơn.
- AC1: Gửi qua queue như NOTI-01; email có tên tin, tên công ty, thời điểm nộp và link tới "Đơn của tôi"; không kèm điểm AI.

**NOTI-03 · Email khi đổi trạng thái đơn** · Should *(CR-02, nâng từ Could)*
Là ứng viên, tôi muốn được báo khi đơn chuyển `SHORTLISTED`, `REJECTED` hoặc `HIRED`.
- AC1: Dùng tên trạng thái ở APP-02 AC3. Email báo `REJECTED` kèm link xem kỹ năng còn thiếu (APP-02 AC2).

**NOTI-04 · Tổng hợp điểm AI** · Could
Là nhà tuyển dụng, tôi muốn nhận email tổng hợp mỗi ngày các đơn mới đã có điểm, thay vì mỗi đơn một email.

### 3.7. Epic ADMIN: Quản trị (Sprint 8)

**ADMIN-01 · Quản lý người dùng** · Should
Là admin, tôi muốn tìm người dùng, khoá và mở khoá tài khoản.
- AC1: Khoá tài khoản thì thu hồi mọi phiên đang có.

**ADMIN-02 · Gỡ tin vi phạm** · Should
Là admin, tôi muốn ẩn tin tuyển dụng vi phạm kèm lý do, và bỏ ẩn khi gỡ nhầm.
- AC1: Ẩn và bỏ ẩn đều ghi `audit_logs` (người làm, lý do, thời điểm). *(Q5)*

**ADMIN-03 · Thống kê** · Could
Là admin, tôi muốn xem số người dùng, số tin, số đơn, số lượt gọi AI và tỉ lệ lỗi AI theo ngày.

## 4. Quy tắc nghiệp vụ

| Mã | Quy tắc |
|---|---|
| BR-01 | Một email chỉ gắn với một tài khoản, một vai trò. |
| BR-02 | Một recruiter thuộc đúng một company; MVP không hỗ trợ nhiều recruiter cùng company. |
| BR-03 | Một ứng viên nộp tối đa một đơn cho mỗi tin. |
| BR-04 | Vòng đời tin: `DRAFT` → `OPEN` → `CLOSED`; `CLOSED` → `OPEN` (mở lại) khi deadline còn hạn. Không quay lại `DRAFT` khi đã `OPEN`. "Hết hạn", "bị ẩn", "đã xoá" là điều kiện kiểm tra khi đọc, không phải trạng thái (business-analysis 5.1). |
| BR-05 | Vòng đời đơn: `SUBMITTED` → `REVIEWING` → `SHORTLISTED` → `HIRED`, không nhảy bước. `SUBMITTED` → `REVIEWING` tự động khi recruiter mở chi tiết đơn lần đầu (APP-05 AC3). Recruiter chuyển được sang `REJECTED` từ mọi trạng thái chưa kết thúc; ứng viên chuyển được sang `WITHDRAWN` khi đơn còn `SUBMITTED` hoặc `REVIEWING`. `HIRED`, `REJECTED`, `WITHDRAWN` là trạng thái cuối. |
| BR-06 | Điểm AI chỉ là gợi ý sàng lọc; quyết định cuối luôn do recruiter. |
| BR-07 | Đơn giữ nguyên bản CV tại thời điểm nộp, kể cả khi ứng viên upload CV mới sau đó. |
| BR-08 | Mọi mốc ngày nghiệp vụ (hạn nộp, "mỗi ngày" của các giới hạn) tính theo giờ Việt Nam (`Asia/Ho_Chi_Minh`); DB lưu thời điểm theo UTC. |

## 5. Yêu cầu phi chức năng

| Mã | Nhóm | Yêu cầu | Cách kiểm tra |
|---|---|---|---|
| NFR-01 | Hiệu năng | API đọc thông thường p95 < 300 ms; tìm kiếm (kể cả semantic) p95 < 800 ms với 10.000 tin | Đo bằng k6 hoặc autocannon trên dữ liệu seed |
| NFR-02 | Hiệu năng | Không request HTTP nào chờ LLM; nộp đơn và upload CV trả về < 500 ms (không tính thời gian truyền file) | E2E test với AI provider giả lập chạy chậm |
| NFR-03 | Xử lý AI | 95% CV có kết quả parse trong 60 giây; 95% đơn có điểm trong 2 phút | Log thời gian xử lý của worker |
| NFR-04 | Độ tin cậy | LLM lỗi, timeout hoặc trả sai schema không làm mất dữ liệu; job được retry, cuối cùng là `DONE` hoặc `FAILED`, không kẹt ở `PROCESSING` | Test với provider giả lập lỗi; job dọn dẹp các bản ghi kẹt quá 10 phút |
| NFR-05 | Độ tin cậy | Worker chết giữa chừng thì job được xử lý lại khi worker chạy lại | Test tắt worker giữa job |
| NFR-06 | Bảo mật | Mật khẩu hash bằng argon2id; JWT ký bằng secret ≥ 32 byte lấy từ biến môi trường | Review code, test |
| NFR-07 | Bảo mật | Validate mọi input ở API; chống SQL injection qua ORM/query có tham số | Test e2e với input xấu |
| NFR-08 | Bảo mật | Không commit secret; `.env` nằm trong `.gitignore`; CI có bước quét secret | CI |
| NFR-09 | Bảo mật | Rate limit: đăng nhập (AUTH-02 AC4), API chung 100 request/phút mỗi IP, tìm theo mô tả của khách 20 lần/giờ mỗi IP và của người đăng nhập 20 câu khác nhau/giờ mỗi người (AI-03 AC0), gợi ý sửa CV (AI-04 AC2), chấm lại (AI-02 AC3), chấm lại tất cả (JOB-03 AC6), parse lại CV (AI-01 AC4) | Test e2e |
| NFR-10 | Bảo mật | HTTPS cho web và API; CORS chỉ cho phép origin frontend (kèm `credentials` cho cookie); header bảo mật cơ bản (helmet); endpoint dùng cookie (refresh, đăng xuất) kiểm tra header `Origin` để chống CSRF | Kiểm tra response header; test e2e |
| NFR-11 | Riêng tư | CV chỉ ứng viên đó và recruiter của tin đã nhận đơn được xem; link tải file hết hạn sau 15 phút; mọi dữ liệu gửi cho LLM (kể cả text CV khi parse) đã che email và số điện thoại | Test phân quyền; unit test hàm che dữ liệu; review prompt |
| NFR-12 | Quan sát | Log JSON có cấu trúc (pino) kèm request id; `/health` (liveness, không kiểm tra phụ thuộc) và `/health/ready` kiểm tra DB, Redis, storage | Gọi hai endpoint; xem log |
| NFR-13 | Kiểm thử | Độ phủ test service ≥ 70%; mọi story Must có ít nhất 1 e2e test; test không gọi LLM thật | CI báo coverage |
| NFR-14 | Bảo trì | Đổi AI provider chỉ cần thêm một class cài `AiProvider` và đổi biến môi trường | Có ít nhất 2 cài đặt: Gemini và Fake |
| NFR-15 | Tài liệu | API có Swagger đầy đủ; README mỗi repo chạy theo được từ máy sạch | Người khác chạy thử theo README |
| NFR-16 | Triển khai | CI xanh mới merge; merge vào `main` thì tự deploy | GitHub Actions |
| NFR-17 | Chi phí | Chi phí AI và hosting cho demo thấp nhất có thể, mục tiêu ≤ 150.000 đ/tháng gồm VPS và tên miền chia theo tháng (ưu tiên free tier cho Vercel, Postgres, R2, Resend, Gemini; xem architecture.md mục 9); giới hạn cứng số lần gọi LLM mỗi ngày, cấu hình bằng `AI_DAILY_LIMIT` (mặc định 500, không tính cache hit) | Cấu hình, bảng `ai_calls` và dashboard provider |
| NFR-18 | Khả dụng | Giao diện dùng tốt trên màn hình ≥ 360 px; đạt các tiêu chí cơ bản về accessibility (label form, tương phản, điều hướng bằng bàn phím) | Lighthouse ≥ 90 mục Accessibility |

## 6. Ràng buộc và giả định

**Ràng buộc** (chi tiết ở design.md mục 3): NestJS, Next.js chỉ làm UI, PostgreSQL + pgvector, Redis + BullMQ, làm một mình, 11 tuần (1 tuần BA, Sprint 0, Sprint 1–9), chi phí thấp.

**Giả định**
- CV chủ yếu bằng tiếng Việt hoặc tiếng Anh, dạng PDF có lớp chữ.
- Lượng dữ liệu demo: ≤ 1.000 người dùng, ≤ 10.000 tin, ≤ 50.000 đơn.
- Free tier của Gemini đủ cho demo nếu có cache và rate limit.
- Email gửi qua Resend (free tier, xác thực tên miền riêng); local dùng Mailpit.
- Dự án có tên miền riêng; web và API là hai tên miền con cùng tên miền gốc.

## 7. Truy vết story theo sprint

Sprint tính theo phần backend; giao diện thường làm trễ một sprint (quy ước ở plan.md mục 1). Bảng này khớp với plan.md mục 3.

| Sprint | Story |
|---|---|
| S1 | AUTH-01 → AUTH-05 |
| S2 | JOB-01 → JOB-03, JOB-05, JOB-06 |
| S3 | CV-01, CV-02, APP-01, APP-02, APP-03, NOTI-01, NOTI-02 |
| S4 | AI-01, JOB-04 |
| S5 | AI-02, APP-04, APP-05, APP-06, NOTI-03 |
| S6 | Giao diện APP-01 → APP-06; AI-03 (embedding) |
| S7 | AI-03, AI-04 |
| S8 | ADMIN-01, ADMIN-02, ADMIN-03, AUTH-06, APP-07 |
| S9 | NOTI-04 (nếu còn thời gian), các NFR về test, tài liệu, hiệu năng |

## 8. Quyết định đã chốt (BA-07, 2026-12-07)

Các câu hỏi mở của bản 0.2 và các đề xuất phát sinh trong phân tích nghiệp vụ (business-analysis.md, wireframes/README.md) được chốt như sau.

| Mã | Nội dung | Quyết định | Ghi vào |
|---|---|---|---|
| — | Ứng viên có thấy điểm AI của mình? | Không thấy điểm số; khi bị từ chối thấy nhãn mức phù hợp và kỹ năng còn thiếu | APP-02 AC1, AC2 |
| — | Xác thực email khi đăng ký? | Không trong MVP (kéo theo không có quên mật khẩu qua email) | Mục 1.2 |
| — | Một company nhiều recruiter? | Để phiên bản sau | BR-02 |
| CR-01 | Tách kỹ năng bắt buộc / cộng điểm | **Duyệt** | JOB-02 AC4, AI-02 AC1 |
| CR-02 | NOTI-03 lên Should | **Duyệt** | NOTI-03 |
| CR-03 | Loại nhiều đơn cùng lúc | **Duyệt**, story mới | APP-06 |
| CR-04 | Ứng viên bị từ chối thấy kỹ năng còn thiếu | **Duyệt** | APP-02 AC2 |
| CR-05 | Xuất danh sách rút gọn cho trưởng nhóm | **Duyệt** dạng link chỉ đọc có hạn, story mới | APP-07 |
| CR-06 | Điểm thành phần | **Duyệt** | AI-02 AC1 |
| CR-07 | Mức phù hợp dạng nhãn cho ứng viên | **Duyệt** | APP-02 AC2 |
| CR-08 | AI gợi ý tách kỹ năng khi tạo tin | **Không** trong MVP | — |
| Q1 | Khách tìm theo mô tả | **Có**, 20 lần/giờ mỗi IP, vượt thì về từ khoá | AI-03 AC0, NFR-09 |
| Q2 | Upload CV ngay trong form nộp đơn | **Có** | APP-01 AC5 |
| Q3 | Xác nhận trước khi `HIRED` | **Có**, không tự đóng tin | APP-05 AC4 |
| Q4 | Mở lại tin đã đóng | **Có**, khi deadline còn hạn | JOB-03 AC5, BR-04 |
| Q5 | Admin bỏ ẩn tin | **Có**, ghi audit log | ADMIN-02 AC1 |
| Q6 | Sửa tin đã có đơn | Cho sửa, cảnh báo, đề nghị chấm lại tất cả (1 lần/tin/ngày) | JOB-03 AC6 |
| Q7 | Hiện các lần AI thử lại? | **Không**, vẫn hiện "Đang phân tích" | business-analysis 5.3 |
| Q8 | Nút Trước / Sau ở chi tiết đơn | **Có** | APP-05 AC5 |
| Q9 | Số đơn mới ở "Tin của tôi" | **Có** | JOB-04 AC1 |
| Q10 | Tên trạng thái cho ứng viên | **Có**, theo danh sách thống nhất | APP-02 AC3 |

Ảnh hưởng tới tài liệu khác và kế hoạch được ghi trong business-analysis.md mục 6.

## 9. Duyệt yêu cầu (BA-08, 2026-12-07)

Bản 1.0 được rà theo checklist sau:

| Tiêu chí | Kết quả |
|---|---|
| Mỗi story có vai trò, mục tiêu và mức ưu tiên | Đạt: 32 story (21 Must, 9 Should, 2 Could) |
| Mỗi story Must và Should có tiêu chí chấp nhận kiểm tra được | Đạt sau khi thêm AC cho APP-03 và NOTI-02. Hai story Could (NOTI-04, ADMIN-03) chưa có AC, viết khi đưa vào sprint |
| Không mâu thuẫn giữa story, quy tắc nghiệp vụ và sơ đồ trạng thái | Đạt: trạng thái tin và đơn khớp BR-04, BR-05 và business-analysis.md mục 5 |
| Truy vết được tới sprint và task | Đạt: mọi story có trong mục 7 và trong plan.md (bản 0.4) |
| Mọi story có màn hình | Đạt: wireframes/README.md mục 4 (W01 → W17) |
| Mô hình dữ liệu và kiến trúc phản ánh quyết định BA-07 | Đạt: erd.md, architecture.md bản 0.3 |

**Quản lý thay đổi sau 1.0:** thêm hoặc sửa story, AC phải ghi vào bảng dưới, kèm số giờ ảnh hưởng và việc bị cắt bớt tương ứng (plan.md mục 4, 5); tăng phiên bản 1.x.

| Ngày | Phiên bản | Thay đổi | Ảnh hưởng giờ | Cắt bớt |
|---|---|---|---|---|
| 2026-12-07 | 1.0 | Bản đầu tiên được duyệt | — | — |
| 2026-12-07 | 1.1 | Làm rõ, không đổi phạm vi: hash mật khẩu thống nhất argon2id (AUTH-01 AC4, NFR-06); ghi rõ ngoại lệ embedding câu truy vấn ở quy tắc chung AI; NFR-10 thêm HTTPS và CORS `credentials`; NFR-17 tính cả VPS và tên miền; giả định email qua Resend và có tên miền riêng | 0 | — |
| 2026-12-07 | 1.2 | Làm rõ, không đổi phạm vi (api-spec.md mục 5.0, OQ-10): JOB-02 AC2 ghi rõ hạn nộp ≥ hôm nay theo giờ Việt Nam thay cho "ở tương lai", vì tin nhận đơn tới hết ngày hạn nộp (BR-08) | 0 | — |
