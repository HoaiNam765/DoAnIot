/*
 * N21 - Cong thi RFID + Camera AI  (Firmware v7)
 * ESP32 doc the va thuc thi lenh; Node-RED tra SQLite, ap luat (dung ca, den muon, dung phong,
 * xac minh khuon mat) roi gui lenh mo / tu choi xuong cong. Cong chi mo khi the hop le VA mat khop chu the.
 *  - Quet the -> gui {"uid":"01:02:03:04","ma_yc":N} len n21/gate01/rfid, cho lenh (trang thai CHO_DUYET)
 *  - Lenh     -> n21/gate01/cmd: {"act":"open|deny|wait","ma_yc":N,"d1":"...","d2":"...","bip":3,"them_ms":12000}
 *               giam thi: {"act":"open"} (mo tu xa), {"act":"den","mask":0-127} (thu den 74HC595 trong 5 s)
 *  - Mat mang / Node-RED khong tra loi sau 5 s -> du phong: KHONG mo cong, chi bao ly do tren LCD
 * v7 (04/12/2026): them 74HC595 (7 den trang thai) + module relay khoa tu; tach ketNoiWiFi()/ketNoiMQTT();
 *                  chia khiNhanTin() theo loai lenh; bo lenh nhan dien 1:N cu (face_*, topic ack).
 * Ban do ham theo slide "ESP32 + 74HC595 + MQTT":
 *   (1) config.h   (2) ghiShift(), capNhatNgoRa(), hienThi(), vao*()   (3) ketNoiWiFi(), coWiFi()
 *   (4) ketNoiMQTT(), giuKetNoi()   (5) setup()   (6) loop()   (7) khiNhanTin()
 * Lich su tung phien ban: FIRMWARE.md
 * Linh kien: ESP32, RC522, LCD 1602 I2C, servo, LED xanh/do, coi, PIR, 74HC595 + 7 LED, module relay
 */
#include <Arduino.h>   // PlatformIO cần dòng này; dán lên Wokwi web vẫn chạy bình thường
#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>
// ===== Noi dung include/config.h (gop vao de dan len Wokwi web chi can 1 tep) =====
/*
 * include/config.h - cau hinh firmware cong thi N21 (v7)
 * Tach cau hinh khoi logic theo cau truc mau "ESP32 + 74HC595 + MQTT" cua mon (phan 1: config.h).
 * Doi Wi-Fi, broker, tien to topic, chan GPIO hay thoi gian thi chi sua tep nay.
 * Doi chan GPIO thi phai sua ca diagram.json va so do ghep chan cho khop.
 */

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
// ===== Het config.h =====

MFRC522 rfid(RFID_SS, RFID_RST);
LiquidCrystal_I2C lcd(LCD_DIA_CHI, 16, 2);   // địa chỉ I2C 0x27, màn 16 cột x 2 dòng
Servo cong;
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

// ---------- Danh sách dự phòng (chỉ dùng khi mất kết nối Node-RED; CSDL chính ở SQLite) ----------
struct SinhVien {
  const char* uid;   // mã thẻ
  const char* ten;   // tên hiển thị trên LCD (không dấu)
  int ca;            // ca thi đã đăng ký
  bool daVao;        // đã điểm danh chưa
};

SinhVien danhSach[] = {
  {"01:02:03:04", "DANG HOAI NAM",   1, false},   // thẻ Xanh dương
  {"11:22:33:44", "BUI PHU NHIEN",   1, false},   // thẻ Xanh lá
  {"55:66:77:88", "NGUYEN NHAT TRUONG", 2, false},// thẻ Vàng -> sai ca
};                                               // thẻ Đỏ AA:BB:CC:DD không có -> thẻ lạ
const int SO_SV = sizeof(danhSach) / sizeof(danhSach[0]);

// ---------- Máy trạng thái ----------
enum TrangThai { CHO, CHO_DUYET, MO_CONG, BAO_LOI };
TrangThai trangThai = CHO;
unsigned long mocBatDau = 0;   // thời điểm bắt đầu trạng thái hiện tại (millis)

// Biến dùng trong trạng thái CHO_DUYET
unsigned long maYeuCau = 0;    // mã yêu cầu gửi kèm mã thẻ, Node-RED trả lại để ghép đúng lệnh
unsigned long hanCho = 0;      // quá thời điểm này mà chưa có lệnh -> dự phòng
String uidDangCho = "";

