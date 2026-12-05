# Kịch bản demo và bảng kiểm thử – Nhóm N21

Từ 21/11/2026, cổng **chỉ mở khi thẻ RFID hợp lệ VÀ khuôn mặt khớp chủ thẻ**. Thiếu một trong hai thì không mở:

- Sinh viên chưa đăng ký khuôn mặt bị từ chối.
- Trang Giám sát cổng không còn tự mở cổng bằng khuôn mặt.
- Mất Node-RED thì ESP32 cũng không mở (từ firmware v6; bản hiện tại là v7).

Riêng nút **Mở cổng từ xa** là giám thị mở tay, không tính là điểm danh.

Từ 04/12/2026 (firmware v7), cổng có thêm IC **74HC595** điều khiển 7 đèn báo trạng thái và một **module relay** đóng, nhả khoá từ (trên Wokwi là LED tím "KHOA TU"). Xem mục 2b và 6b.

Tài liệu này dùng để chạy hệ thống, thêm sinh viên mới, quay video demo và điền **kết quả thật** vào bảng kiểm thử. Chưa chạy thì để trống, không ghi trước.

## 1. Chạy hệ thống (mỗi lần demo)

**Cách nhanh (từ 04/12/2026):** bấm đúp `chay_he_thong.bat` ở thư mục chứa `NodeRED_N21`, `CameraAI_N21`. Script này:

- Lần đầu tự cài thư viện Node-RED (`npm install`) và môi trường Python của camera.
- Mở Node-RED và Camera AI trong hai cửa sổ. Bị tắt hay lỗi thì tự chạy lại sau 3 giây, có ghi vào `nhat_ky_chay/giu_chay.log`.
- Chờ Node-RED sẵn sàng rồi mở Dashboard và mở VS Code ở thư mục Wokwi. Chỉ còn bấm `F1` → **Wokwi: Start Simulator**.

Các tham số thêm:

- `.\chay_he_thong.ps1 -Camera 1`: dùng webcam khác.
- `-KhongCamera`: không chạy camera AI.
- `-CuaSoCamera`: hiện khung xem trước của camera.

Tắt hết: bấm đúp `tat_he_thong.bat`.

Camera AI tự mở lại webcam nếu mất hình quá 3 giây (rút cáp, ứng dụng khác chiếm webcam).

**Cách chạy tay từng phần** (khi cần xem log riêng hoặc gỡ lỗi):

1. **Node-RED** (Terminal 1):
   - Chạy `cd C:\IOT\Project\NodeRED_N21`, rồi `npm start`.
   - Chờ hai dòng `Server now running at http://127.0.0.1:1880/` và `Connected to broker`.
   - Không đóng cửa sổ này.
2. **Camera AI** (Terminal 2):
   - Chạy `cd C:\IOT\Project\CameraAI_N21`, rồi `.venv\Scripts\python.exe camera_ao.py --khong-cua-so`.
   - Chờ dòng `Da mo webcam 0` và dòng `MQTT ket noi ... Success`.
3. **ESP32 trên Wokwi** (VS Code):
   - Mở thư mục `Wokwi_N21_VSCode`, bấm **Build** của PlatformIO, rồi `F1` → **Wokwi: Start Simulator**.
   - Hoặc dùng Wokwi web: dán `phien_ban/v7_74hc595_relay.ino` vào `sketch.ino`, dán `diagram.json`, thêm 5 thư viện MFRC522, LiquidCrystal I2C, ESP32Servo, PubSubClient, ArduinoJson.
   - Serial phải hiện `He thong san sang (firmware v7 - the + khuon mat, 74HC595 + relay)`, rồi `Wi-Fi OK`, `MQTT OK`. Ba đèn WIFI, MQTT, CHO sáng.
4. **Dashboard**:
   - Mở http://127.0.0.1:1880/dashboard và đăng nhập. Tài khoản và mật khẩu nằm ở mục `dashboard` trong `NodeRED_N21/bi_mat.json`.
   - Trang **Thiết bị & RFID** phải báo gate01 và cam01 đều online.
   - Trình soạn flow (để xem hoặc chụp flow) ở http://127.0.0.1:1880.
5. **Đo thời gian** (tuỳ chọn, Terminal 3): chạy `cd C:\IOT\Project\NodeRED_N21`, rồi `..\CameraAI_N21\.venv\Scripts\python.exe kiem_thu\do_thoi_gian.py` (xem mục 7).

