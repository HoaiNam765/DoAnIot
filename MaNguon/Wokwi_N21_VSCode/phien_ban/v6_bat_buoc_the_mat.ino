/*
 * N21 - Cong thi RFID + Camera AI  (Firmware v6: bat buoc the + khuon mat)
 * Tuan 5-6: ESP32 chi doc the va thuc thi lenh. Node-RED tra SQLite, ap luat (dung ca, den muon,
 *           dung phong, xac minh khuon mat) roi gui lenh mo / tu choi xuong cong.
 * v6 (21/11/2026): cong chi mo khi the hop le VA khuon mat khop chu the (Node-RED quyet dinh).
 *  - Quet the  -> gui {"uid":"01:02:03:04","ma_yc":N} len n21/gate01/rfid, cho lenh (trang thai CHO_DUYET)
 *  - Lenh      -> n21/gate01/cmd: {"act":"open|deny|wait","ma_yc":N,"d1":"...","d2":"...","bip":3,"them_ms":12000}
 *  - Mat mang / Node-RED khong tra loi sau 5 s -> che do du phong: KHONG mo cong (khong xac minh duoc mat),
 *    chi bao ly do tren LCD; the la / sai ca / da diem danh van bao nhu cu
 * 25/11/2026: chinh theo cau truc mau "ESP32 + 74HC595 + MQTT" cua mon:
 *  - Cau hinh tach ra include/config.h
 *  - Dang ky topic lenh voi QoS 1
 *  - Doc lenh JSON bang ArduinoJson; JSON sai / lenh la thi bao loi va bo qua; gioi han bip, them_ms
 *  - Bao trang thai len n21/gate01/state moi khi doi: {"trang_thai":"MO_CONG","cong_mo":true}
 * Linh kien: ESP32, RFID RC522, LCD 1602 I2C, Servo, LED xanh/do, coi, PIR (thay cam bien IR)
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
 * include/config.h - cau hinh firmware cong thi N21
 * Tach cau hinh khoi logic theo cau truc mau "ESP32 + 74HC595 + MQTT" cua mon (phan 1: config.h).
 * Doi Wi-Fi, broker, tien to topic, chan GPIO hay thoi gian thi chi sua tep nay.
 * Doi chan GPIO thi phai sua ca diagram.json cho khop.
 */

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
String phienCamera = "";
unsigned long hanPhienCamera = 0;
String lenhCameraDaMo[8];       // QoS 1 có thể gửi lặp: chỉ mở mỗi mã lệnh một lần
byte viTriLenhCamera = 0;

const char* tenTrangThai(TrangThai t) {
  switch (t) {
    case CHO:       return "CHO";
    case CHO_DUYET: return "CHO_DUYET";
    case MO_CONG:   return "MO_CONG";
    default:        return "BAO_LOI";
  }
}

// Bài tập 4 của slide: báo trạng thái hiện tại lên topic state mỗi khi đổi.
// Không retained để khỏi báo sai khi ESP32 đã mất kết nối (lúc đó topic status có LWT "offline").
void guiTrangThai() {
  if (!mqtt.connected()) return;
  JsonDocument doc;
  doc["trang_thai"] = tenTrangThai(trangThai);
  doc["cong_mo"] = (trangThai == MO_CONG);
  char buf[96];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(TOPIC_STATE, (const uint8_t*)buf, n, false);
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
  if (doi) guiTrangThai();
}