// Biến dùng trong trạng thái MO_CONG
unsigned long hanDong = 0;     // thời điểm sẽ đóng cổng
bool daThayNguoi = false;      // PIR đã báo có người đi qua chưa
int giayDaHien = -1;           // số giây đang hiện trên LCD (để khỏi vẽ lại liên tục)

// Biến dùng trong trạng thái BAO_LOI
int soBip = 0;
bool coiDangKeu = false;

// Biến dùng cho kết nối mạng
unsigned long lanThuMqtt = 0;  // lần thử kết nối MQTT gần nhất
bool daBaoWifi = false;        // đã in "Wi-Fi OK" chưa

// Biến dùng cho 74HC595 (đèn trạng thái + relay)
uint8_t matNaDaGhi = 0;        // mặt nạ Q0–Q7 đang ghi ra 74HC595
bool canBaoTrangThai = false;  // vừa kết nối MQTT -> báo trạng thái ngay
bool duPhong = false;          // lần quẹt gần nhất không có Node-RED trả lời
uint8_t denThu = 0;            // mặt nạ thử từ lệnh "den"
unsigned long hanDenThu = 0;   // hết thời điểm này thì trả về đèn trạng thái

const char* tenTrangThai(TrangThai t) {
  switch (t) {
    case CHO:       return "CHO";
    case CHO_DUYET: return "CHO_DUYET";
    case MO_CONG:   return "MO_CONG";
    default:        return "BAO_LOI";
  }
}

// ---------- (2) Ngõ ra qua 74HC595: 7 đèn trạng thái + relay khoá từ ----------
void ghiShift(uint8_t matNa) {
  digitalWrite(SR_STCP, LOW);                   // hạ chốt trước khi đẩy bit
  shiftOut(SR_DS, SR_SHCP, MSBFIRST, matNa);    // đẩy 8 bit, Q7 trước, Q0 sau cùng
  digitalWrite(SR_STCP, HIGH);                  // chốt: Q0–Q7 đổi cùng lúc
}

// Mặt nạ đèn theo trạng thái hiện tại (bit n = ngõ ra Qn)
uint8_t matNaTrangThai() {
  uint8_t m = 0;
  if (WiFi.status() == WL_CONNECTED) m |= bit(Q_WIFI);
  if (mqtt.connected())              m |= bit(Q_MQTT);
  switch (trangThai) {
    case CHO:       m |= bit(Q_CHO);       break;
    case CHO_DUYET: m |= bit(Q_CHO_DUYET); break;
    case MO_CONG:   m |= bit(Q_MO_CONG);   break;
    default:        m |= bit(Q_BAO_LOI);   break;
  }
  if (duPhong) m |= bit(Q_DU_PHONG);
  return m;
}

// Mặt nạ ghi ra 74HC595: đèn trạng thái (hoặc mặt nạ thử) + bit relay luôn theo trạng thái cổng
uint8_t matNaRa() {
  uint8_t m = ((long)(millis() - hanDenThu) < 0) ? (uint8_t)(denThu & 0x7F) : matNaTrangThai();
  if (trangThai == MO_CONG) m |= bit(Q_RELAY);   // relay nhả khoá từ khi cổng mở
  return m;
}

// Bài tập 4 của slide: báo trạng thái hiện tại lên topic state mỗi khi đổi (kèm mặt nạ đèn).
// Giữ lại (retained) để Dashboard vừa mở biết ngay trạng thái; khi ESP32 mất kết nối thì topic status
// có LWT "offline" và Dashboard không hiện trạng thái cũ.
void guiTrangThai() {
  if (!mqtt.connected()) return;
  JsonDocument doc;
  doc["trang_thai"] = tenTrangThai(trangThai);
  doc["cong_mo"] = (trangThai == MO_CONG);
  doc["den"] = matNaDaGhi;                       // Q0–Q7 của 74HC595, bit 7 = relay khoá từ
  char buf[128];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(TOPIC_STATE, (const uint8_t*)buf, n, true);
}

// Gọi mỗi vòng loop và khi đổi trạng thái: chỉ ghi 74HC595 và báo state khi mặt nạ đổi
void capNhatNgoRa() {
  uint8_t m = matNaRa();
  if (m == matNaDaGhi && !canBaoTrangThai) return;
  if (m != matNaDaGhi) {
    matNaDaGhi = m;
    ghiShift(m);
  }
  canBaoTrangThai = false;
  guiTrangThai();
}