Tắt hệ thống: `Ctrl + C` ở từng Terminal, rồi `F1` → **Wokwi: Stop Simulator**.

## 2. Thẻ ảo trên Wokwi

Quẹt thẻ: bấm vào RC522, chọn thẻ (hoặc gõ phím tắt), rồi bấm **Tap** (phím `t`).

| Thẻ (phím) | UID | Sinh viên hiện tại |
|---|---|---|
| Blue (`b`) | `01:02:03:04` | N21_01 – Đặng Hoài Nam |
| Green (`g`) | `11:22:33:44` | N21_02 – Bùi Phụ Nhiên |
| Yellow (`y`) | `55:66:77:88` | N21_03 – Nguyễn Nhật Trường |
| Red (`r`) | `AA:BB:CC:DD` | Không có trong CSDL, dùng để demo thẻ lạ |
| NFC Tag (`n`) | `04:11:22:33:44:55:66` (Wokwi chỉ đọc được `04:11:22:33`) | **Còn trống**, dùng cho sinh viên mới |
| Key Fob (`k`) | `C0:FF:EE:99` | **Còn trống**, dùng cho sinh viên mới |

## 2b. Đèn 74HC595 và relay (firmware v7)

7 đèn ở góc trên bên phải mạch nối Q0–Q6 của 74HC595, mỗi đèn qua điện trở 220 Ω. Q7 nối chân IN của module relay.

| Đèn | Sáng khi |
|---|---|
| WIFI (Q0, xanh dương) | Đã kết nối Wi-Fi |
| MQTT (Q1, xanh dương) | Đã kết nối broker MQTT |
| CHO (Q2, xanh lá) | Cổng đang chờ quẹt thẻ |
| DUYET (Q3, vàng) | Đã gửi mã thẻ, đang chờ Node-RED (và camera) |
| MO (Q4, xanh lá) | Cổng đang mở |
| LOI (Q5, đỏ) | Cổng đang báo lỗi |
| DU PHONG (Q6, cam) | Lần quẹt gần nhất không có Node-RED trả lời |
| KHOA TU (LED tím qua relay) | Cổng mở: relay đóng, khoá từ nhả |

Trạng thái và mặt nạ đèn cũng được gửi lên topic `n21/gate01/state` (giữ lại). Ví dụ `{"trang_thai":"CHO","cong_mo":false,"den":7}`; `den` = 7 là WIFI + MQTT + CHO, `den` = 147 là WIFI + MQTT + MO + relay. Trang **Giám sát cổng** hiện dòng "Cổng đang chờ quẹt thẻ / Đang kiểm tra thẻ + khuôn mặt / Cổng đang mở / Cổng đang báo lỗi".

Lệnh thử bằng HiveMQ Web Client (`broker.hivemq.com`, cổng 8884, bật SSL), publish lên `n21/gate01/cmd`:

- `{"act":"open"}`: mở từ xa (chỉ khi cổng đang chờ). Đèn MO và LED khoá từ sáng 10 giây.
- `{"act":"den","mask":85}`: thử đèn. Q0, Q2, Q4, Q6 sáng trong 5 giây rồi trả về đèn trạng thái.
- `{"act":"den","mask":300}` hoặc chuỗi không phải JSON: bị bỏ qua, Serial in lý do.

## 3. Thêm sinh viên mới vào thẻ RFID

1. Chọn một thẻ còn trống, ví dụ Key Fob `C0:FF:EE:99`.
2. Vào **Quản lý thi** → **Thêm / sửa sinh viên**. Nhập MSSV, họ tên, và điền `C0:FF:EE:99` vào ô **Mã thẻ RFID** (giữ dấu `:`). Bấm lưu.
3. Vào **Quản lý thi** → **Đăng ký khuôn mặt**:
   - Tìm và chọn đúng sinh viên đó, bấm **Bật camera đăng ký**.
   - Chính người đó đứng trước webcam (chỉ một người trong khung), bấm **Chụp 20 ảnh khuôn mặt**, nhìn thẳng rồi xoay nhẹ đầu.
   - Chờ báo đã lưu, rồi bấm **Tắt camera**.
