# Nhận diện sinh viên theo ca thi (firmware v5)

> **Từ 21/11/2026 không còn mở cổng chỉ bằng khuôn mặt.** Cổng chỉ mở khi sinh viên **quẹt thẻ hợp lệ và khuôn mặt khớp chủ thẻ** (firmware v6). Trang Giám sát cổng giờ chỉ để chọn ca, xem ai đã vào hoặc chưa vào và mở cổng từ xa. Các bước 2, 5, 6, 7 bên dưới mô tả chế độ nhận diện 1:N cũ, nay đã tắt (`moCongBangMat:false` trong `nodes/n21-face-service.js`). Cách chạy hiện tại xem `Nop_cuoi_N21/Kich_ban_demo_N21.md`. Phần đăng ký khuôn mặt và hồ sơ sinh viên vẫn đúng.

## Sử dụng

1. Chạy Node-RED trong `NodeRED_N21` bằng `npm start`. Chạy `CameraAI_N21\.venv\Scripts\python.exe camera_ao.py --khong-cua-so` từ thư mục CameraAI_N21. Camera chạy nền; hình trực tiếp xuất hiện trong Dashboard khi bắt đầu nhận diện.
2. Build `Wokwi_N21_VSCode` và chạy Wokwi. Firmware phải là **v5**, hỗ trợ xác nhận lệnh mở cổng. Dashboard kiểm tra phản hồi mới từ cả camera và ESP32, không chỉ dựa vào trạng thái MQTT retained.
3. Mở **Quản lý thi**: http://127.0.0.1:1880/dashboard/quan-ly . Tạo sinh viên, đăng ký khuôn mặt, tạo ca thi. Giờ kết thúc phải lớn hơn giờ bắt đầu trong cùng ngày; nhập sai sẽ báo lỗi và không lưu, giữ ô nhập để sửa. Phần **Đăng ký dự thi** dùng danh sách chọn ca và sinh viên: hiện mọi ca **chưa đến giờ bắt đầu**, kể cả ngày khác. Có bộ lọc **Từ ngày / Đến ngày**, mặc định để trống; **Bỏ lọc ngày** hiển thị tất cả ca còn được đăng ký. Ca đã bắt đầu không thể đăng ký, kể cả gửi trực tiếp API. Ca cũ có giờ không hợp lệ được đánh dấu và không cho chọn; cần tạo lại với giờ đúng.
4. Mở **Giám sát cổng**: http://127.0.0.1:1880/dashboard/giam-sat . Chọn ca trong danh sách bên trái. Mặc định lọc hôm nay, có ô **Từ ngày / Đến ngày**, nút **Hôm nay / Bỏ lọc ngày**. Ca đã đóng vẫn xem được nhưng không thể nhận thêm sinh viên. Danh sách sinh viên đăng ký xuất hiện bên dưới.
5. Bấm **Mở camera · bắt đầu nhận diện**. Người đã đăng ký nhìn thẳng camera; không cần quẹt thẻ. Cổng phản hồi mở thành công thì ghi giờ vào và đổi trạng thái **Đã vào**.
6. Mỗi lượt chỉ một người trong khung hình. Muốn quét lại cùng người, rời khung hình khoảng 2 giây rồi quay lại. Người đã vào ca này sẽ bị báo **Đã điểm danh**, không mở cổng lần nữa. Giữ mặt trước camera không làm phát sinh liên tục các lần điểm danh.
7. Bấm **Dừng camera** trước khi đổi ca. Rời trang giám sát sẽ dừng chế độ nhận diện; khi đóng trình duyệt/mất kết nối, phiên tự hết hạn trong tối đa khoảng 25 giây.
8. Mở **Điểm danh theo ca**: http://127.0.0.1:1880/dashboard/diem-danh . Lọc khoảng ngày, tìm/chọn ca (kể cả ca cũ), tìm sinh viên, lọc Đã vào / Chưa vào và xem giờ vào. Bảng **Danh sách ca thi** trong Quản lý thi cũng có lọc khoảng ngày và trạng thái ca.