void chuyenTrangThai(TrangThai moi) {
  bool doi = (moi != trangThai);
  if (doi) {
    Serial.print("[Trang thai] ");
    Serial.print(tenTrangThai(trangThai));
    Serial.print(" -> ");
    Serial.println(tenTrangThai(moi));
  }
  trangThai = moi;
  mocBatDau = millis();
  if (doi) capNhatNgoRa();       // đèn, relay và topic state đổi cùng lúc với servo/LCD
}

void hienThi(String dong1, String dong2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(dong1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(dong2.substring(0, 16));
}

// ---------- Hàm tiện ích ----------
// Đọc mã thẻ thành chuỗi dạng "01:02:03:04"
String docUID() {
  String s = "";
  for (byte i = 0; i < rfid.uid.size; i++) {
    if (i > 0) s += ":";
    if (rfid.uid.uidByte[i] < 0x10) s += "0";
    s += String(rfid.uid.uidByte[i], HEX);
  }
  s.toUpperCase();
  return s;
}

// Tìm sinh viên theo mã thẻ, trả về vị trí trong danh sách (-1 nếu không có)
int timSinhVien(String uid) {
  for (int i = 0; i < SO_SV; i++) {
    if (uid == danhSach[i].uid) return i;
  }
  return -1;
}

// Lấy số trong JSON (đọc bằng ArduinoJson): nhận cả số 7 lẫn chuỗi "7"; thiếu hoặc sai kiểu thì trả mặc định
long laySo(JsonVariantConst v, long macDinh) {
  if (v.is<long>()) return v.as<long>();
  if (v.is<const char*>()) {
    const char* s = v.as<const char*>();
    char* het = nullptr;
    long x = strtol(s, &het, 10);
    if (het != s && *het == '\0') return x;
  }
  return macDinh;
}

// ---------- Khai báo trước (dùng trong phần nhận lệnh) ----------
void vaoMoCong(String dong1, String dong2);
void vaoBaoLoi(String dong1, String dong2, int soTiengBip);

// ---------- Gửi sự kiện quẹt thẻ ----------
void guiMaThe(String uid) {
  String payload = String("{\"uid\":\"") + uid + "\",\"ma_yc\":" + maYeuCau + "}";
  mqtt.publish(TOPIC_RFID, payload.c_str());
  Serial.print("[MQTT gui] ");
  Serial.print(TOPIC_RFID);
  Serial.print("  ");
  Serial.println(payload);
}

// Chế độ dự phòng: báo kết quả tự quyết để Node-RED vẫn ghi log khi có mạng trở lại
void guiKetQuaDuPhong(String uid, const char* ketQua) {
  if (!mqtt.connected()) return;
  String payload = String("{\"uid\":\"") + uid + "\",\"ket_qua\":\"" + ketQua + "\",\"che_do\":\"DU_PHONG\"}";
  mqtt.publish(TOPIC_RFID, payload.c_str());
  Serial.println("[MQTT gui] " + payload);
}

// ---------- (7) Nhận lệnh MQTT: đọc JSON rồi chia theo loại lệnh ----------
// Lệnh trả lời cho lần quẹt thẻ (có ma_yc): chỉ nhận khi cổng đang chờ duyệt và đúng mã yêu cầu
void xuLyLenhQuetThe(JsonDocument& doc, const String& act, long ma) {
  if (trangThai != CHO_DUYET || (unsigned long)ma != maYeuCau) {
    Serial.println("   -> Lenh cu / khong khop ma_yc, bo qua");
    return;
  }
  duPhong = false;                               // Node-RED đã trả lời
  String d1 = doc["d1"] | "";
  String d2 = doc["d2"] | "";
  if (act == "open") {
    Serial.println("   -> NODE-RED CHO VAO");
    vaoMoCong(d1.length() ? d1 : "MOI VAO", d2);
  } else if (act == "deny") {
    Serial.println("   -> NODE-RED TU CHOI");
    vaoBaoLoi(d1, d2, (int)constrain(laySo(doc["bip"], 3), 0L, BIP_TOI_DA));
  } else if (act == "wait") {
    hanCho = millis() + (unsigned long)constrain(laySo(doc["them_ms"], 10000), 0L, THEM_MS_TOI_DA);
    hienThi(d1, d2);
    Serial.println("   -> Node-RED dang xac minh khuon mat, cho them");
  } else {
    Serial.println("   -> Lenh khong ho tro, bo qua: " + act);
  }
}

// Lệnh của giám thị / ứng dụng (không có ma_yc): mở cổng từ xa, thử đèn 74HC595
void xuLyLenhGiamThi(JsonDocument& doc, const String& act) {
  if (act == "open") {
    if (trangThai == CHO) {
      String d1 = doc["d1"] | "";
      String d2 = doc["d2"] | "";
      Serial.println("   -> LENH MO CONG TU XA");
      vaoMoCong(d1.length() ? d1 : "MOI VAO", d2.length() ? d2 : "MO TU XA");
    } else {
      Serial.println("   -> Cong dang ban, bo qua lenh");
    }
  } else if (act == "den") {
    long m = laySo(doc["mask"], -1);             // giống lệnh "set" mask của slide, 7 bit đèn (relay không đổi)
    if (m < 0 || m > 127) {
      Serial.println("   -> mask phai tu 0 den 127, bo qua");
      return;
    }
    denThu = (uint8_t)m;
    hanDenThu = millis() + DEN_THU_MS;
    Serial.print("   -> THU DEN 74HC595, mask = ");
    Serial.println(m);
  } else {
    Serial.println("   -> Lenh khong ho tro, bo qua: " + act);
  }
}

// Được gọi mỗi khi có tin nhắn tới topic đã đăng ký
void khiNhanTin(char* topic, byte* noiDung, unsigned int doDai) {
  Serial.print("[MQTT nhan] ");
  Serial.print(topic);
  Serial.print("  ");
  Serial.write(noiDung, doDai);
  Serial.println();
  if (String(topic) != TOPIC_CMD) return;

  // Đọc JSON bằng ArduinoJson; sai cú pháp thì báo lỗi rồi bỏ qua, không đụng tới cổng
  JsonDocument doc;
  DeserializationError loi = deserializeJson(doc, noiDung, doDai);
  if (loi) {
    Serial.print("   -> JSON loi, bo qua: ");
    Serial.println(loi.c_str());
    return;
  }
  // Lệnh lưu vào String nên phép == so sánh nội dung (không so địa chỉ con trỏ const char*)
  String act = doc["act"] | "";
  long ma = laySo(doc["ma_yc"], -1);
  if (ma >= 0) xuLyLenhQuetThe(doc, act, ma);
  else xuLyLenhGiamThi(doc, act);
}

// ---------- (3) Wi-Fi: bắt đầu kết nối, không đứng chờ (lõi ESP32 tự nối lại khi rớt mạng) ----------
void ketNoiWiFi() {
  Serial.print("Dang ket noi Wi-Fi ");
  Serial.print(WIFI_SSID);
  Serial.println("...");
  WiFi.mode(WIFI_STA);                           // chế độ Station (client)
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_KENH);   // kênh 6: Wokwi kết nối nhanh hơn
}