4. Vào **Quản lý thi** → **Đăng ký dự thi**: chọn một ca chưa bắt đầu và chọn sinh viên.
5. Kiểm tra ở trang **Thông tin sinh viên**: có mã thẻ, khuôn mặt "Đã đăng ký" và có ảnh.
6. Thử: người đó nhìn vào webcam, quẹt Key Fob (`k` rồi `t`) → LCD `NHIN VAO CAMERA` → khớp thì cổng mở.

Lưu ý:
- Mỗi thẻ chỉ gán cho một sinh viên.
- Mỗi người chỉ đăng ký một MSSV. Một khuôn mặt nằm dưới nhiều MSSV sẽ làm dữ liệu rối.
- Muốn đổi thẻ cho một sinh viên: lưu lại cùng MSSV với mã thẻ mới. Xoá sinh viên ở form **Xóa sinh viên**.

## 4. Chuẩn bị ca demo

- **Tạo ca thi** (trang Quản lý thi): môn "Demo IoT N21", ngày hôm nay, bắt đầu sau 5–10 phút, kết thúc sau giờ bắt đầu 60 phút, phòng `A104`.
- **Đăng ký dự thi**: đăng ký N21_01 (Blue), N21_02 (Green), và sinh viên mới nếu có. **Không** đăng ký N21_03 (Yellow).
- **Không bấm "Đặt lại ca demo"**: nút này xoá điểm danh và đăng ký của ca 1, 2.
- **Luật giờ ca**:
  - Được vào từ 30 phút trước giờ bắt đầu.
  - Vào trước giờ bắt đầu ghi `HOP_LE`; trễ tối đa 15 phút ghi `MUON`; trễ hơn thì bị từ chối.
  - Đăng ký dự thi chỉ làm được trước giờ bắt đầu.

## 5. Trình tự demo (video 6–8 phút)

Kịch bản viết cho trường hợp chỉ có Nam đứng trước webcam. Nên chia màn hình: bên trái VS Code (mạch Wokwi và Serial), bên phải Dashboard.

| Bước | Mã | Thao tác | Kết quả mong đợi |
|---|---|---|---|
| Mở đầu | – | Giới thiệu kiến trúc 4 tầng, mạch Wokwi, các trang Dashboard | – |
| 1 | T01 | Wokwi đang chạy, mở trang **Thiết bị & RFID** | gate01 và cam01 đều online |
| 2 | T02 | Quẹt thẻ **Red** | `THE_LA`: LCD `THE KHONG HOP LE`, đèn đỏ, bíp 3 lần; đèn DUYET rồi LOI; có cảnh báo |
| 3 | T03 | Quẹt thẻ **Yellow** | `SAI_CA`: LCD `SAI CA THI! / Hom nay ko co ca`; có cảnh báo |
| 4 | T04 | Nam nhìn camera, quẹt thẻ **Green** (thẻ của Nhiên) | LCD `NHIN VAO CAMERA`, rồi `SAI_NGUOI` (LCD `SAI NGUOI!`); cảnh báo nghi thi hộ kèm ảnh |
| 5 | T05 | Nam nhìn camera, quẹt thẻ **Blue**; khi cổng mở, bấm **Simulate motion** ở PIR | Mặt khớp → LCD `MOI VAO / DANG HOAI NAM`, servo mở, đèn MO và LED khoá từ sáng; PIR thấy người → cổng đóng sau khoảng 1 giây |
| 6 | T06 | Quẹt thẻ **Blue** lần nữa | `DA_DIEM_DANH`, bíp 1 lần, cổng không mở |
| 7 | T07 | Quẹt thẻ của sinh viên chưa đăng ký khuôn mặt (ví dụ Key Fob đã gán thẻ nhưng chưa chụp mặt) | `CHUA_DANG_KY_MAT`: LCD `CHUA CO MAU MAT`, không mở |
| 8 | T08 | Tắt camera (`Ctrl + C` ở Terminal 2), quẹt thẻ **Green** | cam01 offline kèm cảnh báo; sau 10 giây `CAMERA_LOI`, không mở. Sau bước này bật lại camera |
| 9 | T09 | Nếu có người thứ hai: đăng ký khuôn mặt cho sinh viên mới (mục 3), người đó quẹt Key Fob | Mặt khớp → cổng mở |
| 10 | T10 | Bấm **Mở cổng từ xa** | LCD `MOI VAO / MO TU XA`, cổng tự đóng sau 10 giây (giám thị mở tay, không tính điểm danh) |
| 11 | T11 | **Pause Simulation** khoảng 30 giây rồi **Resume** | gate01 offline kèm cảnh báo, rồi online lại |
| 12 | T12 | Mở **Điểm danh theo ca**, chọn ca Demo | N21_01 "Đã vào" kèm giờ vào; N21_02 "Chưa vào" |
| 13 | T14 | Tắt Node-RED (`Ctrl + C` ở Terminal 1), quẹt thẻ **Blue** | Sau 5 giây LCD `MAT KET NOI / Goi giam thi`, không mở, đèn DU PHONG sáng. Bật lại Node-RED |
| Kết | – | Tóm tắt: cổng chỉ mở khi đủ thẻ + khuôn mặt; luồng lên (thiết bị → Dashboard) và luồng xuống (Dashboard → servo) | – |

