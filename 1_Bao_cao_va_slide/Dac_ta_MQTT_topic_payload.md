# Đặc tả topic và payload MQTT: nhóm N21

Bản rà soát ngày 04/12/2026, áp dụng cho firmware **v7**, Node-RED và camera AI hiện tại.

Broker: `broker.hivemq.com:1883` (MQTT/TCP). Thử bằng trình duyệt: cổng `8884`, SSL.

## 1. Quy tắc chung

| Quy tắc | Nội dung |
|---|---|
| Tên topic | `n21/<thiết bị>/<loại>`, chữ thường. Thiết bị: `gate01` (cổng ESP32), `cam01` (camera AI). Thêm cổng mới thì chỉ đổi phần thiết bị (`gate02`…). Node-RED đã nghe `n21/+/rfid` và `n21/+/status` |
| Hướng | ↑ thiết bị → Node-RED (sự kiện, trạng thái). ↓ Node-RED → thiết bị (lệnh) |
| Kiểu payload | JSON UTF-8. Riêng `status` là chữ `online` / `offline`, vì đó là bản tin LWT broker tự gửi |
| Tên trường | Tiếng Việt không dấu, viết thường, nối bằng `_` (`ma_yc`, `trang_thai`, `cong_mo`, `ket_qua`). Giữ vài tên ngắn quen thuộc: `uid`, `act`, `d1`, `d2`, `bip`, `mask` |
| Giữ lại (retained) | Chỉ trạng thái hiện tại: `status` (cả hai thiết bị) và `gate01/state`. **Lệnh không bao giờ giữ lại**, để thiết bị kết nối lại không chạy lại lệnh cũ |
| QoS | Node-RED và camera gửi QoS 1. ESP32 đăng ký `cmd` với QoS 1. ESP32 gửi QoS 0, vì PubSubClient không gửi được QoS 1; bù lại bằng `ma_yc` và thời gian chờ 5 s |
| Ghép yêu cầu – trả lời | Trường `ma_yc`: mỗi lần quẹt thẻ có một `ma_yc` mới (đếm tăng, bắt đầu ngẫu nhiên). Lệnh trả lời phải mang đúng `ma_yc`, nếu không cổng bỏ qua |
| Chữ hiện trên LCD | `d1`, `d2`: không dấu, chữ hoa, tối đa 16 ký tự. Dòng 1 khi mở cổng chỉ hiện 12 ký tự, vì 3 ô cuối dùng cho đồng hồ đếm ngược |
| Kiểm tra đầu vào | Cổng đọc JSON bằng ArduinoJson. JSON lỗi, `act` lạ, `mask` ngoài 0–127 thì bỏ qua và in lý do. `bip` bị chặn ≤ 10, `them_ms` ≤ 15 000 (broker công cộng, ai cũng gửi được) |

## 2. Bảng topic đang dùng

| Topic | Hướng | Bên gửi → bên nhận | QoS / giữ lại | Khi nào |
|---|---|---|---|---|
| `n21/gate01/rfid` | ↑ | ESP32 → Node-RED | 0 / không | Mỗi lần quẹt thẻ. Hoặc khi cổng tự xử lý ở chế độ dự phòng |
| `n21/gate01/cmd` | ↓ | Node-RED → ESP32 | 1 / không | Trả lời lần quẹt (`open`/`deny`/`wait`), mở từ xa, thử đèn |
| `n21/gate01/state` | ↑ | ESP32 → Node-RED | 0 / **có** | Khi trạng thái hoặc đèn 74HC595 đổi, và ngay sau khi kết nối MQTT |
| `n21/gate01/status` | ↑ | ESP32 (LWT) → Node-RED | LWT QoS 1 / **có** | `online` khi kết nối. Broker tự gửi `offline` khi mất kết nối |
| `n21/cam01/capture` | ↓ | Node-RED → camera | 1 / không | Sau khi thẻ qua luật R1, R2, R4 và luật phòng |
| `n21/cam01/photo` | ↑ | camera → Node-RED | 1 / không | Có kết quả xác minh 1:1 (camera tìm mặt tối đa 4 s) |
| `n21/cam01/auto` | ↓ | Node-RED → camera | 1 / không | Trang Đăng ký khuôn mặt: xem trước, chụp 20 ảnh, dừng. Thêm `ping` mỗi 5 s |
| `n21/cam01/enroll_status` | ↑ | camera → Node-RED | 1 / không | Tiến độ đăng ký khuôn mặt |
| `n21/cam01/auto_status` | ↑ | camera → Node-RED | 1 / không | Camera còn sống, có khung hình, danh sách mẫu mặt (khoảng 3 s một lần) |
| `n21/cam01/status` | ↑ | camera (LWT) → Node-RED | 1 / **có** | `online` / `offline` |