// Gọi mỗi vòng loop: true khi đã có Wi-Fi; in IP một lần khi vừa kết nối
bool coWiFi() {
  if (WiFi.status() != WL_CONNECTED) {
    daBaoWifi = false;
    return false;
  }
  if (!daBaoWifi) {
    daBaoWifi = true;
    Serial.print("Wi-Fi OK, IP: ");
    Serial.println(WiFi.localIP());
  }
  return true;
}

// ---------- (4) MQTT: kết nối broker, đặt LWT, đăng ký topic lệnh QoS 1 ----------
bool ketNoiMQTT() {
  String clientId = "n21-gate01-" + String(random(0xffffff), HEX);   // ID riêng, tránh trùng
  Serial.print("Dang ket noi MQTT ");
  Serial.print(MQTT_HOST);
  Serial.println("...");
  // LWT: nếu ESP32 mất kết nối, broker tự đăng "offline" lên TOPIC_STATUS
  if (!mqtt.connect(clientId.c_str(), nullptr, nullptr, TOPIC_STATUS, 1, true, "offline")) {
    Serial.print("MQTT loi, ma = ");
    Serial.print(mqtt.state());
    Serial.println(" -> thu lai sau 5 s");
    return false;
  }
  Serial.println("MQTT OK");
  mqtt.publish(TOPIC_STATUS, "online", true);
  mqtt.subscribe(TOPIC_CMD, 1);                  // QoS 1: lệnh không bị mất khi mạng chập chờn
  Serial.print("Da dang ky nhan lenh (QoS 1): ");
  Serial.println(TOPIC_CMD);
  canBaoTrangThai = true;                        // báo trạng thái hiện tại ngay khi kết nối (lại)
  return true;
}

