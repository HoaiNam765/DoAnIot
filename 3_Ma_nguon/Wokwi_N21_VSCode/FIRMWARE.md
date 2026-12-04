# Firmware cổng thi N21: nhóm đã làm gì

Đề tài #18 "Điểm danh/cổng thi RFID + Camera AI", nhóm N21. ESP32 chạy mô phỏng trên Wokwi.

ESP32 **chỉ đọc thẻ và thực thi lệnh**. Node-RED quyết định mở hay từ chối, sau khi:

- tra SQLite;
- áp các luật đúng ca, đến muộn, đúng phòng;
- xác minh khuôn mặt bằng camera AI.

Cổng chỉ mở khi **thẻ hợp lệ và khuôn mặt khớp chủ thẻ**.

| Mục | Nội dung |
|---|---|
| Phiên bản hiện tại | **v7**, 04/12/2026 |
| Mã nguồn | `include/config.h` (cấu hình) + `src/main.cpp` (logic) |
| Bản một file cho Wokwi web | `phien_ban/v7_74hc595_relay.ino` (đã gộp `config.h`) |
| Mạch | `diagram.json` (28 linh kiện, 62 dây) |
| Sơ đồ ghép chân | `Nop_cuoi_N21/hinh/so_do_ghep_chan_esp32.png` |
| Topic và payload MQTT | `Nop_cuoi_N21/Dac_ta_MQTT_topic_payload.md` |
| Build | PlatformIO, nền pioarduino (Arduino-ESP32 3.3.12). RAM 15,1% (49 336 B), Flash 75,7% (992 870 B) |
| Thư viện | MFRC522, LiquidCrystal I2C, ESP32Servo, PubSubClient, ArduinoJson 7 |

## 1. Các phiên bản

Mỗi phiên bản có một bản một file trong `phien_ban/`. PlatformIO chỉ biên dịch `src/`.

| Bản | Ngày | File | Thay đổi chính | Đã chạy thử |
|---|---|---|---|---|
| v1 | W3, trước 25/09 | `v1_delay.ino` (gốc ở `Wokwi_N21/sketch.ino`) | Quẹt thẻ, tra mảng trong máy, mở servo hoặc báo lỗi. Dùng `delay()` | Nhóm chạy trên Wokwi web. Cổng "đứng" khi đang mở, không đọc được thẻ |
| v2 | 25/09 (W3) | `v2_may_trang_thai.ino` | Máy trạng thái không chặn `CHO / MO_CONG / BAO_LOI`, tính giờ bằng `millis()`. PIR rút ngắn thời gian mở | Nhóm test đạt 7/7 ca |
| v3 | 02/10 (W4) | `v3_wifi_mqtt.ino` | Wi-Fi `Wokwi-GUEST` + MQTT HiveMQ. ↑ `rfid` (mã thẻ + kết quả), ↑ `status` online/offline (LWT), ↓ `cmd` `{"act":"open"}` | Nhóm chạy bằng VS Code: uplink, downlink, LWT đều đạt (ảnh `Anh_Tuan4/`) |
| v4 | 09/10 (W5–6) | `v4_nodered_quyet_dinh.ino` | Node-RED quyết định. Thêm trạng thái `CHO_DUYET`. ↑ `rfid {uid, ma_yc}`, ↓ `cmd` `open / deny / wait`. Chờ 5 s không có lệnh thì tự xử lý theo danh sách trong máy | Kiểm bằng trình giả lập ESP32 (`NodeRED_N21/kiem_thu/gia_lap_esp32.py`) |
| v5 | 23/10 | `v5_camera_theo_ca.ino` | Thêm chế độ nhận diện 1:N theo ca (camera tự mở cổng): lệnh `face_session / face_open / face_deny / face_stop / face_ping` và topic ↑ `ack` | Kiểm bằng test tự động của Node-RED và camera |
| v6 | 21/11, sửa 25/11 | `v6_bat_buoc_the_mat.ino` | **Bắt buộc thẻ + khuôn mặt.** Mất Node-RED thì không mở mà báo `MAT KET NOI`, gửi `CHUA_XAC_MINH_MAT`. Ngày 25/11 sửa theo slide: tách `config.h`, đọc lệnh bằng ArduinoJson, đăng ký `cmd` QoS 1, thêm ↑ `state` | 27/11: chạy trên Wokwi web ở chế độ mất mạng. 27–28/11: chạy toàn trình T01–T14 đạt |
| **v7** | **04/12** | `v7_74hc595_relay.ino` | Bổ sung phần cứng theo slide: **74HC595** + 7 đèn trạng thái, **module relay** điều khiển khoá từ. Tách `ketNoiWiFi()` / `ketNoiMQTT()`. Chia `khiNhanTin()` theo loại lệnh. Thêm lệnh thử đèn `den`. `state` có thêm mặt nạ đèn và được giữ lại (retained). Bỏ lệnh 1:N cũ (`face_*`, topic `ack`) | 04/12: chạy trên Wokwi web, đạt (mục 8) |