## 3. Payload chi tiết

### 3.1 `n21/gate01/rfid` (↑)

Quẹt thẻ bình thường:

```json
{"uid":"01:02:03:04","ma_yc":39761}
```

`uid` là các byte HEX chữ hoa nối bằng `:`. Thẻ NFC 7 byte trên Wokwi chỉ đọc được 4 byte, ví dụ `04:11:22:33`.

Chế độ dự phòng (Node-RED không trả lời sau 5 s, hoặc chưa có MQTT lúc quẹt). Cổng tự kết luận rồi báo lại khi có mạng, để Node-RED ghi log `DU_PHONG`:

```json
{"uid":"01:02:03:04","ket_qua":"CHUA_XAC_MINH_MAT","che_do":"DU_PHONG"}
```

`ket_qua` ∈ `THE_LA`, `SAI_CA`, `DA_DIEM_DANH`, `CHUA_XAC_MINH_MAT`. Chế độ dự phòng không bao giờ mở cổng.

### 3.2 `n21/gate01/cmd` (↓)

Lệnh trả lời lần quẹt thẻ có `ma_yc`. Cổng chỉ nhận khi đang `CHO_DUYET` và `ma_yc` khớp.

| `act` | Trường thêm | Cổng làm gì | Ví dụ |
|---|---|---|---|
| `wait` | `d1`, `d2`, `them_ms` (≤ 15 000) | Gia hạn chờ, hiện chữ lên LCD | `{"act":"wait","ma_yc":39761,"d1":"NHIN VAO CAMERA","d2":"Dang xac minh..","them_ms":12000}` |
| `open` | `d1`, `d2` | Mở cổng 10 s, relay nhả khoá từ | `{"act":"open","d1":"MOI VAO","d2":"DANG HOAI NAM","ma_yc":39761}` |
| `deny` | `d1`, `d2`, `bip` (≤ 10) | Báo lỗi, bíp `bip` lần | `{"act":"deny","d1":"SAI CA THI!","d2":"Ca 2 luc 03:25","bip":3,"ma_yc":39760}` |

Lệnh của giám thị hoặc ứng dụng không có `ma_yc`:

| `act` | Trường thêm | Cổng làm gì | Ví dụ |
|---|---|---|---|
| `open` | `d1`, `d2` (tuỳ chọn) | Mở từ xa, chỉ khi cổng đang `CHO`; đang bận thì bỏ qua. Không tính điểm danh | `{"act":"open","d1":"MOI VAO","d2":"MO TU XA"}` |
| `den` | `mask` 0–127 | Hiện mặt nạ lên 7 đèn Q0–Q6 trong 5 s (giống lệnh `set` của slide). Relay vẫn theo trạng thái cổng | `{"act":"den","mask":85}` |

### 3.3 `n21/gate01/state` (↑, giữ lại)

```json
{"trang_thai":"MO_CONG","cong_mo":true,"den":147}
```

