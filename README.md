# TDTU ĐRL ver2

Ứng dụng quản lý điểm rèn luyện theo học kỳ cho Sinh viên và Điều phối viên. Để trình diễn đầy đủ hai dịch vụ nghiệp vụ, giám sát và truy cập Internet, dùng **Docker Desktop trên Windows và CHAY_APP.bat**.

## 1. Hướng dẫn cài đặt và khởi chạy Docker Desktop

1. Trên Windows, mở [trang tải Docker Desktop chính thức](https://docs.docker.com/desktop/setup/install/windows-install/). Kiểm tra **System requirements** và chọn bộ cài Windows đúng với bộ xử lý của máy. Có thể xem loại bộ xử lý ở **Settings → System → About → System type**.
2. Với máy dùng WSL 2, mở PowerShell và chạy `wsl --version`. Nếu chưa cài WSL, mở PowerShell bằng **Run as administrator**, chạy `wsl --install` rồi khởi động lại nếu Windows yêu cầu. Nếu đã có WSL nhưng phiên bản cũ, chạy `wsl --update`. Máy cần bật ảo hóa phần cứng.
3. Mở **Docker Desktop Installer.exe**, chọn WSL 2 nếu bộ cài hỏi và hoàn tất cài đặt. Sau đó mở **Start → Docker Desktop**, đọc và chấp nhận điều khoản nếu đồng ý. Chờ Docker báo **Engine running**. Dự án dùng Linux containers.
4. Mở một cửa sổ PowerShell mới và chạy:

   ```powershell
   docker version
   docker compose version
   ```

   Lệnh đầu phải hiện cả **Client** và **Server**; lệnh sau phải hiện phiên bản Compose. Nếu chỉ thấy Client hoặc lỗi kết nối engine, mở lại Docker Desktop và chờ trước khi sang mục 2. Nếu máy đã cài Docker Desktop, chỉ cần mở ứng dụng và làm bước kiểm tra này.

## 2. Lấy mã nguồn

Mở PowerShell ở nơi bạn muốn lưu dự án. Nếu dùng Git, chạy:

```powershell
git clone --branch main https://github.com/nguyenttphuc2222-byte/SOA_CK.git TDTU-DRL-ver2
cd TDTU-DRL-ver2
```

Nếu nhận bài dưới dạng ZIP, giải nén toàn bộ và mở thư mục chứa CHAY_APP.bat. Gói nộp chứa các cập nhật cục bộ chưa push lên GitHub. Khi dùng Git, kiểm tra có Dockerfile.report, compose.ngrok.yaml và monitoring trước khi làm tiếp. Chỉ chạy từ một bản sao của dự án.

### Chạy từ gói ZIP có cơ sở dữ liệu

Giải nén toàn bộ gói và giữ hai thư mục ngang cấp như sau.

```text
BaiNop/
├── database/tdtu-drl-ver2.sqlite
└── source-code/
    ├── CHAY_APP.bat
    ├── compose.yaml
    └── scripts/
```

Thiết lập Google Cloud theo mục 3, mở CHAY_APP.bat và chọn Local hoặc ngrok. Với DEMO_ENABLED=false, launcher tìm tệp SQLite trong thư mục database bên cạnh thư mục mã nguồn. Nếu volume tdtu-drl-ver2_ver2-data chưa có CSDL, launcher kiểm tra bản sao rồi nạp vào /app/data-ver2/tdtu-drl-ver2.sqlite trước khi app chạy. Nếu tệp bị hỏng hoặc thuộc chế độ demo, hãy kiểm tra lại bản xuất. Khi thiếu tệp nguồn, ứng dụng khởi tạo theo quy trình thông thường. Chế độ demo dùng volume riêng.

Máy đã có CSDL sẽ tiếp tục dùng dữ liệu trong volume, kể cả sau khi giải nén sang thư mục khác. Muốn xem lại dữ liệu ban đầu, mở bản trong database bằng DB Browser for SQLite ở chế độ chỉ đọc hoặc chạy gói trên Docker Desktop có volume mới. Không xóa volume thật để thử lại.

## 3. Thiết lập Google Cloud

### 3.1. Cấu hình đăng nhập Google

1. Mở [Google Cloud Console](https://console.cloud.google.com/) rồi tạo hoặc chọn dự án.
2. Trong **Google Auth Platform → Branding**, điền tên ứng dụng và email hỗ trợ. Trong **Audience**, chọn **External** nếu dùng Gmail cá nhân cho Điều phối viên, hoặc **Internal** nếu ứng dụng thuộc tổ chức Google Workspace TDTU và toàn bộ tài khoản thuộc tổ chức đó. Với **External / Testing**, thêm các tài khoản dùng thử trong **Test users**. [Hướng dẫn cấu hình màn hình đồng ý của Google](https://developers.google.com/workspace/guides/configure-oauth-consent)
3. Trong **Clients → Create client**, chọn **Web application**. Thêm chính xác `http://localhost:3020/auth/google/callback` vào **Authorized redirect URIs**. Sau khi tạo, lưu **Client ID** và **Client Secret** để điền ở mục 5. [Hướng dẫn tạo thông tin xác thực OAuth](https://developers.google.com/workspace/guides/create-credentials)

Nếu chỉ muốn xem nhanh bằng dữ liệu mẫu, bỏ qua Google Cloud, tạo .env từ .env.example và đặt DEMO_ENABLED=true. Tài khoản demo chỉ dùng cục bộ.

### 3.2. Cấu hình nhắc qua Gmail thật (tùy chọn)

Nếu chỉ dùng đăng nhập Google, giữ `REMINDER_MODE=off` và để trống `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` và `REMINDER_TOKEN_KEY`.

1. Trong dự án Google Cloud của OAuth client dùng để gửi thư, bật **Gmail API** và thêm phạm vi `https://www.googleapis.com/auth/gmail.send` trong **Google Auth Platform → Data Access**. Nếu dùng **External / Testing**, thêm tài khoản Gmail được phép thử vào **Test users**.
2. Chọn cách cấu hình OAuth cho Gmail. Với `BASE_URL=http://localhost:3020`, dùng một trong hai cách sau.
   - **Dùng chung client đăng nhập.** Để trống cả `GMAIL_CLIENT_ID` và `GMAIL_CLIENT_SECRET`. Luồng cấp quyền Gmail dùng URI chuyển hướng `http://localhost:3020/auth/google/callback` của client đăng nhập.
   - **Dùng client Gmail riêng.** Tạo OAuth client loại **Web application**. Thêm `http://localhost:3020/auth/gmail/callback` vào **Authorized redirect URIs** của client riêng. Điền **Client ID** vào `GMAIL_CLIENT_ID` và **Client Secret** của cùng client vào `GMAIL_CLIENT_SECRET`. Điền đủ hai biến. Nếu đổi `BASE_URL`, dùng địa chỉ tương ứng trong URI chuyển hướng đã đăng ký. [Tài liệu OAuth của Google](https://developers.google.com/identity/protocols/oauth2/web-server)
3. Tùy chọn đặt `REMINDER_TOKEN_KEY` để dùng khóa riêng mã hóa thông tin ủy quyền Gmail trong SQLite. Giá trị là khóa ngẫu nhiên **32 byte**, mã hóa **base64url** thành **43 ký tự**. Chạy lệnh dưới đây trong PowerShell rồi dán kết quả vào `.env`. Nếu bỏ trống, ứng dụng dẫn xuất khóa từ Client Secret của OAuth client Gmail đang dùng.

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

4. Đặt `DEMO_ENABLED=false` và `REMINDER_MODE=gmail` trong `.env`, rồi khởi động lại. Sinh viên mở **Thông báo**, chọn **Cấp quyền Gmail** bằng chính tài khoản Google đã đăng nhập, lưu ngày và giờ rồi bật nhắc. Giờ được tính theo Việt Nam, mặc định Chủ nhật 20:00. App gửi từ giờ đã chọn đến hết ngày đó khi máy chủ đang chạy và sinh viên có nội dung cần hỗ trợ. Mỗi mốc thứ và giờ được xử lý một lần trong tuần.

Giữ khóa và Client Secret trong `.env` ngoài Git. Nếu đổi khóa riêng hoặc đổi Client Secret trong khi đang dùng khóa dẫn xuất, sinh viên có thể phải cấp quyền Gmail lại. Khi quyền gửi mất hiệu lực, app hiển thị **Cần kết nối lại**. Với OAuth **External / Testing**, quyền Gmail có thể hết hạn sau bảy ngày. [Thời hạn refresh token](https://developers.google.com/identity/protocols/oauth2#expiration)

## 4. Điều kiện đăng nhập bằng email sinh viên

**Sinh viên chỉ đăng nhập được bằng tài khoản Google của trường khi MSSV đã có trong danh sách sinh viên của học kỳ hiện tại.** MSSV phải khớp với phần đứng trước dấu `@` trong email sinh viên.

Ví dụ, với email **523h0080@student.tdtu.edu.vn**, Điều phối viên cần nhập **`523h0080`** vào cột **MSSV** trong tệp Excel danh sách sinh viên.

Nếu danh sách chưa có MSSV này, sau khi mở ứng dụng theo mục 5, Điều phối viên đăng nhập trước, vào **Nhập dữ liệu → Danh sách sinh viên** và tải lên tệp Excel đã bổ sung MSSV. Sau khi nhập thành công, sinh viên đăng nhập bằng chính email trên.

## 5. Mở ứng dụng trên localhost

1. Cài và mở Docker Desktop ở chế độ Linux containers. Đợi Engine sẵn sàng. Cần mạng để tải các image ở lần chạy đầu.
2. Nhấp đúp CHAY_APP.bat. Tệp .env được tạo từ mẫu nếu chưa tồn tại. Chọn **Local**, nhập ba giá trị Google, bấm **Lưu và chạy**. Nếu thích nhập thủ công, sao chép .env.example thành .env trước rồi điền các khóa bên dưới. Giữ cấu hình BASE_URL mặc định.
3. Mở [ứng dụng](http://localhost:3020), chọn **Tiếp tục với Google**. Đăng nhập bằng email Điều phối viên để nhập danh sách hoặc dùng tài khoản demo khi đã bật demo. Sinh viên dùng tài khoản TDTU đã xác minh và có MSSV trong danh sách.
4. Giữ cửa sổ khởi động mở. Khi cần đổi chế độ, nhấn Enter ở dòng nhắc dừng rồi chạy lại. Không dùng docker compose down -v với dữ liệu thật.

| Khóa trong .env | Điền gì |
|---|---|
| GOOGLE_CLIENT_ID | ID của Web client |
| GOOGLE_CLIENT_SECRET | Secret của Web client |
| COORDINATOR_EMAILS | Các email điều phối, cách nhau bằng dấu phẩy |
| NGROK_DOMAIN | Domain HTTPS do ngrok cấp cho tài khoản, tùy chọn khi chạy Local |
| NGROK_AUTHTOKEN | Token gốc từ tài khoản ngrok, tùy chọn khi chạy Local |

Giữ DEMO_ENABLED=false khi dùng tài khoản thật. GOOGLE_AUTH_AUDIENCE phải khớp cấu hình External/Internal. Không đưa .env vào Git, ZIP hoặc ảnh minh chứng.

## 6. Thiết lập ngrok và kiểm tra bằng điện thoại

1. Đăng nhập [ngrok Dashboard](https://dashboard.ngrok.com/), mở **Domains** để lấy domain được cấp. Mở [Your Authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) để sao chép riêng token. Dùng domain và token của cùng tài khoản. Nếu một phiên cũ đang dùng domain, dừng phiên đó trước.
2. Trong Google Cloud, mở Web client tại mục 3. Giữ callback localhost và thêm `https://TEN-MIEN-CUA-BAN/auth/google/callback` vào **Authorized redirect URIs**, rồi lưu. Thay TEN-MIEN-CUA-BAN bằng domain thật. Nếu có OAuth client riêng cho Gmail, thêm đường dẫn /auth/gmail/callback vào client Gmail đó.
3. Dừng phiên Local. Mở CHAY_APP.bat, chọn **ngrok**, điền domain HTTPS và token rồi bấm **Lưu và chạy**. Có thể điền trước hai khóa trong .env. Nếu dùng chế độ này, phải đặt DEMO_ENABLED=false. Không cần cài ngrok.exe hoặc mở thêm tunnel bằng tay.
4. Khi thấy **Public health verified from this PC**, dùng điện thoại tắt Wi-Fi, bật 4G/5G và mở URL được in kèm đường dẫn /api/health. Nếu có trang trung gian, bấm Visit Site. Kiểm tra phản hồi có ok bằng true, sau đó mở trang chủ và đăng nhập Google.
5. Chụp màn hình có biểu tượng di động và tên miền, che thông tin sinh viên. Nhấn Enter trong cửa sổ khởi động để đóng phiên. Prometheus và Grafana chỉ mở trên máy chủ.

Nếu thấy redirect_uri_mismatch, đối chiếu chính xác URL callback của phiên chạy với Google Cloud. Nếu thấy ERR_NGROK_334, kiểm tra phiên ngrok khác đang giữ domain. Xem mục 2 nếu cần chuyển giữa các bản sao.

## 7. Kiểm thử tự động

Từ thư mục gốc, với Node.js 24 trở lên:

```powershell
npm.cmd ci
npm.cmd test
```

Các fixture dùng SQLite bộ nhớ hoặc kho tạm. Trên Windows nếu môi trường chặn TCP localhost, chạy `$env:REPORT_TEST_IPC='1'` trước npm test để bộ kiểm thử HTTP dùng named pipe. Kiểm thử trình duyệt riêng dùng `npm.cmd run test:browser` và cần trình duyệt phù hợp. Không dùng volume thật làm dữ liệu thử.

## Thử các chức năng demo

- Chọn **Điều phối viên** trong phần **Tài khoản dùng thử** để thử tổng quan có hai trang, xuất báo cáo, nhập Excel và công bố hoạt động. Danh sách mẫu có 25 Sinh viên.
- Chọn **Sinh viên 3456h003** để xem điểm, đánh dấu dự kiến khi hoạt động mở đăng ký và thử lịch bận. Dữ liệu ban đầu có 15 điểm học thuật, 7 điểm tình nguyện và 0 điểm phong trào. Chọn **Sinh viên 523h0082** để kiểm tra danh sách dành cho Khoa Luật.
- Xem [Cấu hình nhắc qua Gmail giả lập cho demo](#cấu-hình-nhắc-qua-gmail-giả-lập-cho-demo). Các liên kết Facebook trong dữ liệu mẫu chỉ dùng để minh họa.

Hai biến `ACTIVE_SEMESTER_ID` và `ACTIVE_SEMESTER_NAME` chỉ đặt kỳ khi tạo cơ sở dữ liệu.

## Thử nghiệp vụ điều phối

1. Vào **Năm học và học kỳ**, tạo kỳ thứ hai. Chuyển kỳ đang sinh hoạt sang **Tổng hợp**, rồi bấm **Chọn xử lý** ở kỳ mới. Có thể chốt kỳ cũ trong khi sinh viên đang sinh hoạt ở kỳ mới. Để sửa kỳ đã chốt, điền lý do và mở lại để tổng hợp.
2. Vào **Đánh giá**, chọn học kỳ đã từng xử lý, nhập MSSV và mở hồ sơ. Việc chọn kỳ tại đây chỉ thay đổi hồ sơ đang xem. Nhập GPA hoặc thông tin chế độ đặc biệt. Số lượt hoạt động trực tiếp được tính tự động. Tích xác nhận Chấp hành, lưu và xem điểm nền 20. Thử chọn Đình chỉ học tập để xem trạng thái Không đánh giá.
3. Vào **Nhập dữ liệu**, tải mẫu **Khoản điểm ngoài hoạt động** hoặc **Khoản điểm theo Điều 12.11**. Tra mã trong sheet **Quy tắc điểm**. Mẫu thường dùng tiêu chí, chẳng hạn `compliance_reminder`, cùng số lượng lũy kế. Mẫu Điều 12.11 dùng mục điểm và mức điểm lũy kế được duyệt. Căn cứ có thể để trống. Nhập lại cùng khóa cập nhật giá trị, không cộng thêm một khoản.
4. Vào **Tổng quan** để lọc nhóm xếp loại và xuất Excel tổng sáu sheet. Trong gợi ý theo nhóm, xem số người đúng Khoa và số người có khả năng lên mức kế tiếp.
5. Đăng nhập Sinh viên, chọn kỳ hiện tại hoặc kỳ đã chốt ở **Tổng quan**. Kỳ đã chốt hiển thị kết quả đã lưu và việc xem lại không đổi kỳ Điều phối viên đang xử lý.

Sau khi ghi nhận danh sách tham gia, mục **Đánh giá** tự cập nhật số lượt trực tiếp của kỳ. Hai tiêu chí trực tuyến vẫn tính điểm nội dung nhưng đóng góp 0 lượt. Điểm Tiên phong từ lượt đạt 8, 10 và 12 tại các mốc 7, 11 và 15 lượt. Sinh viên xem lại dấu đã lưu trong **Lịch sử** và có thể bỏ dấu ở kỳ đang mở, kể cả sau khi hoạt động đã đóng đăng ký.

## Nhập dữ liệu và ghi điểm

### Nhập danh sách sinh viên mẫu

1. Mở [mau-students.xlsx](docs/mau-students.xlsx) trong thư mục `docs` của mã nguồn. Trong gói nộp, tệp là mẫu trống có danh mục Khoa để tự tạo dữ liệu thử. Để thêm sinh viên, điền một dòng cho mỗi người trong sheet **Danh sách sinh viên** với ba cột **MSSV**, **Họ và Tên**, **Khoa**. Chọn Khoa từ danh sách thả xuống.
2. Mở [TDTU ĐRL](http://localhost:3020), đăng nhập bằng vai trò **Điều phối viên** và kiểm tra học kỳ đang xử lý. Nếu chạy demo, chọn tài khoản Điều phối viên trong mục **Tài khoản dùng thử**.
3. Vào **Nhập dữ liệu → Danh sách sinh viên**, chọn tệp `mau-students.xlsx` rồi bấm **Nhập danh sách**.
4. Xem số hồ sơ được thêm, cập nhật hoặc bỏ qua. Mở **Tổng quan → Danh sách sinh viên** và tìm theo MSSV để kiểm tra. Nhập lại MSSV đã có sẽ cập nhật họ tên hoặc Khoa khi dữ liệu thay đổi.

Tải mẫu trực tiếp từ **Nhập dữ liệu** hoặc từ hoạt động đã kết thúc trong **Hoạt động**. Điền dữ liệu vào một trang tính hiển thị, với tên cột đúng như mẫu.

| Dữ liệu                          | Cột Excel               |
| -------------------------------- | ----------------------- |
| Danh sách Sinh viên              | `MSSV __ Họ và Tên __ Khoa` |
| Kết quả nhiều hoạt động          | `MSSV __ activityID`       |
| Danh sách tham gia một hoạt động | MSSV                    |

Mẫu Sinh viên có danh sách chọn 16 Khoa, hiển thị tên rút gọn như **Công nghệ thông tin**. Giữ ô mã ở định dạng văn bản để bảo toàn số 0 đầu. Mỗi tệp `.xlsx` hỗ trợ tối đa 5.000 dòng dữ liệu và 8 MB. Với tệp lỗi, app hiển thị số dòng và lý do để sửa trước khi tải lại. Một lượt tham gia đã ghi điểm được bỏ qua khi nhập lại bằng một trong hai màn hình.

Khi tạo hoạt động, Điều phối viên nhập giờ mở, giờ đóng đăng ký và giờ bắt đầu, giờ kết thúc hoạt động theo giờ Việt Nam. Hoạt động rời danh sách Sinh viên khi đóng đăng ký. Điều phối viên có thể bổ sung giờ trên thẻ hoạt động cũ. Từ giờ kết thúc, hoạt động chuyển vào **Chờ nhập dữ liệu** và có nút **Nhập dữ liệu**. Cả hai mẫu Excel chấm điểm đều kiểm tra mốc kết thúc và báo các dòng nhập sớm.

Sinh viên dùng **Lịch bận theo tuần** ở đầu trang Hoạt động. Gợi ý xét các hoạt động đang mở đăng ký, đúng Khoa, có thể bổ sung cho nội dung dưới 20 điểm chính thức và không trùng lịch bận. Hoạt động tính lượt trực tiếp có thể được gợi ý ở nhóm Tiên phong khi sinh viên còn đủ điều kiện. Các cơ hội còn lại hiển thị ngày và tiết trùng khi có, hoặc **Chưa có giờ tổ chức để đối chiếu** nếu hoạt động cũ thiếu giờ.

Điều phối viên thiết lập ngày bắt đầu và ngày kết thúc thực tế của kỳ trong **Năm học và học kỳ → Lưu phạm vi lịch bận**. Khi đã có phạm vi, ứng dụng chuyển các dấu lịch cũ của kỳ đang xử lý thành các ô theo tuần. Trước khi có ngày, Sinh viên vẫn có thể xem lịch cũ.

Trong **Hoạt động → Lịch bận theo tuần**, Sinh viên bấm một ô hoặc kéo một vùng để đổi trạng thái Bận/Trống. **Đồng bộ** mặc định tắt. Khi bật, thao tác áp dụng từ tuần hiện tại theo giờ Việt Nam đến hết kỳ. Ở tuần đã qua, chỉnh sửa chỉ ảnh hưởng đến tuần đang xem.

Để nhập từ ảnh, chọn tuần, mở **Nhập thời khóa biểu từ ảnh** và tải PNG hoặc JPEG tối đa 8 MB. Ảnh cần đủ hàng tiêu đề ngày và cột tiết 1–15. Sửa các ô được tô sáng rồi bấm **Áp dụng N ô bận**. Phạm vi hiện cạnh nút xác nhận. Khi hủy hoặc không chọn ô nào, lịch giữ nguyên. Hai nút **Bỏ đánh dấu tuần này** và **Bỏ đánh dấu toàn bộ** dùng phạm vi ghi trong hộp xác nhận.

Sinh viên đánh dấu dự kiến trực tiếp trên thẻ hoạt động đang mở đăng ký. Tổng quan hiển thị điểm dự kiến cho từng nội dung trên thang 20. Dấu đã lưu tiếp tục được tính sau khi đóng đăng ký, đến khi hoạt động đó đã được ghi điểm chính thức cho Sinh viên.

## Cấu hình nhắc qua Gmail giả lập cho demo

1. Trong thư mục chứa CHAY_APP.bat, mở tệp .env. Nếu chưa có, sao chép .env.example thành .env.
2. Đặt hai biến sau rồi lưu tệp.

   ```dotenv
   DEMO_ENABLED=true
   REMINDER_MODE=mock
   ```

3. Chạy lại CHAY_APP.bat, chọn **Local** và đăng nhập bằng tài khoản Sinh viên dùng thử.
4. Vào **Thông báo → Cấp quyền Gmail giả lập**, chọn ngày và giờ Việt Nam, bấm **Lưu lịch gửi** rồi bật nhắc. Tải lại trang để kiểm tra lịch và trạng thái kết nối.
5. Chế độ này mô phỏng việc gửi thư trong ứng dụng. Hộp thư Gmail thật sẽ không nhận email. Dữ liệu demo nằm trong volume riêng. Để dùng CSDL kèm ZIP, chuyển về DEMO_ENABLED=false và làm theo mục 3.

## Dữ liệu SQLite trong Docker

CHAY_APP.bat dùng volume Docker riêng cho demo và tài khoản thật. Bản thật lưu trong `tdtu-drl-ver2_ver2-data`. Dừng hoặc khởi động lại bằng trình khởi chạy sẽ giữ volume. Không dùng `docker compose down -v` với dữ liệu cần giữ.