Vì sao v7 bỏ `face_*` và `ack`: từ v6, cổng không còn mở chỉ bằng khuôn mặt. Node-RED cũng đã tắt chế độ 1:N (`moCongBangMat = false`), nên các lệnh này không còn ai gửi.

## 2. Bản đồ hàm theo slide "ESP32 + 74HC595 + MQTT"

Số dòng tính theo `src/main.cpp` của v7.

| Phần trong slide | Hàm trong N21 | Vị trí | Việc làm |
|---|---|---|---|
| ① `config.h` | (cả tệp) | `include/config.h` | Wi-Fi, broker, topic, chân GPIO, ý nghĩa Q0–Q7, thông số thời gian |
| ② Hàm ngõ ra | `ghiShift()` | main.cpp:89 | Hạ STCP, `shiftOut` 8 bit (MSBFIRST), nâng STCP: Q0–Q7 đổi cùng lúc |
| | `matNaTrangThai()`, `matNaRa()` | :96, :111 | Tính mặt nạ đèn theo Wi-Fi, MQTT, trạng thái, dự phòng. Bit 7 là relay |
| | `capNhatNgoRa()`, `guiTrangThai()` | :132, :120 | Mặt nạ đổi thì ghi 74HC595 và báo lên `state` |
| | `hienThi()`, `vaoCho()`, `vaoChoDuyet()`, `vaoMoCong()`, `vaoBaoLoi()` | :156, :352–384 | LCD, servo, LED xanh/đỏ, còi khi vào từng trạng thái |
| ③ `connectWifi` | `ketNoiWiFi()`, `coWiFi()` | :295, :304 | Xem mục 5 |
| ④ `connectMqtt` | `ketNoiMQTT()`, `giuKetNoi()` | :318, :340 | Kết nối broker, đặt LWT, đăng ký `cmd` QoS 1, thử lại mỗi 5 s |
| ⑤ `setup` | `setup()` | :491 | Khởi tạo chân, 74HC595 = 0, RC522, LCD, servo, gắn callback, gọi `ketNoiWiFi()` |
| ⑥ `loop` | `loop()` | :524 | `giuKetNoi()` → máy trạng thái → `capNhatNgoRa()` → `delay(10)`. Không có chờ dài |
| ⑦ `handleMqtt` | `khiNhanTin()` | :271 | Đọc JSON bằng ArduinoJson. Lỗi cú pháp thì bỏ qua |
| | `xuLyLenhQuetThe()` | :221 | Lệnh có `ma_yc`: `open / deny / wait`, chỉ nhận khi đang `CHO_DUYET` và đúng mã |
| | `xuLyLenhGiamThi()` | :245 | Lệnh không có `ma_yc`: `open` (mở từ xa), `den` (thử đèn) |

Các hàm khác:

- `xuLyCho()`, `xuLyChoDuyet()`, `xuLyMoCong()`, `xuLyBaoLoi()` (:411–488): chạy mỗi vòng `loop()` trong từng trạng thái.
- `xuLyDuPhong()` (:388): xử lý khi không có Node-RED.
- `guiMaThe()`, `guiKetQuaDuPhong()` (:202, :212): gửi lên `rfid`.

## 3. Máy trạng thái