Nếu đã bật Telegram, quay thêm màn hình điện thoại lúc nhận cảnh báo. Lúc ca bắt đầu và sau khi ca kết thúc, Telegram cũng gửi tin báo sĩ số.

## 6. Bảng kiểm thử (đã điền)

Minh chứng: lưu ảnh vào `Nop_cuoi_N21/minh_chung/`, đặt tên theo mã (ví dụ `T05_the_va_mat.png`), hoặc ghi mốc giây trong video.

Đã chạy ngày 27–28/11/2026 với firmware v6 trên Wokwi web, Node-RED, SQLite và webcam (khuôn mặt thật của Nam). Ảnh ở `minh_chung/28-11_Kiem_thu_toan_trinh/`, video `N21_Demo_CongThi_RFID_CameraAI.mp4`. Riêng T15 chạy ngày 04/12/2026 sau khi tạo bot Telegram; phản hồi của Telegram ở `minh_chung/04-12_T15_Telegram/`.

| Mã | Nội dung | Luật / tầng | Kết quả mong đợi | Kết quả thực tế | Đạt? | Minh chứng |
|---|---|---|---|---|---|---|
| T01 | Kết nối thiết bị | Tầng 1–2 | gate01, cam01 online | gate01 online 23:55, cam01 online 00:09 | Đạt | `T01_ket_noi_Dashboard.png` |
| T02 | Thẻ lạ | R1 | `THE_LA`, cảnh báo | LCD `THE KHONG HOP LE`, bíp 3 lần, ghi `THE_LA` | Đạt | `T02_the_la_Wokwi.png` |
| T03 | Thẻ không có ca | R1, R4 | `SAI_CA`, cảnh báo | LCD `SAI CA THI! / Hom nay ko co ca` | Đạt | `T03_sai_ca_Wokwi.png` |
| T04 | Cầm thẻ người khác | Thẻ + mặt | `SAI_NGUOI`, cảnh báo kèm ảnh | LCD `SAI NGUOI!`, điểm 0,334 (giống N21_01) | Đạt | `T04_sai_nguoi_Wokwi.png` |
| T05 | Thẻ hợp lệ, mặt khớp, rồi PIR | R1, R3, thẻ + mặt | Mở; đóng khoảng 1 s sau PIR; ghi giờ vào | Mặt khớp 0,719, mở; PIR → đóng; giờ vào 00:10:34 | Đạt | `T05_the_va_mat_mo_cong_Wokwi.png` |
| T06 | Quẹt lại khi đã vào | Chống trùng | `DA_DIEM_DANH`, không mở | LCD `DA DIEM DANH`, bíp 1 lần | Đạt | `T06_da_diem_danh_Wokwi.png` |
| T07 | Sinh viên chưa đăng ký mặt | Thẻ + mặt | `CHUA_DANG_KY_MAT`, không mở | LCD `CHUA CO MAU MAT`, không mở | Đạt | `T07_chua_dang_ky_mat_Wokwi.png` |
| T08 | Camera ngừng phản hồi | Bất thường, R5 | cam01 offline; `CAMERA_LOI` sau 10 s | cam01 offline; sau 11,2 s `LOI CAMERA` | Đạt | `T08_camera_loi_Wokwi.png` |
| T09 | Sinh viên mới (thẻ mới + đăng ký mặt) | Tầng 4 | Quẹt thẻ mới, mặt khớp → mở | Thêm SV + chụp 20 ảnh trên Dashboard; Key Fob → mặt khớp 0,704, mở | Đạt | `T09_T13_sv_moi_muon_Wokwi.png` |
| T10 | Mở cổng từ xa | Downlink, R3 | Mở; tự đóng sau 10 s | LCD `MOI VAO / MO TU XA`, tự đóng sau 10 s | Đạt | `T10_mo_cong_tu_xa_Wokwi.png` |
| T11 | Mất kết nối cổng | R5 (LWT) | offline → online | offline sau 21 s, online lại 14 s sau khi chạy tiếp | Đạt | `T11_mat_ket_noi_Dashboard.png` |
| T12 | Tra cứu điểm danh | Tầng 4 | Đúng danh sách và giờ vào | N21_01 Đã vào 00:10:34; 2 SV Chưa vào | Đạt | `T12_diem_danh_theo_ca_Dashboard.png` |
| T13 | Đến muộn (tuỳ chọn) | R2 | Trễ ≤ 15 phút: `MUON` (vẫn phải khớp mặt); trễ hơn: từ chối | Trễ 14 phút: `MUON 14 PHUT`, mở; trễ 17 phút: `QUA GIO VAO THI` | Đạt | `T09_T13_*.png`, `T13_qua_muon_Wokwi.png` |
| T14 | Node-RED tắt | Dự phòng | Sau 5 s LCD `MAT KET NOI`, không mở | Sau 5 s `MAT KET NOI`, không mở | Đạt | `T14_mat_Node-RED_Wokwi.png` |
| T15 | Báo cáo ca qua Telegram (tuỳ chọn) | Tầng 4 | Tin báo sĩ số lúc bắt đầu và kết thúc ca | 04/12, ca thử 12:18–12:19 (2 SV đăng ký, không ai vào): tin `BAT DAU` (đã vào 0/2), tin đã xuất báo cáo CSV, tin `KET THUC` (có mặt 0/2, vắng 2); Telegram trả `ok` cả 3 tin | Đạt | `04-12_T15_Telegram/phan_hoi_telegram.txt` |

