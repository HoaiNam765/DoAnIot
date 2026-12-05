# Link project nhóm đã nhờ google studio deploy:
      username: giamthi password: 12345678
     https://n21-cong-thi.onrender.com/dashboard)](https://n21-cong-thi.onrender.com/dashboard/giam-sat

# Cổng thi RFID + Camera AI – nhóm N21

Hướng dẫn cài đặt, chạy và thử tay **đủ chức năng** của hệ thống điểm danh vào phòng thi.

Cổng thi **chỉ mở khi thẻ RFID hợp lệ và khuôn mặt khớp chủ thẻ**. Hệ thống không dùng phần cứng thật:

- ESP32 chạy mô phỏng trên Wokwi.
- Camera là webcam laptop chạy Python/OpenCV.
- Máy chủ là Node-RED + SQLite trên laptop.
- Giám thị dùng Dashboard trên trình duyệt và nhận cảnh báo qua Telegram.

> **Bản nộp.** Mã nguồn nằm trong thư mục `MaNguon/`; mọi đường dẫn mã nguồn bên dưới tính từ thư mục này.
> So với máy chủ của nhóm, bản nộp thiếu ba thứ:
>
> - `NodeRED_N21/bi_mat.json`: Dashboard không hỏi mật khẩu; Telegram tắt cho tới khi chạy `cai_telegram.bat`.
> - Mẫu khuôn mặt (`CameraAI_N21/dataset/`, `CameraAI_N21/embeddings/`). CSDL vẫn ghi N21_01–N21_03 đã đăng ký mặt, nhưng camera chưa có mẫu, nên quẹt thẻ của ba bạn này sẽ ra `SAI_NGUOI`. Chụp lại mẫu trước khi thử (mục 6.3).
> - `node_modules`, `.venv`: `chay_he_thong.bat` tự cài ở lần chạy đầu.

## Mục lục