| Trạng thái | Vào bằng | Trong trạng thái | Ra khi |
|---|---|---|---|
| `CHO` | `vaoCho()`: servo 0°, tắt LED, LCD `N21 - CONG THI / Moi quet the...` | Đọc thẻ. Có MQTT thì gửi `rfid`, không có thì sang dự phòng | Quẹt thẻ, hoặc lệnh mở từ xa |
| `CHO_DUYET` | `vaoChoDuyet()`: LCD `DANG KIEM TRA...` | Chờ lệnh có đúng `ma_yc`. Lệnh `wait` gia hạn tối đa 15 s | `open` → `MO_CONG`. `deny` → `BAO_LOI`. Quá 5 s (hoặc hết gia hạn) → dự phòng |
| `MO_CONG` | `vaoMoCong()`: servo 90°, LED xanh, bíp ngắn, relay nhả khoá từ | Đếm ngược trên LCD. PIR thấy người thì còn 1 s | Hết 10 s, hoặc 1 s sau khi PIR báo |
| `BAO_LOI` | `vaoBaoLoi()`: LCD lý do | Bíp `bip` lần (tối đa 10), giữ LED đỏ 1,5 s | Bíp xong → `CHO` |

Chế độ dự phòng (không có MQTT, hoặc Node-RED không trả lời) **không bao giờ mở cổng**, vì không xác minh được khuôn mặt. Cổng vẫn báo thẻ lạ, sai ca, đã điểm danh theo danh sách trong máy. Thẻ hợp lệ thì báo `MAT KET NOI / Goi giam thi`.

## 4. Chân GPIO

| Linh kiện | Chân ESP32 | Nguồn |
|---|---|---|
| RC522 (SPI) | SDA/SS 5, SCK 18, MOSI 23, MISO 19, RST 27 | 3V3 |
| LCD 1602 I2C (0x27) | SDA 21, SCL 22 | 5V |
| Servo | PWM 13 | 5V |
| PIR | OUT 34 (chỉ vào) | 5V |
| LED xanh / đỏ | 25 / 26, qua R 220 Ω | — |
| Còi | 14 | — |
| **74HC595** (v7) | DS 32, SHCP 33, STCP 4. OE → GND, MR → 3V3. Q0–Q6 → 7 LED trạng thái, mỗi LED qua R 220 Ω | 3V3 |
| **Module relay** (v7) | IN ← Q7 của 74HC595. COM → 5V, NO → khoá từ (LED tím + R 220 Ω trên Wokwi) | 5V |

Slide của môn dùng GPIO 12/13/14 cho 74HC595. N21 dùng 32/33/4 vì:

- 13 đã dùng cho servo;
- 14 đã dùng cho còi;
- 12 là chân strapping, mức điện lúc khởi động có thể làm ESP32 không boot.

Đổi chân thì phải sửa cả `config.h`, `diagram.json`, sơ đồ ghép chân và bản một file trong `phien_ban/`.

Ý nghĩa ngõ ra 74HC595 (bit n của mặt nạ = Qn):

| Q0 | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 |
|---|---|---|---|---|---|---|---|
| WIFI | MQTT | CHO | DUYET | MO | LOI | DU PHONG | relay khoá từ |

Ví dụ mặt nạ, lấy từ log chạy ngày 04/12:

- `7` = WIFI + MQTT + CHO.
- `11` = WIFI + MQTT + DUYET.
- `147` = WIFI + MQTT + MO + relay.
- `35` = WIFI + MQTT + LOI.
- `99` = WIFI + MQTT + LOI + DU PHONG.
- `71` = WIFI + MQTT + CHO + DU PHONG.

## 5. Cách firmware kết nối Wi-Fi và MQTT

1. `setup()` gọi `ketNoiWiFi()`. Hàm này bật chế độ Station (`WiFi.mode(WIFI_STA)`) rồi gọi `WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_KENH)` với các giá trị:
   - SSID `Wokwi-GUEST`;
   - không mật khẩu;
   - kênh 6, để Wokwi nối nhanh hơn.

   Hàm **không đứng chờ**: `setup()` chạy tiếp và cổng vào `CHO` ngay.