Lưu ý: trên Wokwi, thẻ ảo **NFC Tag** chỉ đọc được 4 byte đầu (`04:11:22:33`). Muốn dùng thẻ này cho sinh viên mới thì điền mã `04:11:22:33`; Key Fob `C0:FF:EE:99` dùng bình thường.

## 6b. Kiểm tra firmware v7 (đã điền)

Firmware v7 không đổi luồng thẻ + khuôn mặt, nên T01–T14 ở trên (chạy trên v6) vẫn đúng. Ngày 04/12/2026 nhóm chạy riêng phần mới trên Wokwi web, hai lượt:

- Lượt 1 (00:22–00:36): có Node-RED thật, camera không chạy, 7 đèn chưa có điện trở.
- Lượt 2 (00:57–01:02): mạch đã thêm điện trở. Node-RED tắt; công cụ thử `cong_cu_thu/may_thu.py tra_loi` đóng vai Node-RED.

Minh chứng ở `minh_chung/04-12_Firmware_v7_74HC595_relay/` (10 ảnh, log Serial và MQTT), video `N21_Demo_v7_74HC595_relay.mp4`.

| Mã | Nội dung | Kết quả mong đợi | Kết quả thực tế | Đạt? | Minh chứng |
|---|---|---|---|---|---|
| V1 | Khởi động | Wi-Fi, MQTT OK; đèn WIFI, MQTT, CHO | `den` = 7; `status` online | Đạt | ảnh 1, 8 |
| V2 | Mở từ xa `{"act":"open"}` | Mở 10 s; đèn MO và relay bật | `den` = 147, LED khoá từ sáng; 10 s sau về `den` = 7 | Đạt | ảnh 2 |
| V3 | Thử đèn `{"act":"den","mask":85}` | Q0, Q2, Q4, Q6 sáng 5 s | Đúng, rồi về `den` = 7 | Đạt | ảnh 3 |
| V4 | Lệnh sai: mask 300, chuỗi không phải JSON, `{"act":"abc"}` | Bỏ qua, in lý do | Cả ba bị bỏ qua, cổng không đổi | Đạt | `serial_log_v7.txt` |
| V5 | Thẻ Red, thẻ Yellow (Node-RED thật) | `THE_LA`, `SAI_CA`; đèn DUYET rồi LOI | Đúng; CSDL ghi `THE_LA`, `SAI_CA` | Đạt | ảnh 6 |
| V6 | Tắt Node-RED, quẹt Blue | Dự phòng, không mở, đèn DU PHONG | Gửi `CHUA_XAC_MINH_MAT`; `den` 99 → 71 | Đạt | ảnh 7 |
| V7 | Quẹt Blue, công cụ thử trả `wait` rồi `open` có `ma_yc` | Mở, relay bật; PIR đóng sau 1 s | Đúng; `den` = 147 | Đạt | ảnh 9 |
| V8 | Quẹt Green, công cụ thử trả `deny` với `bip` = 99 | Chặn còn 10 tiếng | `BAO_LOI` kéo dài 6,7 s (≈ 10 tiếng + 1,5 s) | Đạt | ảnh 10 |
| V9 | Dashboard Giám sát cổng | Hiện trạng thái cổng | "Cổng sẵn sàng · Cổng đang chờ quẹt thẻ"; dừng mô phỏng → "Cổng chưa kết nối" | Đạt | ảnh 5 |