// ---------- Hàm tiện ích ----------
void hienThi(String dong1, String dong2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(dong1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(dong2.substring(0, 16));
}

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

// ---------- Khai báo trước (dùng trong khiNhanTin) ----------
void vaoMoCong(String dong1, String dong2);
void vaoBaoLoi(String dong1, String dong2, int soTiengBip);

void xacNhanCamera(const String& ma, const char* ketQua) {
  JsonDocument doc;                 // dựng JSON bằng ArduinoJson: mã lệnh có ký tự lạ vẫn ra JSON hợp lệ
  doc["act"] = "face_open";
  doc["ma_lenh"] = ma;
  doc["result"] = ketQua;
  char buf[192];
  size_t n = serializeJson(doc, buf, sizeof(buf));
  mqtt.publish(TOPIC_ACK, (const uint8_t*)buf, n, false);
}

// ---------- MQTT ----------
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

// Downlink: được gọi mỗi khi có tin nhắn tới topic đã đăng ký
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
  String d1 = doc["d1"] | "";
  String d2 = doc["d2"] | "";
  String phien = doc["session"] | "";

  // Chế độ camera: nhận lệnh trực tiếp, không cần quẹt RFID trước.
  if (act == "face_ping") {
    mqtt.publish(TOPIC_ACK, "{\"act\":\"face_ready\",\"version\":5}");
    return;
  }
  if (act == "face_session") {
    phienCamera = phien;
    hanPhienCamera = millis() + constrain(laySo(doc["ttl_ms"], 20000), 1000L, 20000L);
    return;
  }
  if (act == "face_stop") {
    if (phien == phienCamera) phienCamera = "";
    return;
  }
  if (act == "face_open" || act == "face_deny") {
    String maLenh = doc["ma_lenh"] | "";
    if (act == "face_open") {
      if (!maLenh.length() || maLenh.length() > 64) return;
      for (byte i = 0; i < 8; i++) {
        if (lenhCameraDaMo[i] == maLenh) { xacNhanCamera(maLenh, "opened"); return; }
      }
    }
    bool hopLe = phienCamera.length() && phien == phienCamera && (long)(millis() - hanPhienCamera) < 0;
    if (!hopLe) { if (act == "face_open") xacNhanCamera(maLenh, "expired"); return; }
    if (act == "face_deny") {
      if (trangThai == CHO) vaoBaoLoi(d1, d2, 2);
      else { hienThi(d1, d2); tone(COI, 800, 200); }
      return;
    }
    if (trangThai != CHO) { xacNhanCamera(maLenh, "busy"); return; }
    lenhCameraDaMo[viTriLenhCamera] = maLenh;
    viTriLenhCamera = (viTriLenhCamera + 1) % 8;
    vaoMoCong(d1.length() ? d1 : "MOI VAO", d2);
    xacNhanCamera(maLenh, "opened");
    return;
  }

  // Lệnh trả lời cho lần quẹt thẻ: phải đúng mã yêu cầu và cổng đang chờ duyệt
  if (ma >= 0) {
    if (trangThai != CHO_DUYET || (unsigned long)ma != maYeuCau) {
      Serial.println("   -> Lenh cu / khong khop ma_yc, bo qua");
      return;
    }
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
    return;
  }

  // Lệnh mở cổng từ xa (Dashboard / Web Client), không có ma_yc
  if (act == "open") {
    if (trangThai == CHO) {
      Serial.println("   -> LENH MO CONG TU XA");
      vaoMoCong(d1.length() ? d1 : "MOI VAO", d2.length() ? d2 : "MO TU XA");
    } else {
      Serial.println("   -> Cong dang ban, bo qua lenh");
    }
  } else {
    Serial.println("   -> Lenh khong ho tro, bo qua: " + act);
  }
}