2. Mỗi vòng `loop()`, `giuKetNoi()` gọi `coWiFi()`:
   - Chưa có Wi-Fi: bỏ qua phần MQTT, cổng vẫn đọc thẻ ở chế độ dự phòng.
   - Vừa có Wi-Fi: in `Wi-Fi OK, IP: ...` một lần.
   - Rớt Wi-Fi: lõi ESP32 tự nối lại, firmware không cần gọi lại `begin`.
3. Có Wi-Fi mà chưa có MQTT thì cứ 5 s gọi `ketNoiMQTT()` một lần. Mỗi lần thử tối đa 3 s (`setSocketTimeout(3)`). Hàm này:
   - đặt client ID ngẫu nhiên `n21-gate01-xxxxxx`;
   - đặt LWT: broker tự đăng `offline` (giữ lại) lên `n21/gate01/status` khi cổng mất kết nối;
   - kết nối xong thì đăng `online` (giữ lại), đăng ký `n21/gate01/cmd` với QoS 1, và báo `state` ngay.
4. Đang kết nối thì `mqtt.loop()` chạy mỗi vòng để nhận lệnh và giữ keepalive (15 s).
5. Đèn Q0 (WIFI) và Q1 (MQTT) trên 74HC595 cho thấy tình trạng mạng mà không cần mở Serial.

Chạy trên mạch thật: sửa `WIFI_SSID`, `WIFI_PASS` và đặt `WIFI_KENH = 0` trong `config.h`. Bản free của Wokwi chỉ ra được Internet, không vào được máy chủ trong mạng nội bộ. Vì vậy cổng và Node-RED cùng nói chuyện qua broker công cộng `broker.hivemq.com:1883`.

## 6. Topic MQTT của cổng (tóm tắt)

| Topic | Hướng | QoS / giữ lại | Payload |
|---|---|---|---|
| `n21/gate01/rfid` | ↑ | 0 / không | `{"uid":"01:02:03:04","ma_yc":39761}`. Dự phòng: `{"uid","ket_qua","che_do":"DU_PHONG"}` |
| `n21/gate01/status` | ↑ | LWT QoS 1, `online` QoS 0 / có | `online` / `offline` (chữ, không phải JSON) |
| `n21/gate01/state` | ↑ | 0 / có | `{"trang_thai":"CHO","cong_mo":false,"den":7}` |
| `n21/gate01/cmd` | ↓ | đăng ký 1 | `{"act":"open\|deny\|wait","ma_yc":N,"d1","d2","bip","them_ms"}` hoặc `{"act":"open"}`, `{"act":"den","mask":0–127}` |

Bản đầy đủ (cả camera, quy tắc đặt tên, ví dụ, mã kết quả): `Nop_cuoi_N21/Dac_ta_MQTT_topic_payload.md`.

## 7. Build và chạy

VS Code + PlatformIO + Wokwi for VS Code:

```powershell
& "$env:USERPROFILE\.platformio\penv\Scripts\pio.exe" run -d C:\IOT\Project\Wokwi_N21_VSCode
```

Mở thư mục `Wokwi_N21_VSCode` làm workspace, rồi `F1` → **Wokwi: Start Simulator**.

Wokwi web:

1. Dán `phien_ban/v7_74hc595_relay.ino` vào `sketch.ino`.
2. Dán `diagram.json`.
3. Thêm 5 thư viện: MFRC522, LiquidCrystal I2C, ESP32Servo, PubSubClient, ArduinoJson.

Lệnh thử bằng HiveMQ Web Client (`broker.hivemq.com`, cổng 8884, SSL), publish lên `n21/gate01/cmd`:

- `{"act":"open"}`: mở từ xa. Đèn MO và relay sáng trong 10 s.
- `{"act":"den","mask":85}`: đèn Q0, Q2, Q4, Q6 sáng 5 s rồi trả về đèn trạng thái.
- `{"act":"den","mask":300}`: bị từ chối, Serial in `mask phai tu 0 den 127, bo qua`.

## 8. Kết quả chạy v7 trên Wokwi web (04/12/2026)

