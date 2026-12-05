/*
 * include/config.h - cau hinh firmware cong thi N21 (v7)
 * Tach cau hinh khoi logic theo cau truc mau "ESP32 + 74HC595 + MQTT" cua mon (phan 1: config.h).
 * Doi Wi-Fi, broker, tien to topic, chan GPIO hay thoi gian thi chi sua tep nay.
 * Doi chan GPIO thi phai sua ca diagram.json va so do ghep chan cho khop.
 */
#pragma once
#include <Arduino.h>

// ---------- Mạng (Wokwi) ----------
const char* const WIFI_SSID = "Wokwi-GUEST";        // Wi-Fi ảo của Wokwi, không mật khẩu
const char* const WIFI_PASS = "";
const int         WIFI_KENH = 6;                    // Wokwi: kênh 6 kết nối nhanh hơn; mạch thật đặt 0
const char* const MQTT_HOST = "broker.hivemq.com";  // broker MQTT công cộng
const int         MQTT_PORT = 1883;
const uint16_t    MQTT_BO_DEM = 512;                // bộ đệm PubSubClient: lệnh từ Node-RED có nội dung LCD

// ---------- Topic MQTT: n21/<thiết bị>/<loại> (muốn đổi tiền tố thì chỉ sửa TOPIC_GOC) ----------
#define TOPIC_GOC "n21/gate01"
const char* const TOPIC_RFID   = TOPIC_GOC "/rfid";     // ↑ sự kiện quẹt thẻ {"uid","ma_yc"}
const char* const TOPIC_STATUS = TOPIC_GOC "/status";   // ↑ online / offline (LWT, giữ lại)
const char* const TOPIC_STATE  = TOPIC_GOC "/state";    // ↑ trạng thái cổng + mặt nạ đèn, gửi mỗi khi đổi (giữ lại)
const char* const TOPIC_CMD    = TOPIC_GOC "/cmd";      // ↓ lệnh JSON từ Node-RED / giám thị (đăng ký QoS 1)

// ---------- Chân kết nối ----------
const int     RFID_SS   = 5;    // chân SDA của RC522; SPI dùng chân mặc định SCK 18, MISO 19, MOSI 23
const int     RFID_RST  = 27;
const int     SERVO_PIN = 13;
const int     LED_XANH  = 25;
const int     LED_DO    = 26;
const int     COI       = 14;
const int     PIR_PIN   = 34;   // cảm biến chuyển động (thay cho cảm biến IR)
const uint8_t LCD_DIA_CHI = 0x27;  // LCD 1602 I2C, chân I2C mặc định SDA 21, SCL 22

// 74HC595 (bổ sung ở v7 theo slide "ESP32 + 74HC595 + MQTT"): 3 chân GPIO điều khiển 8 ngõ ra Q0–Q7.
// Không dùng GPIO 12/13/14 như slide: 13 (servo) và 14 (còi) đã dùng, 12 là chân strapping lúc khởi động.
const int SR_DS   = 32;   // GPIO32 → chân 14 DS (dữ liệu nối tiếp)
const int SR_SHCP = 33;   // GPIO33 → chân 11 SHCP (xung dịch bit)
const int SR_STCP = 4;    // GPIO4  → chân 12 STCP (chốt: Q0–Q7 đổi cùng lúc)

// Ý nghĩa từng ngõ ra của 74HC595 (số bit trong mặt nạ = số Qx)
const uint8_t Q_WIFI      = 0;   // đèn: Wi-Fi đã kết nối
const uint8_t Q_MQTT      = 1;   // đèn: MQTT đã kết nối
const uint8_t Q_CHO       = 2;   // đèn: trạng thái CHO (chờ quẹt thẻ)
const uint8_t Q_CHO_DUYET = 3;   // đèn: CHO_DUYET (đang kiểm tra thẻ + khuôn mặt)
const uint8_t Q_MO_CONG   = 4;   // đèn: MO_CONG
const uint8_t Q_BAO_LOI   = 5;   // đèn: BAO_LOI
const uint8_t Q_DU_PHONG  = 6;   // đèn: lần quẹt gần nhất không có Node-RED trả lời (dự phòng)
const uint8_t Q_RELAY     = 7;   // IN của module relay → khoá từ, nhả (mở) khi cổng mở

// ---------- Thông số thời gian và giới hạn ----------
const int           CA_HIEN_TAI     = 1;       // ca thi dùng cho chế độ dự phòng
const unsigned long MO_TOI_DA_MS    = 10000;   // cổng mở tối đa 10 s nếu không ai đi qua
const unsigned long SAU_KHI_QUA_MS  = 1000;    // PIR thấy người -> chờ thêm 1 s rồi đóng
const unsigned long BIP_BAT_MS      = 250;     // độ dài 1 tiếng bíp báo lỗi
const unsigned long BIP_TAT_MS      = 150;     // khoảng lặng giữa 2 tiếng bíp
const unsigned long GIU_DEN_DO_MS   = 1500;    // giữ LED đỏ sau khi bíp xong
const int           GOC_DONG        = 0;       // góc servo khi cổng đóng
const int           GOC_MO          = 90;      // góc servo khi cổng mở
const unsigned long THU_LAI_MQTT_MS = 5000;    // mất kết nối MQTT -> 5 s thử lại 1 lần
const unsigned long CHO_DUYET_MS    = 5000;    // chờ Node-RED trả lời tối đa 5 s (lệnh "wait" kéo dài thêm)
const long          THEM_MS_TOI_DA  = 15000;   // lệnh "wait" gia hạn tối đa 15 s
const long          BIP_TOI_DA      = 10;      // lệnh "deny" bíp tối đa 10 lần (broker công cộng ai cũng gửi được lệnh)
const unsigned long DEN_THU_MS      = 5000;    // lệnh "den" hiện mặt nạ thử 5 s rồi trả về đèn trạng thái