// Giữ kết nối Wi-Fi + MQTT, gọi mỗi vòng loop, không bao giờ đứng chờ lâu
void giuKetNoi() {
  if (WiFi.status() != WL_CONNECTED) {             // ESP32 tự kết nối lại Wi-Fi
    daBaoWifi = false;
    return;
  }
  if (!daBaoWifi) {
    daBaoWifi = true;
    Serial.print("Wi-Fi OK, IP: ");
    Serial.println(WiFi.localIP());
  }
  if (mqtt.connected()) {
    mqtt.loop();                                   // nhận tin + giữ kết nối
    return;
  }
  if (lanThuMqtt != 0 && millis() - lanThuMqtt < THU_LAI_MQTT_MS) return;
  lanThuMqtt = millis();

  String clientId = "n21-gate01-" + String(random(0xffffff), HEX);   // ID riêng, tránh trùng
  Serial.print("Dang ket noi MQTT ");
  Serial.print(MQTT_HOST);
  Serial.println("...");
  // LWT: nếu ESP32 mất kết nối, broker tự đăng "offline" lên TOPIC_STATUS
  if (mqtt.connect(clientId.c_str(), nullptr, nullptr, TOPIC_STATUS, 1, true, "offline")) {
    Serial.println("MQTT OK");
    mqtt.publish(TOPIC_STATUS, "online", true);
    mqtt.subscribe(TOPIC_CMD, 1);                  // QoS 1: lệnh không bị mất khi mạng chập chờn
    Serial.print("Da dang ky nhan lenh (QoS 1): ");
    Serial.println(TOPIC_CMD);
    guiTrangThai();                                // báo trạng thái hiện tại ngay khi kết nối (lại)
  } else {
    Serial.print("MQTT loi, ma = ");
    Serial.print(mqtt.state());
    Serial.println(" -> thu lai sau 5 s");
  }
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
  chuyenTrangThai(MO_CONG);
  hanDong = mocBatDau + MO_TOI_DA_MS;
}

void vaoBaoLoi(String dong1, String dong2, int soTiengBip) {
  hienThi(dong1, dong2);
  soBip = soTiengBip;
  coiDangKeu = false;
  chuyenTrangThai(BAO_LOI);
}

// Chế độ dự phòng: tự kiểm tra danh sách trong máy. Từ v6 không bao giờ mở cổng ở đây,
// vì không có Node-RED thì không xác minh được khuôn mặt (bắt buộc thẻ + khuôn mặt).
void xuLyDuPhong(String uid) {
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
  // Tránh RFID và camera đồng thời cho vào; lease tự hết khi Dashboard/mạng mất.
  if (phienCamera.length() && (long)(millis() - hanPhienCamera) < 0) return;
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

void setup() {
  Serial.begin(115200);
  pinMode(LED_XANH, OUTPUT);
  pinMode(LED_DO, OUTPUT);
  pinMode(PIR_PIN, INPUT);

  SPI.begin();                   // SCK 18, MISO 19, MOSI 23
  rfid.PCD_Init();

  lcd.init();
  lcd.backlight();

  cong.setPeriodHertz(50);
  cong.attach(SERVO_PIN, 500, 2400);

  randomSeed(esp_random());
  maYeuCau = random(1, 100000);  // mã yêu cầu bắt đầu ngẫu nhiên, tránh trùng lệnh cũ sau khi khởi động lại

  Serial.println("He thong san sang (firmware v6 - the + khuon mat). Quet the roi nhin vao camera.");
  Serial.print("Dang ket noi Wi-Fi ");
  Serial.print(WIFI_SSID);
  Serial.println("...");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, WIFI_KENH);   // kênh 6: Wokwi kết nối nhanh hơn
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(khiNhanTin);
  mqtt.setSocketTimeout(3);              // thử kết nối tối đa 3 s rồi bỏ qua
  mqtt.setBufferSize(MQTT_BO_DEM);       // lệnh từ Node-RED có nội dung LCD, cần bộ đệm lớn hơn mặc định

  vaoCho();
}

void loop() {
  giuKetNoi();                   // Wi-Fi + MQTT (không chặn)
  switch (trangThai) {
    case CHO:       xuLyCho();       break;
    case CHO_DUYET: xuLyChoDuyet();  break;
    case MO_CONG:   xuLyMoCong();    break;
    case BAO_LOI:   xuLyBaoLoi();    break;
  }
  delay(10);                     // nghỉ rất ngắn để mô phỏng Wokwi chạy nhanh hơn
}