1. [Hệ thống gồm những gì](#1-hệ-thống-gồm-những-gì)
2. [Cài đặt (một lần mỗi máy)](#2-cài-đặt-một-lần-mỗi-máy)
3. [Chạy hệ thống](#3-chạy-hệ-thống)
4. [Dashboard](#4-dashboard)
5. [Thẻ ảo, đèn, LCD và luật giờ](#5-thẻ-ảo-đèn-lcd-và-luật-giờ)
6. [Chạy thử tay đủ chức năng](#6-chạy-thử-tay-đủ-chức-năng)
7. [Xem và gửi bản tin MQTT](#7-xem-và-gửi-bản-tin-mqtt)
8. [Xử lý sự cố](#8-xử-lý-sự-cố)
9. [Thư mục và tài liệu khác](#9-thư-mục-và-tài-liệu-khác)

## 1. Hệ thống gồm những gì

| Tầng | Thành phần | Thư mục |
|---|---|---|
| Thiết bị | ESP32 (firmware v7) trên Wokwi: đầu đọc thẻ RC522, LCD 1602, servo cổng, cảm biến PIR, còi, LED xanh và đỏ. Thêm IC 74HC595 nối 7 đèn trạng thái, và relay đóng khoá từ (LED tím "KHOA TU") | `Wokwi_N21_VSCode/` |
| Thiết bị | Camera AI: webcam laptop. YuNet tìm mặt, SFace so mặt 1:1 với mẫu của chủ thẻ | `CameraAI_N21/` |
| Mạng | Wi-Fi `Wokwi-GUEST`, MQTT qua broker công cộng `broker.hivemq.com:1883` | – |
| Xử lý | Node-RED + SQLite (`n21.db`): áp luật, ghi điểm danh, cảnh báo, báo cáo cuối ca, sao lưu | `NodeRED_N21/` |
| Ứng dụng | Dashboard http://127.0.0.1:1880/dashboard và Telegram Bot | – |

Một lượt vào phòng diễn ra như sau:

1. Sinh viên quẹt thẻ. ESP32 gửi mã thẻ lên `n21/gate01/rfid`.
2. Node-RED tra CSDL và áp luật: đúng ca (R1), đến muộn (R2), lịch ca (R4), đúng phòng.
3. Thẻ qua luật thì Node-RED yêu cầu camera chụp, LCD hiện `NHIN VAO CAMERA`.
4. Mặt khớp chủ thẻ thì cổng mở và ghi giờ vào. Không khớp thì cổng báo lỗi, Dashboard và Telegram nhận cảnh báo.
5. Cổng đóng (R3):
   - 1 giây sau khi PIR thấy người;
   - hoặc sau 10 giây nếu không ai đi qua.
6. Giám sát kết nối (R5):
   - thiết bị mất kết nối thì có cảnh báo;
   - mất Node-RED thì cổng không mở.

## 2. Cài đặt (một lần mỗi máy)

**Tải mã nguồn.** Mã nguồn có trên GitHub: https://github.com/HoaiNam765/DoAnIot. Nên tải về đường dẫn ngắn, vì Windows giới hạn đường dẫn 260 ký tự:

```powershell
cd C:\
git clone https://github.com/HoaiNam765/DoAnIot.git
cd C:\DoAnIot\MaNguon
```

Không dùng Git thì bấm **Code → Download ZIP** trên trang GitHub rồi giải nén. Trong repo, mã nguồn nằm ở thư mục `MaNguon`; báo cáo và slide ở `BaoCaoVaSlide`, sơ đồ ở `SoDo`, minh chứng ở `MinhChung`. Các đường dẫn mã nguồn trong hướng dẫn này tính từ thư mục `MaNguon` của repo.

| Cần có | Ghi chú |
|---|---|
| Windows 10/11 | Các script chạy là `.bat` và PowerShell |
| Git | Để tải mã nguồn (hoặc tải ZIP như trên) |
| Node.js 22 trở lên | Máy chủ đang dùng bản 24 |
| Python 3.12 | Gõ được lệnh `python` trong PowerShell |
| VS Code + extension **Wokwi Simulator** | License Wokwi miễn phí 30 ngày. Hết hạn thì `F1` → **Wokwi: Request a New License** (tự đăng nhập). Cần build lại firmware thì cài thêm extension **PlatformIO IDE** |
| Webcam | Webcam của laptop là đủ |
| Internet | Để dùng broker MQTT công cộng và Telegram |

1. **Thư viện**: không phải cài tay. Lần chạy đầu, `chay_he_thong.bat` tự làm hai việc:
   - chạy `npm install` cho Node-RED;
   - tạo `CameraAI_N21/.venv` và cài `requirements.txt`.

   Máy đã có `NodeRED_N21/node_modules` từ trước tối ngày 04/12/2026 thì chạy `npm install` trong `NodeRED_N21` một lần, để có thư viện đọc Excel (`exceljs`).
2. **Firmware**: đã build sẵn trong `Wokwi_N21_VSCode/.pio/build/esp32dev/` (`firmware.bin`, `firmware.elf`), nên Wokwi chạy được ngay. Chỉ phải build lại khi sửa code:
   - Mở thư mục `Wokwi_N21_VSCode` trong VS Code, bấm **Build** của PlatformIO (dấu ✓ ở thanh dưới).
   - Lần đầu, PlatformIO tải toolchain khoảng 1–2 GB.
   - Giữ nguyên hai dòng `packages_dir` và `cache_dir` trong `platformio.ini`. Thiếu chúng thì Windows báo lỗi đường dẫn quá dài.

   Lệnh tương đương, chạy ở thư mục `MaNguon`:

   ```powershell
   & "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe" run -d Wokwi_N21_VSCode
   ```

3. **Tài khoản Dashboard**: nằm trong `NodeRED_N21/bi_mat.json`, mục `dashboard`.
   - `user` là tên đăng nhập, `mat_khau_thu` là mật khẩu.
   - Không có tệp này thì Dashboard không hỏi mật khẩu và Telegram tắt.
4. **Telegram** (tuỳ chọn; máy chủ đã cài ngày 04/12/2026):
   1. Trên Telegram, nhắn `@BotFather` lệnh `/newbot` để nhận token. Bot miễn phí.
   2. Mở bot vừa tạo, bấm **Start** rồi nhắn một tin bất kỳ.
   3. Bấm đúp `cai_telegram.bat`, dán token rồi Enter. Script sẽ:
      - kiểm tra token với Telegram;
      - tự lấy `chat_id`;
      - ghi cả hai vào `bi_mat.json`;
      - hỏi có gửi tin thử không.
   4. Chạy lại hệ thống để Node-RED đọc token mới.

Bảo mật:

- Không gửi token cho ai.
- Không đưa `bi_mat.json`, ảnh chụp và mẫu khuôn mặt lên GitHub.

## 3. Chạy hệ thống

### 3.1 Cách nhanh

1. Bấm đúp `chay_he_thong.bat` ở thư mục `MaNguon`. Script:
   - mở hai cửa sổ **N21 - NodeRED** và **N21 - Camera**; thành phần nào bị tắt hay lỗi thì tự chạy lại sau 3 giây;
   - chờ Node-RED sẵn sàng (tối đa 90 giây), mở Dashboard, rồi mở VS Code ở thư mục `Wokwi_N21_VSCode`.
2. Trong VS Code, bấm `F1` → **Wokwi: Start Simulator**. Chạy đúng thì:
   - Serial (tab Terminal) in `He thong san sang (firmware v7 ...)`, rồi `Wi-Fi OK, IP: ...` và `MQTT OK`;
   - LCD hiện `N21 - CONG THI` / `Moi quet the...`;
   - ba đèn WIFI, MQTT, CHO sáng.
3. Đăng nhập Dashboard; trình duyệt sẽ hiện hộp đăng nhập. Trang **Thiết bị & RFID** phải báo `gate01` và `cam01` đều online.

Tắt hệ thống:

1. Bấm đúp `tat_he_thong.bat`.
2. Trong VS Code, bấm `F1` → **Wokwi: Stop Simulator**.

Có thể thêm tham số khi chạy. Gõ trong PowerShell, ở thư mục `MaNguon`:

| Lệnh | Tác dụng |
|---|---|
| `.\chay_he_thong.bat -CuaSoCamera` | Hiện cửa sổ xem hình webcam |
| `.\chay_he_thong.bat -Camera 1` | Dùng webcam số 1 |
| `.\chay_he_thong.bat -KhongCamera` | Chỉ chạy Node-RED |
| `.\chay_he_thong.bat -AnhThu <ảnh.jpg>` | Camera dùng ảnh tĩnh thay webcam, để thử khi không có webcam |
| `.\chay_he_thong.bat -KhongMoTrinhDuyet -KhongMoVSCode` | Không mở trình duyệt và VS Code. Dùng khi chỉ bật lại một thành phần vừa tắt |
| `.\chay_he_thong.bat -KieuCuaSo Minimized` | Thu nhỏ hai cửa sổ |

- Chạy lại `chay_he_thong.bat` khi hệ thống đang chạy thì thành phần nào còn chạy sẽ được bỏ qua; script chỉ bật thành phần đã tắt.
- Mỗi lần bật, tắt, tự chạy lại đều được ghi vào `nhat_ky_chay/giu_chay.log`.

Lưu ý:

- **Tại một lúc, chỉ một máy được chạy Node-RED + camera, và chỉ chạy một mô phỏng ESP32** (VS Code hoặc web). Broker là công cộng, mọi bản dùng chung topic `n21/...`. Chạy hai bản thì cả hai cùng trả lời một lần quẹt.
- Đồng hồ máy phải đúng giờ, vì luật ca dựa vào giờ của laptop.

### 3.2 Chạy trên Wokwi web (không dùng VS Code)

1. Mở https://wokwi.com/projects/new/esp32.
2. Dán nội dung:
   - `Wokwi_N21_VSCode/phien_ban/v7_74hc595_relay.ino` vào `sketch.ino`;
   - `Wokwi_N21_VSCode/diagram.json` vào `diagram.json`.
3. Thêm 5 thư viện: MFRC522, LiquidCrystal I2C, ESP32Servo, PubSubClient, ArduinoJson.
4. Bấm chạy. Bản miễn phí hay báo "Build Servers Busy"; chờ một lúc rồi bấm lại.

### 3.3 Chạy tay từng phần (khi cần xem log riêng)

Cách này không dùng cùng lúc với `chay_he_thong.bat`.

```powershell
# Cửa sổ 1: Node-RED. Chờ hai dòng "Server now running at http://127.0.0.1:1880/" và "Connected to broker"
cd NodeRED_N21
npm start
```

```powershell
# Cửa sổ 2: Camera AI. Chờ hai dòng "Da mo webcam 0" và "MQTT ket noi ..."
# Bỏ --khong-cua-so để thấy hình; thêm --camera 1 nếu dùng webcam khác
cd CameraAI_N21
.venv\Scripts\python.exe camera_ao.py --khong-cua-so
```

Tắt: bấm `Ctrl + C` ở từng cửa sổ.

## 4. Dashboard

Địa chỉ: http://127.0.0.1:1880/dashboard. Trang này chỉ mở được trên máy chạy Node-RED.

| Trang | Địa chỉ | Dùng để |
|---|---|---|
| Giám sát cổng | `/dashboard/giam-sat` | Chọn ca, lọc theo ngày (**Hôm nay** / **Bỏ lọc ngày**). Xem trạng thái cổng: sẵn sàng, đang chờ quẹt thẻ, đang kiểm tra thẻ + khuôn mặt, đang mở, đang báo lỗi. Xem sinh viên của ca: đã vào hay chưa, giờ vào |
| Quản lý thi | `/dashboard/quan-ly` | Sinh viên: **Thêm / sửa sinh viên**, **Xóa sinh viên**, bảng sinh viên. Ca thi: **Tạo ca thi**, **Đặt lại ca demo**, danh sách ca (lọc ngày, trạng thái ca, nút **Xóa** ca thi, xem bên dưới). Đăng ký: **Đăng ký khuôn mặt**, **Đăng ký dự thi** (từng sinh viên, hoặc nhập cả danh sách từ Excel, xem bên dưới) |
| Điểm danh theo ca | `/dashboard/diem-danh` | Tìm ca, kể cả ca cũ. Lọc sinh viên Đã vào / Chưa vào, xem giờ vào. Cột **Ảnh nhận diện**: ảnh camera chụp lúc vào và điểm giống (bấm ảnh để xem lớn); người chưa vào thì hiện số lần bị từ chối, lý do và ảnh lần gần nhất |
| Thiết bị & RFID | `/dashboard/thiet-bi` | Trạng thái `gate01`, `cam01`. Ca hiện tại và sĩ số. Lần quẹt gần nhất, kèm ảnh camera chụp. Nút **Mở cổng từ xa**. Lịch sử 30 lần quẹt gần nhất |
| Thông tin sinh viên | `/dashboard/sinh-vien` | Hồ sơ: họ tên, MSSV, mã thẻ, đã hay chưa đăng ký mặt, ảnh mẫu. Tìm theo tên, MSSV hoặc mã thẻ |

Cảnh báo hiện thành thông báo nổi trên Dashboard. Nếu đã cài Telegram thì cảnh báo cũng được gửi về điện thoại.

Các địa chỉ khác:

- Trình soạn flow Node-RED: http://127.0.0.1:1880.
- Ảnh camera chụp: `http://127.0.0.1:1880/anh/<tên tệp>` (dùng tài khoản Dashboard).
- Báo cáo cuối ca: `http://127.0.0.1:1880/bao-cao/ca<mã ca>_<ngày>.csv` (dùng tài khoản Dashboard).

### Nhập danh sách sinh viên từ Excel

Dùng khi đã có danh sách lớp trong Excel. Ở trang **Quản lý thi**, phần **Đăng ký dự thi**:

1. Tạo ca thi trước, rồi chọn ca đó ở ô **Ca thi**. Chỉ nhập được vào ca chưa bắt đầu.
2. Chưa có tệp thì bấm **Tải tệp mẫu**. Yêu cầu của tệp:
   - dạng `.xlsx`, đọc sheet đầu tiên;
   - dòng tiêu đề bắt buộc có cột `MSSV`; cột `Họ tên` chỉ cần cho MSSV chưa có trong hệ thống; cột `Mã thẻ RFID` không bắt buộc;
   - dòng tiêu đề nằm trong 10 dòng đầu, phía trên được có vài dòng tiêu đề phụ.
3. Chọn tệp, bấm **Nhập vào ca**.

Hệ thống xử lý từng dòng như sau:

- **MSSV mới:** tạo sinh viên rồi đăng ký vào ca.
- **MSSV đã có:** trong tệp chỉ cần MSSV. Hệ thống tự tìm sinh viên, giữ nguyên thông tin cũ và đăng ký vào ca. Nếu sinh viên chưa có thẻ thì điền mã thẻ từ tệp. Họ tên hoặc mã thẻ ghi trong tệp mà khác hệ thống thì ghi chú lại.
- **Mã thẻ đã thuộc sinh viên khác, hoặc viết sai dạng:** vẫn nhận sinh viên nhưng chưa gán thẻ. Mã thẻ viết `01:02:03:04`, `01-02-03-04` hay `01020304` đều được.
- **Bỏ qua dòng:** thiếu MSSV; MSSV chưa có trong hệ thống mà thiếu họ tên; MSSV có ký tự ngoài chữ, số, `_`, `-`; MSSV lặp lại trong tệp; sinh viên đã có ca khác trùng giờ.
- **Lỗi giữa chừng:** không ghi gì vào CSDL.

Sau khi nhập, trang hiện:

- số sinh viên tạo mới, đã có, đăng ký mới;
- bảng ghi chú theo số dòng trong tệp;
- **thông báo màu vàng liệt kê sinh viên chưa có khuôn mặt**. Bấm tên từng người để mở trang đăng ký khuôn mặt chọn sẵn người đó. Chưa đăng ký khuôn mặt thì quẹt thẻ sẽ bị từ chối (`CHUA_DANG_KY_MAT`).

Tệp `.xls` cũ hoặc `.csv`: mở bằng Excel rồi lưu lại dạng "Excel Workbook (*.xlsx)".

Hai tệp có sẵn để chạy thử, nằm trong `demo/` (tạo lại bằng `node NodeRED_N21/cong_cu/tao_excel_demo.js`):

- `1_danh_sach_ca_demo.xlsx`: nhập vào ca 1 sau khi đặt lại ca demo. Có 1 sinh viên mới `N21_THU` (thẻ Key Fob, chưa có khuôn mặt) và 2 sinh viên đã có.
- `2_phong_A105_co_loi.xlsx`: nhập vào một ca phòng A105. Đăng ký N21_03 kèm 2 cảnh báo, và bỏ qua 3 dòng lỗi.

### Xóa ca thi

Ở trang **Quản lý thi**, bảng **Danh sách ca thi** có cột **Thao tác** luôn nằm ở mép phải bảng (cuộn ngang để xem các cột còn lại). Bấm **Xóa** ở dòng của ca cần xóa:

- Trang hỏi lại trước khi xóa, ghi số đăng ký dự thi sẽ bị bỏ. Nếu ca đã có lượt quẹt thẻ, hoặc đang diễn ra (từ 30 phút trước giờ bắt đầu đến hết ca), hộp hỏi cũng ghi rõ.
- Xóa ca thì xóa luôn các đăng ký dự thi của ca. Lịch sử quẹt thẻ vẫn giữ trong CSDL để đối soát, giống khi xóa sinh viên, nhưng ca không còn ở trang Điểm danh theo ca.
- Ca còn lượt vào cổng đang chờ xác nhận hoặc đối soát thì không xóa được. Đối soát xong ở trang **Điểm danh theo ca** rồi mới xóa.
- Mã ca đã xóa không bị dùng lại cho ca mới. Riêng ca demo 1 và 2 sẽ được tạo lại khi bấm **Đặt lại ca demo** hoặc khởi động lại Node-RED.
- Dashboard không hoàn tác được. Muốn lấy lại ca đã xóa thì tắt hệ thống, chép bản sao lưu trong `NodeRED_N21/sao_luu_csdl/` đè lên `NodeRED_N21/n21.db` (mục 6.7).

## 5. Thẻ ảo, đèn, LCD và luật giờ

### 5.1 Thao tác trên Wokwi

- **Quẹt thẻ**: bấm vào đầu đọc RC522, chọn thẻ (hoặc gõ phím tắt), rồi bấm **Tap** (phím `t`).
- **Người đi qua cổng**: bấm vào cảm biến PIR → **Simulate motion**.
- **Tạm dừng mô phỏng**: trong VS Code, bấm `F1` → **Pause Simulation** / **Resume Simulation**. Wokwi web có nút tạm dừng.

| Thẻ (phím) | UID | Sinh viên | Mẫu khuôn mặt (trên máy chủ) |
|---|---|---|---|
| Blue (`b`) | `01:02:03:04` | N21_01 – Đặng Hoài Nam | Có (mặt Nam) |
| Green (`g`) | `11:22:33:44` | N21_02 – Bùi Phụ Nhiên | Có |
| Yellow (`y`) | `55:66:77:88` | N21_03 – Nguyễn Nhật Trường | Có |
| Red (`r`) | `AA:BB:CC:DD` | Không có trong CSDL (thẻ lạ) | – |
| Key Fob (`k`) | `C0:FF:EE:99` | Còn trống, dùng cho sinh viên mới | – |
| NFC Tag (`n`) | Wokwi chỉ đọc được `04:11:22:33` | Còn trống. Khi gán cho sinh viên, điền đúng 4 byte này | – |

Phòng gắn với cổng:

- Phòng `A104` gắn với cổng `gate01`, là cổng đang mô phỏng.
- Phòng `A105` gắn với `gate02`, chỉ dùng để thử trường hợp sai phòng.

### 5.2 Đèn trạng thái (74HC595 và relay)

| Đèn | Sáng khi |
|---|---|
| WIFI (Q0) | Đã có Wi-Fi |
| MQTT (Q1) | Đã kết nối broker |
| CHO (Q2) | Cổng đang chờ quẹt thẻ |
| DUYET (Q3) | Đang chờ Node-RED và camera trả lời |
| MO (Q4) | Cổng đang mở |
| LOI (Q5) | Cổng đang báo lỗi |
| DU PHONG (Q6) | Lần quẹt gần nhất không có Node-RED trả lời |
| KHOA TU (LED tím, qua relay ở Q7) | Cổng đang mở: relay đóng, khoá từ nhả |

### 5.3 Kết quả một lần quẹt

| Mã kết quả | LCD (dòng 1 / dòng 2) | Cổng | Cảnh báo |
|---|---|---|---|
| (đang chờ camera) | `NHIN VAO CAMERA` / `Dang xac minh..` | Đèn DUYET | – |
| `HOP_LE` | `MOI VAO` / tên sinh viên | Mở, ghi giờ vào | – |
| `MUON` | `MUON <n> PHUT` / tên sinh viên | Mở, ghi giờ vào | – |
| `MO_TU_XA` | `MOI VAO` / `MO TU XA` | Mở, không tính điểm danh | – |
| `DA_DIEM_DANH` | `DA DIEM DANH` / tên sinh viên | Không mở, bíp 1 | – |
| `THE_LA` | `THE KHONG HOP LE` / `Lien he giam thi` | Không mở, bíp 3 | Có |
| `SAI_CA` | `SAI CA THI!` / `Ca <n> luc <giờ>` hoặc `Hom nay ko co ca` | Không mở, bíp 3 | Có |
| `SAI_PHONG` | `SAI PHONG THI!` / `Den phong <phòng>` | Không mở, bíp 3 | Có |
| `QUA_MUON` | `QUA GIO VAO THI` / `Tre <n> phut` | Không mở, bíp 3 | Có |
| `CHUA_DANG_KY_MAT` | `CHUA CO MAU MAT` / `Lien he giam thi` | Không mở, bíp 3 | Có |
| `SAI_NGUOI` | `SAI NGUOI!` / `Goi giam thi` | Không mở, bíp 3 | Có, kèm ảnh |
| `KHONG_THAY_MAT` | `KHONG THAY MAT` / `Quet lai the` | Không mở, bíp 3 | Có |
| `CAMERA_LOI` | `LOI CAMERA` / `Goi giam thi` | Không mở, bíp 3 | Có |
| (mất Node-RED) | `MAT KET NOI` / `Goi giam thi` | Không mở, bíp 3, đèn DU PHONG | – |

Khi `gate01` hoặc `cam01` mất kết nối, hệ thống cũng gửi cảnh báo `MAT KET NOI`.

### 5.4 Luật giờ ca thi

- Sinh viên được vào từ **30 phút trước giờ bắt đầu** đến giờ kết thúc.
  - Quẹt trước giờ bắt đầu: ghi `HOP_LE`.
  - Trễ đến 15 phút: ghi `MUON`, vẫn phải khớp mặt.
  - Trễ hơn 15 phút: `QUA_MUON`, cổng không mở.
- Quẹt ngoài khung giờ trên, hoặc hôm nay không có ca nào: `SAI_CA`.
- Chỉ đăng ký dự thi được trước giờ bắt đầu ca.
- **Một sinh viên không đăng ký được hai ca trùng giờ trong cùng ngày**, kể cả hai ca ở hai phòng khác nhau. Hai ca nối tiếp nhau (một ca kết thúc 10:00, ca kia bắt đầu 10:00) thì được. Đăng ký từng người, nhập Excel và nút Đặt lại ca demo đều kiểm luật này.
- Đăng ký tạo trước tối 04/12/2026 có thể vẫn bị trùng giờ. Khi đó, lúc quẹt thẻ, hệ thống lấy ca tìm thấy đầu tiên.

**Ca demo** (dùng để thử nhanh):

- Lúc khởi động, nếu hôm nay chưa có ca nào, Node-RED tự tạo hai ca:
  - ca 1 "Internet of Things": bắt đầu từ 5 phút trước, dài 120 phút, phòng A104, có N21_01 và N21_02;
  - ca 2 "Mang may tinh": bắt đầu sau 3 giờ, có N21_03. Sau khoảng 20:00 thì ca 2 chỉ bắt đầu sau 31 phút (không xếp qua nửa đêm), nên khoảng 1 phút sau đã mở cửa cho N21_03.
- Form **Đặt lại ca demo** (trang Quản lý thi) tạo lại hai ca này theo số phút nhập vào:
  - `-25`: ca 1 bắt đầu sau 25 phút;
  - `5`: ca 1 đã bắt đầu được 5 phút;
  - `20`: ca 1 đã bắt đầu được 20 phút.
- Form này **xoá điểm danh và đăng ký của ca 1 và ca 2**. Các ca khác không bị đụng tới; ca 10–13 là minh chứng, giữ nguyên.
- Sinh viên đã có ca khác trùng giờ với ca demo thì không được thêm vào ca demo.

## 6. Chạy thử tay đủ chức năng

Cả lượt mất khoảng 60 phút. Người đứng trước webcam là Nam (mẫu khuôn mặt của N21_01).

**Chạy từ bản nộp:** chưa có mẫu khuôn mặt nào. Trước mục 6.2, làm bước 1–2 của mục 6.3 cho N21_01, với người sẽ đứng trước webcam.

Trong lúc thử, nên:

- chia đôi màn hình: VS Code (mạch Wokwi và Serial) bên trái, Dashboard bên phải;
- mở Telegram trên điện thoại;
- mở HiveMQ Web Client nếu muốn xem bản tin MQTT (mục 7).

Lượt thử sẽ thêm ca và lượt quẹt vào CSDL. Muốn giữ bản sạch:

1. Trước khi thử, tắt hệ thống và chép `NodeRED_N21/n21.db` ra một tệp khác.
2. Thử xong, tắt hệ thống và chép đè tệp đó trở lại.

Cột **Mã** là mã ca kiểm thử trong báo cáo (T01–T15, V1–V9), xem [Kich_ban_demo_N21.md](BaoCaoVaSlide/Kich_ban_demo_N21.md). Muốn lưu minh chứng thì chụp màn hình vào một thư mục mới trong `MinhChung/`.

### 6.1 Chuẩn bị

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | Chạy hệ thống và Wokwi (mục 3). Mở trang **Thiết bị & RFID** | `gate01`, `cam01` online. Đèn WIFI, MQTT, CHO sáng | T01, V1 |
| 2 | **Quản lý thi → Thêm / sửa sinh viên**. Nhập MSSV `N21_THU`, họ tên `Sinh vien thu`, mã thẻ `C0:FF:EE:99` (Key Fob), rồi bấm **Lưu sinh viên** | Bảng sinh viên có `N21_THU`, chưa có mặt | – |
| 3 | **Đặt lại ca demo**: nhập `-25` → **Đặt lại** | Thông báo giờ bắt đầu ca 1 (25 phút nữa) và ca 2 | – |
| 4 | **Đăng ký dự thi**: chọn ca 1, chọn `N21_THU` → **Đăng ký vào ca** | Ca 1 có 3 sinh viên: N21_01, N21_02, N21_THU | – |
| 5 | **Giám sát cổng**: chọn ca 1 | Cả 3 sinh viên "Chưa vào". Dòng trạng thái: "Cổng sẵn sàng", "Cổng đang chờ quẹt thẻ" | V9 |

Sau bước 3, còn khoảng 40 phút quẹt hợp lệ cho ca 1: 25 phút trước giờ bắt đầu, cộng 15 phút được trễ. Mục 6.2–6.5 cần làm trong khoảng này. Nếu hết giờ thì đặt lại ca demo `-25`; điểm danh ca 1 sẽ mất.

### 6.2 Quẹt thẻ: luật và khuôn mặt

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | Quẹt **Red** | `THE KHONG HOP LE`, bíp 3, đèn DUYET rồi LOI. Dashboard và Telegram nhận cảnh báo "The la" | T02, V5 |
| 2 | Quẹt **Yellow**. Nếu đang sau 20:00: trước khi quẹt, vào **Đăng ký dự thi**, chọn ca 2, **Hủy đăng ký** N21_03 | `SAI CA THI!` / `Ca 2 luc <giờ>`, vì N21_03 chỉ có ca 2 và ca 2 chưa tới giờ. Đã huỷ đăng ký thì ra `Hom nay ko co ca`. Có cảnh báo | T03, V5 |
| 3 | Quẹt **Key Fob** | `CHUA CO MAU MAT`, cổng không mở, có cảnh báo | T07 |
| 4 | Nam nhìn webcam, quẹt **Green** (thẻ của Nhiên) | `NHIN VAO CAMERA`, rồi `SAI NGUOI!`. Telegram nhận cảnh báo "NGHI THI HO" kèm ảnh | T04 |
| 5 | Che webcam (hoặc quay mặt đi), quẹt **Blue** | Khoảng 4 giây sau: `KHONG THAY MAT` / `Quet lai the`, có cảnh báo | – |
| 6 | Nam nhìn thẳng webcam, quẹt **Blue**. Khi cổng đang mở, quẹt thử **Green**, rồi bấm **Simulate motion** ở PIR | `MOI VAO` / `DANG HOAI NAM`; servo mở; đèn MO và LED tím sáng. Thẻ Green bị bỏ qua. PIR thấy người thì cổng đóng sau khoảng 1 giây | T05 |
| 7 | Xem **Thiết bị & RFID** và **Giám sát cổng** | Lần quẹt gần nhất là `HOP_LE`, có ảnh camera chụp. N21_01 "Đã vào", có giờ vào | T05 |
| 8 | Quẹt **Blue** lần nữa | `DA DIEM DANH`, bíp 1, cổng không mở | T06 |
| 9 | **Điểm danh theo ca**: chọn ca 1, thử lọc Đã vào / Chưa vào | N21_01 "Đã vào", có giờ vào và ảnh camera chụp lúc vào. N21_02 và N21_THU "Chưa vào"; N21_02 có dòng "Bị từ chối 1 lần, gần nhất: sai người" kèm ảnh | T12 |
| 10 | Xem bảng lịch sử ở **Thiết bị & RFID** | Có đủ các lượt trên: `THE_LA`, `SAI_CA`, `CHUA_DANG_KY_MAT`, `SAI_NGUOI`, `KHONG_THAY_MAT`, `HOP_LE`, `DA_DIEM_DANH` | – |

### 6.3 Sinh viên mới có khuôn mặt

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | **Quản lý thi → Đăng ký khuôn mặt**: tìm `N21_THU`, bấm **Bật camera đăng ký** | Hình webcam hiện trên trang | – |
| 2 | Người thứ hai đứng trước webcam (chỉ có một mình thì Nam đứng), chỉ một người trong khung. Bấm **Chụp 20 ảnh khuôn mặt**, nhìn thẳng rồi xoay nhẹ đầu | Thanh tiến độ chạy tới 20/20 trong vòng 25 giây và báo đã lưu. Sau đó bấm **Tắt camera** | – |
| 3 | **Thông tin sinh viên**: tìm `N21_THU` | Khuôn mặt "Đã đăng ký", có ảnh mẫu | – |
| 4 | Người vừa đăng ký nhìn webcam, quẹt **Key Fob** | `MOI VAO` / `SINH VIEN THU`, cổng mở | T09 |

Trên máy chủ, không chụp lại mẫu của N21_01, N21_02, N21_03, vì mẫu cũ sẽ bị ghi đè. Bản nộp chưa có mẫu nào nên phải chụp. Nếu dùng mặt Nam cho `N21_THU` thì thử xong phải xoá (mục 6.8): mỗi người chỉ nên có mẫu mặt dưới một MSSV.

### 6.4 Điều khiển từ xa và phần cứng v7

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | Khi cổng đang chờ, bấm **Thiết bị & RFID → Mở cổng từ xa** | `MOI VAO` / `MO TU XA`, đèn MO và LED tím sáng, 10 giây sau tự đóng. Lịch sử ghi `MO_TU_XA`, không tính là điểm danh | T10 |
| 2 | Bấm **Mở cổng từ xa** hai lần liên tiếp | Lần thứ hai bị bỏ qua vì cổng đang mở. Serial in `Cong dang ban, bo qua lenh` | – |
| 3 | HiveMQ Web Client (mục 7): publish `{"act":"open"}` lên `n21/gate01/cmd` | Giống bước 1. Trên `n21/gate01/state`, `den` đổi thành 147 rồi về 7 | V2 |
| 4 | Publish `{"act":"den","mask":85}` | Đèn Q0, Q2, Q4, Q6 sáng 5 giây rồi trở về đèn trạng thái | V3 |
| 5 | Lần lượt publish `{"act":"den","mask":300}`, chuỗi `abc` và `{"act":"abc"}` | Cả ba bị bỏ qua, Serial in lý do, cổng không đổi | V4 |

### 6.5 Sự cố và chế độ dự phòng

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | Đóng cửa sổ **N21 - Camera**. Đóng cửa sổ thì camera tắt hẳn, không tự chạy lại. Quẹt **Green** | `NHIN VAO CAMERA`, 10 giây sau `LOI CAMERA` / `Goi giam thi`, có cảnh báo "Camera khong phan hoi". Khoảng 45 giây sau khi đóng cửa sổ: `cam01` offline, có cảnh báo `MAT KET NOI` | T08 |
| 2 | Bật lại camera: `.\chay_he_thong.bat -KhongMoTrinhDuyet -KhongMoVSCode` | `cam01` online lại | – |
| 3 | Đóng cửa sổ **N21 - NodeRED**. Quẹt **Blue** | Đèn DUYET sáng; 5 giây sau `MAT KET NOI` / `Goi giam thi`, bíp 3, đèn DU PHONG sáng, cổng không mở | T14, V6 |
| 4 | Bật lại Node-RED bằng lệnh ở bước 2 | Dashboard tự kết nối lại | – |
| 5 | Tạm dừng mô phỏng khoảng 30 giây rồi chạy tiếp | Khoảng 20 giây sau khi dừng, `gate01` offline và có cảnh báo `MAT KET NOI`. Chạy tiếp thì `gate01` online lại | T11 |
| 6 | Chạy lệnh dưới bảng này để dừng Node-RED đột ngột | Cửa sổ N21 - NodeRED báo đã dừng; 3 giây sau tự chạy lại; `nhat_ky_chay/giu_chay.log` có ghi | – |
| 7 | Chỉ làm được với webcam USB: rút webcam ra, chờ vài giây rồi cắm lại | Cửa sổ N21 - Camera in `Mat hinh tu webcam qua 3 s -> mo lai`. Camera vẫn chạy và cứ 3 giây thử mở lại; cắm lại thì in `Da mo lai webcam` | – |

Dừng đột ngột Node-RED (bước 6):

```powershell
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -match 'red\.js' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
```

Dừng đột ngột camera:

```powershell
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object CommandLine -match 'camera_ao' | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
```

### 6.6 Đến muộn, sai phòng và quản lý ca

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | **Đặt lại ca demo**: `5`. Nam nhìn webcam, quẹt **Blue** | `MUON 5 PHUT` / `DANG HOAI NAM`, cổng mở. Lịch sử ghi `MUON` | T13 |
| 2 | **Đặt lại ca demo**: `20`. Quẹt **Blue** | `QUA GIO VAO THI` / `Tre 20 phut`. Không chụp mặt, cổng không mở, có cảnh báo | T13 |
| 3 | **Tạo ca thi**: môn `Thu sai phong`, ngày hôm nay, bắt đầu sau 5 phút, kết thúc 30 phút sau đó, phòng `A105`. Sau đó vào **Đăng ký dự thi**, đăng ký N21_03 vào ca này. Quẹt **Yellow** | `SAI PHONG THI!` / `Den phong A105`, có cảnh báo | – |
| 4 | **Tạo ca thi** với giờ kết thúc sớm hơn giờ bắt đầu | Báo lỗi, không lưu | – |
| 5 | **Đăng ký dự thi**: mở danh sách ca. Đăng ký thử một sinh viên vào ca 2, rồi bấm **Hủy đăng ký** | Danh sách chỉ có ca chưa bắt đầu, lọc được theo Từ ngày / Đến ngày. Đăng ký và huỷ đều được | – |
| 6 | Xem **Danh sách ca thi** (trang Quản lý thi) | Lọc được theo ngày. Mỗi ca có trạng thái Chuẩn bị mở, Đang mở hoặc Đã đóng | – |
| 7 | **Tạo ca thi** mới bắt đầu sau 30 phút. Ở **Đăng ký dự thi**, chọn ca đó, bấm **Tải tệp mẫu**. Điền 2 dòng: MSSV mới `2001230999`, họ tên `Sinh vien Excel`, mã thẻ `04:11:22:33`; và `N21_02`, `Bùi Phụ Nhiên`. Chọn tệp, bấm **Nhập vào ca** | Tạo mới 1, đã có 1, đăng ký mới 2. Thông báo vàng có `2001230999 · Sinh vien Excel (mới)`; bấm vào thì mở trang đăng ký khuôn mặt chọn sẵn sinh viên đó | – |
| 8 | Nhập lại đúng tệp đó | Không tạo thêm ai; đăng ký mới 0, đã đăng ký từ trước 2 | – |
| 9 | **Tạo ca thi** mới trùng giờ với ca ở bước 7 (ví dụ bắt đầu sau 45 phút). Ở **Đăng ký dự thi**, chọn ca mới, chọn `N21_02`, bấm **Đăng ký vào ca** | Báo `Không đăng ký được: N21_02 đã có ca … trùng giờ với ca …`, không đăng ký | – |
| 10 | Ở **Danh sách ca thi**, bấm **Xóa** ở ca của bước 9. Bấm **Hủy** ở hộp hỏi, rồi bấm **Xóa** lần nữa và đồng ý | Bấm Hủy thì ca còn nguyên. Đồng ý thì có thông báo `Đã xóa ca …`, ca biến mất khỏi danh sách và khỏi ô chọn ca ở **Đăng ký dự thi** | – |

### 6.7 Báo cáo ca qua Telegram, báo cáo CSV, sao lưu

| # | Thao tác | Kết quả mong đợi | Mã |
|---|---|---|---|
| 1 | **Tạo ca thi** phòng `A104`: bắt đầu sau 3 phút, kết thúc 1 phút sau giờ bắt đầu. Ngay sau đó vào **Đăng ký dự thi**, đăng ký N21_01 và N21_02 vào ca này. Không quẹt thẻ | Ca mới có 2 sinh viên | T15 |
| 2 | Chờ tới giờ bắt đầu | Trong 2 phút đầu ca, Telegram nhận `Ca <mã> (<môn>, phong A104) BAT DAU <giờ>. Da vao: 0/2` | T15 |
| 3 | Chờ hết ca, thêm 1–2 phút | Telegram nhận hai tin. Một tin báo đã xuất báo cáo: `... da ket thuc: co mat 0/2, vang 2. Bao cao: /bao-cao/...`. Một tin `KET THUC. Co mat 0/2, vang 2` | T15 |
| 4 | Mở `NodeRED_N21/bao_cao_ca/ca<mã>_<ngày>.csv` bằng Excel, hoặc tải ở `http://127.0.0.1:1880/bao-cao/ca<mã>_<ngày>.csv` | Có danh sách sinh viên, có mặt hay vắng, giờ vào, kết quả, số lượt bị từ chối | – |
| 5 | Xem thư mục `NodeRED_N21/sao_luu_csdl/` | Có bản sao lưu mới `n21_<ngày>_<giờ>_cuoi_ca.db` | – |

Thời điểm tự động hoá chạy:

- Báo cáo CSV được kiểm mỗi 60 giây. Nếu Node-RED tắt đúng lúc ca kết thúc, lần chạy sau vẫn tự bù báo cáo của hôm nay và hôm qua.
- CSDL tự sao lưu:
  - khi khởi động, nếu bản gần nhất cũ hơn 6 giờ;
  - sau mỗi ca;
  - lúc 23:55 hằng ngày.
- Thư mục sao lưu giữ 30 bản gần nhất. Muốn khôi phục thì tắt hệ thống, chép bản sao lưu đè lên `NodeRED_N21/n21.db`.

### 6.8 Dọn dữ liệu thử

1. **Quản lý thi → Xóa sinh viên**: nhập `N21_THU`, và `2001230999` nếu đã thử nhập Excel ở mục 6.6.
2. Nếu đã chụp mặt cho `N21_THU`: tắt hệ thống, rồi xoá `CameraAI_N21/dataset/N21_THU/` và `CameraAI_N21/embeddings/N21_THU.npy`.
3. Xóa các ca thử bằng nút **Xóa** ở **Quản lý thi → Danh sách ca thi** (mục 4). Lịch sử quẹt thẻ của các ca này vẫn nằm trong CSDL; muốn trở về bản sạch hoàn toàn thì chép lại `n21.db` đã cất lúc đầu, khi hệ thống đang tắt.

### 6.9 Kiểm thử tự động và đo số liệu

Chạy toàn bộ kiểm thử tự động:

```powershell
cd NodeRED_N21
npm test
```

Kết quả đúng là dòng `KET QUA: tat ca kiem thu deu dat`. Lệnh chạy 43 kiểm thử Node.js, 13 của camera và 4 của công cụ đo.

Đo thời gian phản hồi (tuỳ chọn):

- Để lệnh dưới đây chạy trong lúc quẹt thẻ.
- Bấm `Ctrl + C` để dừng. Công cụ in bảng thống kê và lưu CSV vào `NodeRED_N21/kiem_thu/ket_qua_do/`.

```powershell
cd NodeRED_N21
..\CameraAI_N21\.venv\Scripts\python.exe kiem_thu\do_thoi_gian.py
```

Đo tỷ lệ xác minh đúng: Nam đứng trước webcam và thêm tham số `--nguoi N21_01 --chup N21_01 --so-lan 10`. Không cần quẹt thẻ.

Thử Node-RED khi chưa mở Wokwi: chạy `kiem_thu\gia_lap_esp32.py`, công cụ này đóng vai ESP32 gửi mã thẻ. Công cụ chỉ để kiểm tra; ảnh minh chứng phải chụp từ Wokwi.

```powershell
cd NodeRED_N21\kiem_thu
..\..\CameraAI_N21\.venv\Scripts\python.exe gia_lap_esp32.py --cho 15 01:02:03:04 AA:BB:CC:DD
```

## 7. Xem và gửi bản tin MQTT

Dùng HiveMQ Web Client: https://www.hivemq.com/demos/websocket-client/

1. Kết nối: Host `broker.hivemq.com`, Port `8884`, bật **SSL**.
2. **Subscribe** `n21/#` để thấy mọi bản tin của hệ thống.
3. **Publish** lệnh lên `n21/gate01/cmd`, QoS 1, **không bật Retain**.

| Topic | Hướng | Nội dung mẫu |
|---|---|---|
| `n21/gate01/rfid` | ESP32 → Node-RED | `{"uid":"01:02:03:04","ma_yc":39761}` |
| `n21/gate01/cmd` | Node-RED, giám thị → ESP32 | Trả lời lần quẹt: `open`, `deny` hoặc `wait`, kèm `ma_yc`. Lệnh giám thị: `{"act":"open"}`, `{"act":"den","mask":85}` (mask từ 0 đến 127) |
| `n21/gate01/state` | ESP32 → Node-RED, giữ lại | `{"trang_thai":"CHO","cong_mo":false,"den":7}` |
| `n21/gate01/status`, `n21/cam01/status` | Thiết bị → Node-RED, giữ lại | `online` / `offline` |
| `n21/cam01/capture` | Node-RED → camera | `{"ma_yc":"cam-...","mssv":"N21_01"}` |
| `n21/cam01/photo` | Camera → Node-RED | `{"mssv":"N21_01","co_mat":true,"khop":true,"diem":0.714,...}` |

`den` là mặt nạ 8 bit của 74HC595, bit n ứng với chân Qn:

- `7` = WIFI + MQTT + CHO.
- `147` = WIFI + MQTT + MO + relay.

Đặc tả đầy đủ: [Dac_ta_MQTT_topic_payload.md](BaoCaoVaSlide/Dac_ta_MQTT_topic_payload.md).

## 8. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Script báo `Cong 1880 dang bi chiem` | Node-RED đang chạy ở chỗ khác, ví dụ một cửa sổ `npm start` cũ. Tắt nó, hoặc chạy `tat_he_thong.bat`, rồi chạy lại |
| PowerShell không cho chạy tệp `.ps1` | Dùng tệp `.bat`, vì tệp này đã kèm `-ExecutionPolicy Bypass` |
| Quên tài khoản Dashboard | Xem mục `dashboard` trong `NodeRED_N21/bi_mat.json` |
| `gate01` offline, Serial không có `MQTT OK` | Kiểm tra Internet. Firmware tự thử lại mỗi 5 giây; vẫn không được thì khởi động lại mô phỏng. Broker công cộng đôi khi chậm |
| Wokwi trong VS Code báo hết license | `F1` → **Wokwi: Request a New License** |
| `cam01` offline, hoặc quẹt thẻ toàn ra `LOI CAMERA` | Ứng dụng khác (Zoom, Teams, Camera) đang giữ webcam. Đóng ứng dụng đó; camera tự mở lại. Xem cửa sổ N21 - Camera, hoặc thử `-Camera 1` |
| Đúng người mà vẫn `KHONG THAY MAT` hoặc `SAI NGUOI` | Bảo đảm đủ sáng, nhìn thẳng, chỉ một người trong khung. Nếu vẫn sai thì chụp lại mẫu khuôn mặt |
| Thẻ đã đăng ký mà vẫn `SAI_CA` | Có thể chưa tới 30 phút trước giờ bắt đầu, ca đã kết thúc, hoặc ca ở ngày khác. Kiểm tra cả đồng hồ máy |
| `CHUA CO MAU MAT` | Sinh viên chưa đăng ký khuôn mặt (mục 6.3) |
| Telegram không nhận tin | Kiểm tra đã chạy `cai_telegram.bat`, đã bấm Start với bot, và đã chạy lại hệ thống sau khi cài. Tin đầu ca và cuối ca chỉ gửi cho ca ở phòng A104. Tin bắt đầu ca chỉ gửi trong 2 phút đầu ca |
| Thẻ NFC Tag không nhận | Wokwi chỉ đọc 4 byte, nên gán mã `04:11:22:33` |
| Serial có vài dòng `[E]` lúc khởi động | Vô hại: ESP32Servo gắn chân 13 hai lần, và `noTone` được gọi khi còi đang im |
| Quẹt thẻ mà không có phản hồi | Cổng đang mở hoặc đang báo lỗi. Chờ đèn CHO sáng lại rồi quẹt |
| Nhập Excel báo `Thiếu thư viện exceljs` | Tắt hệ thống, chạy `npm install` trong `NodeRED_N21`, rồi chạy lại |
| Nhập Excel báo `Không phải tệp Excel .xlsx` | Mở tệp bằng Excel, lưu lại dạng "Excel Workbook (*.xlsx)" |

## 9. Thư mục và tài liệu khác

| Đường dẫn | Nội dung |
|---|---|
| `chay_he_thong.bat`, `tat_he_thong.bat`, `giu_chay.ps1` | Chạy, tắt và giữ hệ thống luôn chạy |
| `cai_telegram.bat` | Cài token Telegram |
| `NodeRED_N21/` | Node-RED: `flows.json`, `settings.js`, `lib/` (luật camera, lịch thi, tự động hoá, nhập Excel), `kiem_thu/`, CSDL `n21.db` |
| `NodeRED_N21/bao_cao_ca/`, `NodeRED_N21/sao_luu_csdl/` | Báo cáo CSV cuối ca và bản sao lưu CSDL, sinh ra khi chạy |
| `CameraAI_N21/` | Camera AI: `camera_ao.py`, mô hình trong `models/`, mẫu mặt trong `dataset/` và `embeddings/` |
| `Wokwi_N21_VSCode/` | Firmware v7 (`src/main.cpp`, `include/config.h`), mạch `diagram.json`, các bản firmware cũ trong `phien_ban/` |
| `BaoCaoVaSlide/` | Báo cáo Word, slide, kịch bản demo, đặc tả MQTT |
| `SoDo/` | Sơ đồ kiến trúc, sơ đồ ghép chân, mạch Wokwi, máy trạng thái |
| `MinhChung/` | Ảnh, log kiểm thử, video demo |

Tài liệu chi tiết:

- [Kich_ban_demo_N21.md](BaoCaoVaSlide/Kich_ban_demo_N21.md): kịch bản quay video demo, bảng kết quả T01–T15 và V1–V9, cách đo số liệu.
- [Dac_ta_MQTT_topic_payload.md](BaoCaoVaSlide/Dac_ta_MQTT_topic_payload.md): topic, payload và mã kết quả.
- [FIRMWARE.md](Wokwi_N21_VSCode/FIRMWARE.md): các phiên bản firmware, bản đồ hàm, chân GPIO, cách kết nối Wi-Fi.

Không đưa lên GitHub các thư mục và tệp sau:

- `NodeRED_N21/bi_mat.json`;
- `NodeRED_N21/anh_chup/`;
- `CameraAI_N21/dataset/`;
- `CameraAI_N21/embeddings/`.