## 7. Đo số liệu cho báo cáo

**A. Thời gian phản hồi.** Để `do_thoi_gian.py` chạy suốt buổi demo. Khi dừng (`Ctrl + C`), công cụ in bảng thống kê và lưu CSV vào `NodeRED_N21/kiem_thu/ket_qua_do/`. Có hai chỉ số:
- Quẹt thẻ → lệnh mở/từ chối (đã gồm thời gian camera xác minh mặt).
- Yêu cầu chụp → kết quả xác minh 1:1.

Các mốc thời gian lấy tại laptop khi bản tin đi qua broker HiveMQ, nên số đo đã gồm thời gian truyền mạng.

**B. Tỷ lệ xác minh đúng.** Phần này không cần quẹt thẻ: công cụ tự gửi yêu cầu chụp cho camera. Chỉ cần camera đang chạy, Node-RED có thể tắt.
1. Nam đứng trước webcam, chạy `..\CameraAI_N21\.venv\Scripts\python.exe kiem_thu\do_thoi_gian.py --nguoi N21_01 --chup N21_01 --so-lan 10`. Giữa các lần, đổi góc mặt hoặc ánh sáng. Kết quả đúng là "khớp".
2. Vẫn Nam đứng đó, chạy `... --nguoi N21_01 --chup N21_02 --so-lan 5` (so với mẫu của người khác). Kết quả đúng là "không khớp".
3. Ghi lại số lần đúng, sai, không thấy mặt và điểm trung bình từ bảng công cụ in ra.

Kết quả đo ngày 28/11/2026 (CSV `kiem_thu/ket_qua_do/do_20261128_*.csv`):

| Người thật | So với mẫu | Điều kiện | Số lần | Đúng | Sai | Không thấy mặt | Điểm TB khi khớp |
|---|---|---|---|---|---|---|---|
| N21_01 | N21_01 | Đủ sáng, nhìn thẳng, xoay nhẹ | 10 | 10 | 0 | 0 | 0,714 |
| N21_01 | N21_01 | Thiếu sáng / nghiêng | 5 | 5 | 0 | 0 | 0,675 |
| N21_01 | N21_02 | Đủ sáng | 5 | 5 | 0 | 0 | – |

Thời gian: quẹt thẻ → lệnh có so mặt trung bình 934 ms (3 lần, 917–959); không qua camera 168 ms (6 lần); chụp → kết quả xác minh 1:1 trung bình 385 ms (20 lần, 236–619).

## 7b. Báo cáo cuối ca, sao lưu và kiểm thử (tự động)

**Báo cáo cuối ca.** Mỗi 60 giây, Node-RED kiểm tra ca nào đã qua giờ kết thúc mà chưa có báo cáo, rồi tự tạo tệp `NodeRED_N21/bao_cao_ca/ca<mã ca>_<ngày>.csv`.