- `trang_thai` ∈ `CHO`, `CHO_DUYET`, `MO_CONG`, `BAO_LOI`.
- `cong_mo` = `true` khi đang `MO_CONG`.
- `den`: mặt nạ 8 bit đang ghi ra 74HC595 (bit n = Qn).

| Q0 | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 |
|---|---|---|---|---|---|---|---|
| WIFI | MQTT | CHO | DUYET | MO | LOI | DU PHONG | relay khoá từ |

Ví dụ: `7` = WIFI + MQTT + CHO. `147` = WIFI + MQTT + MO + relay.

Trang Giám sát cổng đọc `state` và `status` để hiện "Cổng đang chờ quẹt thẻ / Đang kiểm tra thẻ + khuôn mặt / Cổng đang mở / Cổng đang báo lỗi". Khi `status` là `offline`, trang hiện "Cổng chưa kết nối (gate01 offline)" và không dùng `state` cũ.

### 3.4 `n21/gate01/status` và `n21/cam01/status` (↑, giữ lại)

Payload là chữ `online` hoặc `offline`. Thiết bị đặt LWT `offline` lúc kết nối, rồi tự gửi `online`.

Node-RED ghi mỗi lần đổi vào bảng `trang_thai_thiet_bi`. Chuyển sang `offline` thì gửi cảnh báo "MAT KET NOI".

### 3.5 Camera

| Topic | Payload |
|---|---|
| `cam01/capture` ↓ | `{"ma_yc":"cam-1764263400123","mssv":"N21_01"}` |
| `cam01/photo` ↑ | `{"ma_yc":"cam-…","mssv":"N21_01","co_mat":true,"khop":true,"diem":0.714,"giong_nhat":null,"anh":"20261128_000512_N21_01.jpg"}`. Thêm `loi` khi chưa có mẫu mặt hoặc camera đang bận |
| `cam01/auto` ↓ | `{"act":"enroll_preview_start","session":"<uuid>"}`, `{"act":"enroll_capture","session":"…","request":"<uuid>","mssv":"N21_01"}`, `{"act":"enroll_preview_stop","session":"…"}`, `{"act":"ping"}` |
| `cam01/enroll_status` ↑ | `{"session":"…","job":{"request":"…","mssv":"N21_01","count":12,"total":20,"state":"capturing","text":"…"}}` |
| `cam01/auto_status` ↑ | `{"version":3,"session":null,"models":["N21_01","N21_02","N21_03"],"frame_ok":true,"busy":false}` |

Ngưỡng khớp là cosine ≥ 0,363 (SFace).

Node-RED dùng `photo` như sau:

- `co_mat = false` → `KHONG_THAY_MAT`.
- `khop = false` → `SAI_NGUOI`.
- Quá 10 s không có `photo` → `CAMERA_LOI`.

## 4. Mã kết quả (`ket_qua`) ghi trong bảng `diem_danh`

| Mã | Ý nghĩa | Lệnh xuống cổng | Cảnh báo |
|---|---|---|---|
| `HOP_LE` | Đúng ca, đúng phòng, đúng giờ, mặt khớp | `open` | — |
| `MUON` | Trễ ≤ 15 phút, mặt khớp (R2) | `open` | — |
| `MO_TU_XA` | Giám thị bấm Mở cổng từ xa | `open` (không có `ma_yc`) | — |
| `THE_LA` | Thẻ không có trong CSDL | `deny` | có |
| `SAI_CA` | Không có ca đang mở cho sinh viên này (R1, R4) | `deny` | có |
| `SAI_PHONG` | Có ca nhưng ở phòng khác cổng này | `deny` | có |
| `QUA_MUON` | Trễ quá 15 phút (R2) | `deny` | có |
| `DA_DIEM_DANH` | Đã vào ca này rồi | `deny` (`bip` 1) | — |
| `CHUA_DANG_KY_MAT` | Sinh viên chưa có mẫu mặt | `deny` | có |
| `SAI_NGUOI` | Mặt không khớp chủ thẻ (nghi thi hộ) | `deny` | có |
| `KHONG_THAY_MAT` | Camera không thấy mặt | `deny` | có |
| `CAMERA_LOI` | Camera không trả lời | `deny` | có |
| `DU_PHONG` | Cổng tự xử lý khi mất Node-RED; mã của cổng ghi ở `ghi_chu` | (không gửi) | — |