Trang **Thiết bị & RFID** tại `/dashboard/thiet-bi` giữ các điều khiển RFID, trạng thái và lịch sử cũ. Khi nhận diện trực tiếp đang bật, không dùng RFID đồng thời. Giờ vào là thời điểm server nhận xác nhận ESP32 đã thực thi mở servo, không phải bằng chứng cảm biến xác nhận người đã thực sự bước qua.

## Đăng ký khuôn mặt và xem hồ sơ sinh viên

1. Trong **Quản lý thi**, lưu sinh viên bằng biểu mẫu **Thêm / sửa sinh viên** nếu chưa có.
2. Tại **Đăng ký khuôn mặt**, tìm và chọn đúng MSSV, bấm **Bật camera đăng ký**. Hình webcam trực tiếp xuất hiện ngay trên trang; không cần chạy Wokwi cho bước đăng ký.
3. Bấm **Chụp 20 ảnh khuôn mặt**, nhìn thẳng rồi xoay nhẹ đầu. Thanh tiến độ báo số ảnh đã chụp. Chỉ một người đứng trong khung hình. Phải thu đủ 20 ảnh trong 25 giây mới lưu mẫu mới.
4. **Tắt camera** dừng phiên xem trước và hủy lượt chụp chưa hoàn tất; thiếu ảnh/hủy chụp giữ mẫu cũ. Rời trang cũng đóng phiên, mất kết nối tự hết hạn. Camera AI vẫn là dịch vụ nền dùng chung như ở trang vào thi.
5. Menu **Thông tin sinh viên** tại `/dashboard/sinh-vien` hiển thị họ tên, MSSV, mã thẻ RFID, trạng thái khuôn mặt và ảnh mẫu đã lưu. Có tìm kiếm theo tên/MSSV/thẻ và lọc đã/chưa đăng ký mặt. Liên kết đăng ký trong mỗi hồ sơ chọn sẵn sinh viên đó.

Đăng ký mặt và nhận diện vào thi không chạy cùng lúc. Ảnh hồ sơ lấy từ `CameraAI_N21/dataset/<mssv>/01.jpg` qua API cần đăng nhập; ảnh trực tiếp và ảnh mẫu không gửi qua MQTT. Camera cần bản mới báo `auto_status.version = 3`. Các lệnh `enroll_preview_start`, `enroll_preview_stop`, `enroll_capture` dùng topic `n21/cam01/auto`; tiến độ/kết quả dùng `n21/cam01/enroll_status`, gắn mã phiên và mã yêu cầu để bỏ bản tin lặp/cũ.

Kiểm thử bổ sung: `node --test kiem_thu/camera_theo_ca.test.js kiem_thu/lich_thi.test.js` (14 test), Python `-m unittest test_nhan_dien_tu_dong test_dang_ky_khuon_mat` (8 test), `node kiem_thu/dang_ky_mat_ui.cjs` bật/tắt preview thật, xem ảnh đã lưu và thử bộ lọc trên máy tính/điện thoại. Không chụp đè mẫu sinh viên thật khi kiểm thử tự động.

## Thời gian và trường hợp lỗi

- Nhãn ca: **Chuẩn bị mở** khi chưa tới giờ bắt đầu; **Đang mở** từ giờ bắt đầu đến đúng mốc +15 phút; **Đã đóng** ngay khi thời gian hiện tại lớn hơn mốc +15 phút (hoặc ca kết thúc sớm hơn). Ca sai lịch có nhãn **Lịch không hợp lệ**. Trạng thái tự cập nhật.
- Nhận sinh viên sớm vẫn được phép từ **30 phút trước giờ bắt đầu**, dù nhãn ca là Chuẩn bị mở. Sau giờ bắt đầu **15 phút chính xác**, cả RFID và camera từ chối lượt mới. Ví dụ ca 12:00: 12:15:00 còn trong hạn, 12:15:01 đã đóng. Bảng ca vẫn cho xem ca đóng theo bộ lọc ngày.
- Tạo ca mới gần giờ hiện tại để thử. **Đặt lại ca demo** sẽ xóa điểm danh và đăng ký của ca 1, 2; không dùng nếu muốn giữ kết quả của hai ca này. Không đặt lại khi camera đang nhận diện.
- Chưa có mặt của sinh viên trong ca, camera không hoạt động, ESP32 chưa nạp v5, ca sai cổng, mặt không rõ/nhiều người hoặc sinh viên không đăng ký ca: không mở cổng.
- Chỉ hỗ trợ cổng `gate01` (phòng A104) và camera `cam01` cho chế độ nhận diện trực tiếp hiện tại.
- Nếu cổng bận: chờ đóng, rời khung hình rồi thử lại. Nếu không nhận được ACK sau các lần thử lại cùng mã lệnh: hiển thị **Cần kiểm tra cổng**, không tự ghi thành công. Giám thị kiểm tra thực tế rồi dùng nút đối soát ở trang Điểm danh theo ca. Xác nhận đã vào ở bước đối soát dùng giờ đối soát và ghi rõ nguồn xác nhận trong lịch sử.
- Chống trùng áp dụng theo **sinh viên + ca** và xét cả lịch sử RFID cũ. Một sinh viên có thể vào một ca khác đã đăng ký.
- Phần nhận diện dùng YuNet + SFace, ba khung hình liên tiếp, ngưỡng cosine tối thiểu 0,363 và khoảng cách giữa hai ứng viên tối thiểu 0,05. Chưa có kiểm tra chống dùng ảnh/video giả mạo.