Minh chứng nằm ở `Nop_cuoi_N21/minh_chung/04-12_Firmware_v7_74HC595_relay/`, gồm 10 ảnh và log Serial, log MQTT của hai lượt chạy.

Lượt 1 (00:22–00:36) chạy với Node-RED thật, ảnh 1–7, `serial_log_v7.txt`, `mqtt_log_v7.txt`. Lúc này 7 LED trạng thái chưa có điện trở; điện trở được thêm ngay sau lượt này.

| # | Thao tác | Kết quả | Đạt |
|---|---|---|---|
| 1 | Khởi động | Serial: `Wi-Fi OK`, `MQTT OK`, `Da dang ky nhan lenh (QoS 1)`. `status` = `online`, `state` `den` = 7 (WIFI, MQTT, CHO) | ✔ |
| 2 | `{"act":"open"}` | `MO_CONG`, `den` = 147: đèn MO + relay, LED tím "KHOA TU" sáng. Sau 10 s về `CHO`, `den` = 7 | ✔ |
| 3 | `{"act":"den","mask":85}` | Q0, Q2, Q4, Q6 sáng. Sau 5 s về `den` = 7 | ✔ |
| 4 | `mask` = 300, chuỗi không phải JSON, `{"act":"abc"}` | Cả ba bị bỏ qua, có in lý do trên Serial. Cổng không đổi trạng thái | ✔ |
| 5 | Dừng mô phỏng | Broker đăng `offline` (LWT). Dashboard: "Cổng chưa kết nối (gate01 offline)" | ✔ |
| 6 | Không có mạng (cổng IoT của Wokwi lỗi) | Chỉ đèn CHO sáng, đèn WIFI và MQTT tắt | ✔ |
| 7 | Thẻ Red (thẻ lạ) | Node-RED `deny`. Đèn DUYET rồi LOI (`den` 11 → 35). LCD `THE KHONG HOP LE` | ✔ |
| 8 | Thẻ Yellow (sai ca) | `deny` `SAI CA THI! / Ca 2 luc 03:25` | ✔ |
| 9 | Tắt Node-RED, quẹt thẻ Blue | Sau 5 s vào dự phòng, gửi `CHUA_XAC_MINH_MAT`, **không mở**. Đèn DU PHONG sáng (`den` 99 → 71) | ✔ |
| 10 | Dashboard trang Giám sát cổng | "Cổng sẵn sàng" + "Cổng đang chờ quẹt thẻ" (đọc `status` + `state`) | ✔ |

Lượt 2 (00:57–01:02) dùng mạch đã có 7 điện trở (ảnh 8–10, `serial_log_v7_lan2.txt`, `mqtt_log_v7_lan2.txt`):

- Node-RED tắt.
- Công cụ thử `cong_cu_thu/may_thu.py tra_loi` đóng vai Node-RED, trả lời như sau khi mặt đã khớp.
- Camera không chạy.

| # | Thao tác | Kết quả | Đạt |
|---|---|---|---|
| 11 | Quẹt Blue, công cụ thử trả `wait` rồi `open` có `ma_yc` | LCD `NHIN VAO CAMERA` rồi `MOI VAO`. Đèn MO + relay + LED khoá từ sáng (`den` = 147). Bấm PIR thì đóng sau 1 s | ✔ |
| 12 | Quẹt Green, công cụ thử trả `deny` với `bip` = 99 | Firmware chặn còn 10 tiếng: `BAO_LOI` kéo dài 6,7 s (10 × 0,4 s + 1,5 s giữ đèn) thay vì khoảng 41 s | ✔ |
| 13 | Quẹt Blue khi công cụ thử chưa kịp kết nối | Sau 5 s vào dự phòng, không mở. Đèn DU PHONG giữ đến lần quẹt sau có trả lời (`den` 75 → 11) | ✔ |

Luồng thẻ + khuôn mặt với camera thật (T01–T14) đã chạy đạt ngày 27–28/11 trên v6. Ở v7, logic `open/deny/wait` giữ nguyên, chỉ chuyển sang hàm `xuLyLenhQuetThe()`; lượt 2 đã kiểm lại phần này với công cụ thử. Xem `Nop_cuoi_N21/Kich_ban_demo_N21.md`.