// Giữ Wi-Fi + MQTT, gọi mỗi vòng loop, không bao giờ đứng chờ lâu
void giuKetNoi() {
  if (!coWiFi()) return;
  if (mqtt.connected()) {
    mqtt.loop();                                 // nhận tin + giữ kết nối
    return;
  }
  if (lanThuMqtt != 0 && millis() - lanThuMqtt < THU_LAI_MQTT_MS) return;
  lanThuMqtt = millis();
  ketNoiMQTT();
}

// ---------- VÀO trạng thái: chạy 1 lần lúc chuyển sang ----------
void vaoCho() {
  cong.write(GOC_DONG);
  digitalWrite(LED_XANH, LOW);
  digitalWrite(LED_DO, LOW);
  noTone(COI);
  hienThi("N21 - CONG THI", "Moi quet the...");
  chuyenTrangThai(CHO);
}

void vaoChoDuyet(String uid) {
  uidDangCho = uid;
  hienThi("DANG KIEM TRA...", uid);
  chuyenTrangThai(CHO_DUYET);
  hanCho = mocBatDau + CHO_DUYET_MS;
}

void vaoMoCong(String dong1, String dong2) {
  hienThi(dong1.substring(0, 12), dong2);       // chừa cột 13-15 cho đồng hồ đếm ngược
  digitalWrite(LED_XANH, HIGH);
  tone(COI, 2000, 150);          // 1 tiếng bíp ngắn
  cong.write(GOC_MO);
  daThayNguoi = false;
  giayDaHien = -1;
  chuyenTrangThai(MO_CONG);      // relay khoá từ nhả cùng lúc (bit Q7)
  hanDong = mocBatDau + MO_TOI_DA_MS;
}

void vaoBaoLoi(String dong1, String dong2, int soTiengBip) {
  hienThi(dong1, dong2);
  soBip = soTiengBip;
  coiDangKeu = false;
  chuyenTrangThai(BAO_LOI);
}

// Chế độ dự phòng: tự kiểm tra danh sách trong máy. Không bao giờ mở cổng ở đây,
// vì không có Node-RED thì không xác minh được khuôn mặt (bắt buộc thẻ + khuôn mặt).
void xuLyDuPhong(String uid) {
  duPhong = true;                                // bật đèn dự phòng (Q6)
  int i = timSinhVien(uid);
  if (i < 0) {
    Serial.println("   -> [DU PHONG] THE LA");
    guiKetQuaDuPhong(uid, "THE_LA");
    vaoBaoLoi("THE KHONG HOP LE", "(che do du phong)", 3);
  } else if (danhSach[i].ca != CA_HIEN_TAI) {
    Serial.println("   -> [DU PHONG] SAI CA");
    guiKetQuaDuPhong(uid, "SAI_CA");
    vaoBaoLoi("SAI CA THI!", String("Ca dang ky: ") + danhSach[i].ca, 3);
  } else if (danhSach[i].daVao) {
    Serial.println("   -> [DU PHONG] DA DIEM DANH");
    guiKetQuaDuPhong(uid, "DA_DIEM_DANH");
    vaoBaoLoi("DA DIEM DANH", danhSach[i].ten, 1);
  } else {
    Serial.println("   -> [DU PHONG] THE HOP LE NHUNG KHONG XAC MINH DUOC KHUON MAT -> KHONG MO");
    guiKetQuaDuPhong(uid, "CHUA_XAC_MINH_MAT");
    vaoBaoLoi("MAT KET NOI", "Goi giam thi", 3);
  }
}

// ---------- XỬ LÝ trong trạng thái: gọi liên tục mỗi vòng loop ----------
void xuLyCho() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  String uid = docUID();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  Serial.print("Quet the: ");
  Serial.println(uid);

  if (mqtt.connected()) {
    maYeuCau++;
    guiMaThe(uid);
    vaoChoDuyet(uid);              // chờ Node-RED quyết định
  } else {
    Serial.println("   Chua ket noi MQTT -> che do du phong");
    xuLyDuPhong(uid);
  }
}

void xuLyChoDuyet() {
  if ((long)(millis() - hanCho) >= 0) {
    Serial.println("   Node-RED khong tra loi -> che do du phong");
    xuLyDuPhong(uidDangCho);
  }
}