## Các phần đã cập nhật

- `NodeRED_N21/flows.json`: giữ các flow hiện có; thêm API và UI của W7.
- `NodeRED_N21/nodes/n21-face-service.*`: node tùy chỉnh điều phối API.
- `NodeRED_N21/lib/diem_danh_camera.js`: đọc ca, đăng ký dự thi, kiểm tra luật, chờ ACK, ghi log.
- `NodeRED_N21/cong_cu/{giam_sat_camera,dang_ky_ca,diem_danh_ca}.vue`, `camera.css`: giao diện.
- `NodeRED_N21/cong_cu/cap_nhat_camera.js`: cập nhật UI từ các file trên vào **flows.json hiện có**. Không chạy trình sinh `build_flows.js` cũ để đè lên flow hiện tại. Nếu sửa flow trong editor, export bản mới trước khi chạy script cập nhật.
- `CameraAI_N21/nhan_dien_tu_dong.py`, `camera_ao.py`: nhận diện tự động và ảnh xem trước cục bộ. Ảnh không truyền qua MQTT.
- `Wokwi_N21_VSCode/src/main.cpp`: v5; `phien_ban/v5_camera_theo_ca.ino` là bản lưu.
- SQLite thêm bảng `camera_vao` để giữ lượt đang mở/đã vào/cần đối soát; không xóa dữ liệu cũ khi nâng cấp.

MQTT mới: `n21/cam01/auto` (bật/dừng/kiểm tra camera), `n21/cam01/auto_status` (sẵn sàng), `n21/cam01/recognized` (ứng viên nhận diện), `n21/gate01/ack` (xác nhận mở). Lệnh camera gửi vào `n21/gate01/cmd` gồm `face_ping`, `face_session`, `face_stop`, `face_open`, `face_deny`. Lệnh mở có mã duy nhất; firmware nhớ các mã gần nhất để lần gửi lại không mở cổng lần nữa.

## Kiểm thử đã thực hiện khi nâng cấp

- `node --test kiem_thu/camera_theo_ca.test.js`: các luật, lọc ca, đăng ký, chống trùng, ACK, timeout, lịch sử RFID, ranh giới thời gian; database và MQTT giả lập riêng.
- `.venv\Scripts\python -m unittest test_nhan_dien_tu_dong -v`: mặt ổn định, quét lại, mặt không rõ/nhiều mặt, hết phiên, không điểm danh trong lúc đăng ký mặt.
- Kiểm tra biên dịch Vue, 3 trang thật bằng trình duyệt, đăng nhập API và giao diện màn hình nhỏ.
- PlatformIO build firmware v5 thành công.
- Camera thật nạp được mẫu đã đăng ký; ESP32 đang chạy phản hồi kiểm tra v5. **Chưa dùng khuôn mặt thật để thực hiện một lượt mở cổng tự động trong lần nâng cấp này.** Cần nhóm thử và chụp minh chứng theo bước 4–8.

Bản sao trước nâng cấp: `sao_luu/truoc_nhan_dien_theo_ca_20261023/` (flow đang chạy, database, firmware, camera).