`CHO_CAMERA` là bước trung gian: Node-RED gửi `wait` và `capture`, chưa ghi log.

## 5. Kết quả rà soát và những gì đã sửa

| # | Phát hiện | Xử lý |
|---|---|---|
| 1 | Cổng có 2 loại lệnh trên cùng `cmd`: trả lời lần quẹt và lệnh giám thị | Giữ một topic `cmd`, phân biệt bằng có/không có `ma_yc`. Firmware chia thành 2 hàm `xuLyLenhQuetThe()` và `xuLyLenhGiamThi()` (v7) |
| 2 | Lệnh nhận diện 1:N cũ `face_session / face_open / face_deny / face_stop / face_ping` và topic `n21/gate01/ack` không còn dùng từ khi bắt buộc thẻ + mặt (21/11) | **Đã bỏ khỏi firmware v7.** Node-RED không gửi `face_ping` khi `moCongBangMat = false`. Thư viện vẫn giữ mã 1:N để chạy test cũ |
| 3 | `state` không giữ lại: Dashboard mở sau khi cổng đã chạy thì không biết trạng thái | **Đã sửa (v7)**: `state` giữ lại, thêm `den` |
| 4 | Dashboard không đọc `gate01/state` | **Đã sửa**: trang Giám sát cổng hiện trạng thái cổng (đọc `status` + `state`) |
| 5 | `status` là chữ, các topic khác là JSON | Giữ nguyên, vì LWT phải là một payload cố định. Ghi rõ trong quy tắc chung |
| 6 | Payload `rfid` của v3 có `ket_qua` (thiết bị tự quyết) | Chỉ còn dùng ở chế độ dự phòng, có thêm `che_do: "DU_PHONG"` để Node-RED phân biệt |
| 7 | `cam01/enroll` ↓ và `cam01/enrolled` ↑ (cách đăng ký mặt của W5–6) | **Không còn dùng.** Node "Lệnh chụp dataset" không có dây vào; trang Đăng ký khuôn mặt dùng `auto` + `enroll_status`. Camera vẫn hỗ trợ để không phá bản cũ. Có thể xoá ở bản sau |
| 8 | `cam01/recognized` ↑ (nhận diện 1:N tự mở cổng, thêm ngày 23/10) | **Không còn dùng** (camera không được bật phiên 1:N). Giữ trong mã cho test cũ |
| 9 | Camera dùng nhiều topic lệnh (`capture`, `auto`), cổng dùng một `cmd` + `act`. Các trường do bản 23/10 thêm (`session`, `request`, `frame_ok`…) là tiếng Anh | Ghi nhận, chưa đổi, để không phải chạy lại toàn bộ kiểm thử camera. Hướng gộp ở bản sau: một topic `n21/cam01/cmd` với `act` = `capture`, `enroll_*`, `ping` |

## 6. Topic đã bỏ hoặc không còn dùng

| Topic / lệnh | Có từ | Trạng thái |
|---|---|---|
| `n21/gate01/ir` | thiết kế W1 | Chưa bao giờ làm: PIR xử lý ngay trên ESP32 |
| `n21/gate01/ack` | v5 (23/10) | Bỏ ở v7 |
| `cmd` với `act` = `face_*` | v5 (23/10) | Bỏ ở v7 |
| `n21/cam01/recognized` | 23/10 | Không dùng từ 21/11 |
| `n21/cam01/enroll`, `n21/cam01/enrolled` | W5–6 | Không dùng từ 23/10 |