void xuLyMoCong() {
  unsigned long bayGio = millis();

  // PIR thấy người đi qua -> rút ngắn hạn đóng còn SAU_KHI_QUA_MS
  if (!daThayNguoi && digitalRead(PIR_PIN) == HIGH) {
    daThayNguoi = true;
    if (bayGio + SAU_KHI_QUA_MS < hanDong) hanDong = bayGio + SAU_KHI_QUA_MS;
    Serial.println("   PIR: sinh vien da di qua -> dong cong");
  }

  // Đồng hồ đếm ngược ở góc phải LCD (chứng minh loop không bị "đứng")
  int giay = (hanDong > bayGio) ? (int)((hanDong - bayGio + 999) / 1000) : 0;
  if (giay != giayDaHien) {
    giayDaHien = giay;
    lcd.setCursor(13, 0);
    if (giay < 10) lcd.print(" ");
    lcd.print(giay);
    lcd.print("s");
  }

  if (bayGio >= hanDong) {
    if (!daThayNguoi) Serial.println("   Het thoi gian -> tu dong cong");
    vaoCho();
  }
}

void xuLyBaoLoi() {
  unsigned long t = millis() - mocBatDau;           // đã ở trạng thái này bao lâu
  unsigned long chuKy = BIP_BAT_MS + BIP_TAT_MS;    // 1 chu kỳ = bíp + lặng
  unsigned long thoiGianBip = soBip * chuKy;

  if (t < thoiGianBip) {
    bool bat = (t % chuKy) < BIP_BAT_MS;            // đang ở phần "bíp" của chu kỳ?
    digitalWrite(LED_DO, bat ? HIGH : LOW);
    if (bat && !coiDangKeu) {
      tone(COI, 800);
      coiDangKeu = true;
    }
    if (!bat && coiDangKeu) {
      noTone(COI);
      coiDangKeu = false;
    }
  } else if (t < thoiGianBip + GIU_DEN_DO_MS) {
    digitalWrite(LED_DO, HIGH);                     // bíp xong, giữ đèn đỏ
    if (coiDangKeu) {
      noTone(COI);
      coiDangKeu = false;
    }
  } else {
    vaoCho();
  }
}

// ---------- (5) setup: khởi tạo chân, ngoại vi, gắn callback, bắt đầu Wi-Fi ----------
void setup() {
  Serial.begin(115200);
  pinMode(LED_XANH, OUTPUT);
  pinMode(LED_DO, OUTPUT);
  pinMode(PIR_PIN, INPUT);
  pinMode(SR_DS, OUTPUT);        // 3 chân tới 74HC595
  pinMode(SR_SHCP, OUTPUT);
  pinMode(SR_STCP, OUTPUT);
  ghiShift(0);                   // tắt hết đèn, relay nhả: khoá từ giữ cổng lúc mới bật

  SPI.begin();                   // SCK 18, MISO 19, MOSI 23
  rfid.PCD_Init();

  lcd.init();
  lcd.backlight();

  cong.setPeriodHertz(50);
  cong.attach(SERVO_PIN, 500, 2400);

  randomSeed(esp_random());
  maYeuCau = random(1, 100000);  // mã yêu cầu bắt đầu ngẫu nhiên, tránh trùng lệnh cũ sau khi khởi động lại

  Serial.println("He thong san sang (firmware v7 - the + khuon mat, 74HC595 + relay). Quet the roi nhin vao camera.");
  ketNoiWiFi();                          // (3)
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(khiNhanTin);          // (7) có tin tới -> gọi khiNhanTin
  mqtt.setSocketTimeout(3);              // thử kết nối tối đa 3 s rồi bỏ qua
  mqtt.setBufferSize(MQTT_BO_DEM);       // lệnh từ Node-RED có nội dung LCD, cần bộ đệm lớn hơn mặc định

  vaoCho();
}

// ---------- (6) loop: giữ kết nối, chạy máy trạng thái, cập nhật ngõ ra; không có delay dài ----------
void loop() {
  giuKetNoi();                   // (3)(4) Wi-Fi + MQTT (không chặn), mqtt.loop() gọi (7) khi có tin
  switch (trangThai) {
    case CHO:       xuLyCho();       break;
    case CHO_DUYET: xuLyChoDuyet();  break;
    case MO_CONG:   xuLyMoCong();    break;
    case BAO_LOI:   xuLyBaoLoi();    break;
  }
  capNhatNgoRa();                // (2) đèn 74HC595 + relay theo trạng thái, kết nối, lệnh thử đèn
  delay(10);                     // nghỉ rất ngắn để mô phỏng Wokwi chạy nhanh hơn
}
