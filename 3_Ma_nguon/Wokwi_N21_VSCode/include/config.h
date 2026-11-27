/*
 * include/config.h - cau hinh firmware cong thi N21
 * Tach cau hinh khoi logic theo cau truc mau "ESP32 + 74HC595 + MQTT" cua mon (phan 1: config.h).
 * Doi Wi-Fi, broker, tien to topic, chan GPIO hay thoi gian thi chi sua tep nay.
 * Doi chan GPIO thi phai sua ca diagram.json cho khop.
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

// ---------- Topic MQTT (muốn đổi tiền tố thì chỉ sửa TOPIC_GOC) ----------
#define TOPIC_GOC "n21/gate01"
const char* const TOPIC_RFID   = TOPIC_GOC "/rfid";     // ↑ gửi mã thẻ (+ mã yêu cầu)
const char* const TOPIC_STATUS = TOPIC_GOC "/status";   // ↑ online / offline (LWT, retained)
const char* const TOPIC_STATE  = TOPIC_GOC "/state";    // ↑ trạng thái cổng, gửi mỗi khi đổi
const char* const TOPIC_CMD    = TOPIC_GOC "/cmd";      // ↓ lệnh open / deny / wait từ Node-RED (đăng ký QoS 1)
const char* const TOPIC_ACK    = TOPIC_GOC "/ack";      // ↑ xác nhận đã thực thi lệnh camera

// ---------- Chân kết nối (giữ nguyên như v1 đến v6) ----------
const int     RFID_SS   = 5;    // chân SDA của RC522; SPI dùng chân mặc định SCK 18, MISO 19, MOSI 23
const int     RFID_RST  = 27;
const int     SERVO_PIN = 13;
const int     LED_XANH  = 25;
const int     LED_DO    = 26;
const int     COI       = 14;
const int     PIR_PIN   = 34;   // cảm biến chuyển động (thay cho cảm biến IR)
const uint8_t LCD_DIA_CHI = 0x27;  // LCD 1602 I2C, chân I2C mặc định SDA 21, SCL 22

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