- Các cột: STT, MSSV, họ tên, mã thẻ, có mặt/vắng, giờ vào, kết quả, số lượt bị từ chối, lần từ chối gần nhất.
- Mở bằng Excel được, có tiếng Việt.
- Dashboard hiện thông báo; nếu đã bật Telegram thì tin cũng về điện thoại.
- Tải trên trình duyệt ở `http://127.0.0.1:1880/bao-cao/<tên tệp>` (đăng nhập tài khoản giám thị).
- Node-RED tắt đúng lúc ca kết thúc thì lần chạy sau vẫn tự bù báo cáo của hôm nay và hôm qua.

**Sao lưu CSDL.** Cơ sở dữ liệu tự sao lưu vào `NodeRED_N21/sao_luu_csdl/`, giữ 30 bản gần nhất, vào các lúc:

- Khi khởi động, nếu bản gần nhất đã cũ hơn 6 giờ.
- Sau mỗi ca.
- 23:55 hằng ngày.

Khôi phục: tắt hệ thống, chép bản sao lưu đè lên `NodeRED_N21/n21.db`, chạy lại.

**Kiểm thử.** Chạy `npm test` trong thư mục `NodeRED_N21`. Lệnh này chạy hết kiểm thử Node.js (28) và Python (13 của camera, 4 của công cụ đo).

## 8. Bật Telegram (làm một lần, trước buổi demo)

Bot Telegram **miễn phí**: tạo qua `@BotFather`, không mua gì, chỉ cần một tài khoản Telegram. Bot chỉ gửi tin một chiều tới nhóm giám thị:

- Cảnh báo: thẻ lạ, sai ca, sai phòng, quá giờ, nghi thi hộ (kèm ảnh), không thấy mặt, camera lỗi, chưa đăng ký mặt.
- Cổng hay camera mất kết nối.
- Sĩ số lúc ca bắt đầu và kết thúc.
- Thông báo đã xuất báo cáo cuối ca.

1. Trên Telegram, nhắn `@BotFather` lệnh `/newbot`, đặt tên bot, nhận **token**.
2. Mở bot vừa tạo, bấm **Start** và nhắn một tin bất kỳ (hoặc thêm bot vào nhóm chat của 3 bạn rồi nhắn trong nhóm).
3. Bấm đúp `cai_telegram.bat` ở thư mục gốc dự án, dán token rồi Enter. Script kiểm tra token với Telegram, tự lấy `chat_id` từ tin vừa nhắn, ghi vào `NodeRED_N21/bi_mat.json` và hỏi có gửi tin thử không.
4. Chạy lại hệ thống (`tat_he_thong.bat` rồi `chay_he_thong.bat`) để Node-RED đọc token mới.
5. Thử: quẹt thẻ Red → điện thoại nhận `[N21 Cong thi] The la - cong gate01 ...`. Cảnh báo nghi thi hộ sẽ kèm ảnh.

Làm tay thay cho bước 3: mở `https://api.telegram.org/bot<TOKEN>/getUpdates` trên trình duyệt, lấy số ở `"chat":{"id": ...}` (nếu là nhóm thì số này âm), rồi điền `"telegram": {"token": "<TOKEN>", "chat_id": "<ID>"}` vào `NodeRED_N21/bi_mat.json`.

Thử báo sĩ số (T15) mà không cần quẹt thẻ: tạo một ca dài 1 phút bắt đầu sau 2 phút, có vài sinh viên đăng ký. Lúc ca bắt đầu, bot gửi tin `BAT DAU`. Sau giờ kết thúc khoảng 1 phút, bot gửi tin đã xuất báo cáo và tin `KET THUC`.

Không gửi token cho ai và không nộp `bi_mat.json`.

## 9. Mẹo quay video

- Chạy thử một lần trước, rồi tạo ca mới để quay lại từ đầu với dữ liệu sạch.
- Quay toàn màn hình 1080p bằng Snipping Tool (`Win + Shift + R`) hoặc OBS. Thuyết minh hoặc chèn chữ ngắn cho từng bước theo mã test.
- Đặt tên video `N21_Demo_CongThi_RFID_CameraAI.mp4`. Không để lộ mật khẩu hay token trên màn hình.
- Video ngắn cho phần cứng v7 (74HC595, relay) là `N21_Demo_v7_74HC595_relay.mp4`.
- Dữ liệu đã dọn ngày 20/11/2026: chỉ N21_01, N21_02, N21_03 còn mẫu khuôn mặt (xem `sao_luu/don_du_lieu_20261120/KHOI_PHUC.md`).
