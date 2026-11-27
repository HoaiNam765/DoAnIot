/*
 * N21 - Cong thi RFID + Camera AI  (Firmware v3: may trang thai + Wi-Fi/MQTT)
 * Tuan 4: gui ma the len MQTT (uplink), nhan lenh mo cong tu xa (downlink), bao online/offline (LWT)
 * Linh kien: ESP32, RFID RC522, LCD 1602 I2C, Servo, LED xanh/do, coi, PIR (thay cam bien IR)
 */
#include <WiFi.h>
#include <PubSubClient.h>
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

// ---------- Mạng (Wokwi) ----------
const char* WIFI_SSID = "Wokwi-GUEST";        // Wi-Fi ảo của Wokwi, không mật khẩu
const char* WIFI_PASS = "";
const char* MQTT_HOST = "broker.hivemq.com";  // broker MQTT công cộng
const int   MQTT_PORT = 1883;

// ---------- Topic MQTT (muốn đổi tiền tố thì chỉ sửa TOPIC_GOC) ----------
#define TOPIC_GOC "n21/gate01"
const char* TOPIC_RFID   = TOPIC_GOC "/rfid";     // ↑ gửi mã thẻ + kết quả
const char* TOPIC_STATUS = TOPIC_GOC "/status";   // ↑ online / offline (LWT)
const char* TOPIC_CMD    = TOPIC_GOC "/cmd";      // ↓ nhận lệnh {"act":"open"}

// ---------- Chân kết nối (giữ nguyên như v1, v2) ----------
const int RFID_SS   = 5;    // chân SDA của RC522
const int RFID_RST  = 27;
const int SERVO_PIN = 13;
const int LED_XANH  = 25;
const int LED_DO    = 26;
const int COI       = 14;
const int PIR_PIN   = 34;   // cảm biến chuyển động (thay cho cảm biến IR)

// ---------- Thông số (chỉ cần chỉnh ở đây) ----------
const int           CA_HIEN_TAI    = 1;       // ca thi đang diễn ra
const unsigned long MO_TOI_DA_MS   = 10000;   // cổng mở tối đa 10 s nếu không ai đi qua
const unsigned long SAU_KHI_QUA_MS = 1000;    // PIR thấy người -> chờ thêm 1 s rồi đóng
const unsigned long BIP_BAT_MS     = 250;     // độ dài 1 tiếng bíp báo lỗi
const unsigned long BIP_TAT_MS     = 150;     // khoảng lặng giữa 2 tiếng bíp
const unsigned long GIU_DEN_DO_MS  = 1500;    // giữ LED đỏ sau khi bíp xong
const int           GOC_DONG       = 0;       // góc servo khi cổng đóng
const int           GOC_MO         = 90;      // góc servo khi cổng mở
const unsigned long THU_LAI_MQTT_MS = 5000;   // mất kết nối MQTT -> 5 s thử lại 1 lần

MFRC522 rfid(RFID_SS, RFID_RST);
LiquidCrystal_I2C lcd(0x27, 16, 2);   // địa chỉ I2C 0x27, màn 16 cột x 2 dòng
Servo cong;
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

// ---------- "Cơ sở dữ liệu" tạm thời (tuần 5 chuyển lên Node-RED) ----------
struct SinhVien {
  const char* uid;   // mã thẻ
  const char* ten;   // tên hiển thị trên LCD (không dấu)
  int ca;            // ca thi đã đăng ký
  bool daVao;        // đã điểm danh chưa
};

SinhVien danhSach[] = {
  {"01:02:03:04", "NGUYEN VAN A", 1, false},   // thẻ Xanh dương -> đúng ca
  {"11:22:33:44", "TRAN THI B",   1, false},   // thẻ Xanh lá    -> đúng ca
  {"55:66:77:88", "LE VAN C",     2, false},   // thẻ Vàng       -> sai ca
};                                             // thẻ Đỏ AA:BB:CC:DD không có -> thẻ lạ
const int SO_SV = sizeof(danhSach) / sizeof(danhSach[0]);

// ---------- Máy trạng thái ----------
enum TrangThai { CHO, MO_CONG, BAO_LOI };
TrangThai trangThai = CHO;
unsigned long mocBatDau = 0;   // thời điểm bắt đầu trạng thái hiện tại (millis)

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

const char* tenTrangThai(TrangThai t) {
  switch (t) {
    case CHO:     return "CHO";
    case MO_CONG: return "MO_CONG";
    default:      return "BAO_LOI";
  }
}

void chuyenTrangThai(TrangThai moi) {
  if (moi != trangThai) {
    Serial.print("[Trang thai] ");
    Serial.print(tenTrangThai(trangThai));
    Serial.print(" -> ");
    Serial.println(tenTrangThai(moi));
  }
  trangThai = moi;
  mocBatDau = millis();
}

// ---------- Hàm tiện ích ----------
void hienThi(String dong1, String dong2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(dong1);
  lcd.setCursor(0, 1);
  lcd.print(dong2);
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

// ---------- MQTT ----------
// Uplink: gửi mã thẻ và kết quả, ví dụ {"uid":"01:02:03:04","ket_qua":"HOP_LE"}
void guiKetQua(String uid, const char* ketQua) {
  String payload = String("{\"uid\":\"") + uid + "\",\"ket_qua\":\"" + ketQua + "\"}";
  if (mqtt.connected()) {
    mqtt.publish(TOPIC_RFID, payload.c_str());
    Serial.print("[MQTT gui] ");
    Serial.print(TOPIC_RFID);
    Serial.print("  ");
    Serial.println(payload);
  } else {
    Serial.println("[MQTT] Chua ket noi, khong gui duoc: " + payload);
  }
}

void vaoMoCong(const char* ten);   // khai báo trước, dùng trong khiNhanTin()

// Downlink: được gọi mỗi khi có tin nhắn tới topic đã đăng ký
void khiNhanTin(char* topic, byte* noiDung, unsigned int doDai) {
  String tin = "";
  for (unsigned int i = 0; i < doDai; i++) tin += (char)noiDung[i];
  Serial.print("[MQTT nhan] ");
  Serial.print(topic);
  Serial.print("  ");
  Serial.println(tin);

  String gon = tin;
  gon.replace(" ", "");                            // bỏ dấu cách để so sánh dễ hơn
  if (String(topic) == TOPIC_CMD && gon.indexOf("\"act\":\"open\"") >= 0) {
    if (trangThai == CHO) {
      Serial.println("   -> LENH MO CONG TU XA");
      vaoMoCong("MO TU XA");
    } else {
      Serial.println("   -> Cong dang ban, bo qua lenh");
    }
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
    mqtt.subscribe(TOPIC_CMD);
    Serial.print("Da dang ky nhan lenh: ");
    Serial.println(TOPIC_CMD);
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

void vaoMoCong(const char* ten) {
  hienThi("MOI VAO", ten);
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

// ---------- XỬ LÝ trong trạng thái: gọi liên tục mỗi vòng loop ----------
void xuLyCho() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;

  String uid = docUID();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  Serial.print("Quet the: ");
  Serial.println(uid);

  int i = timSinhVien(uid);
  if (i < 0) {
    Serial.println("   -> THE LA (khong co trong danh sach)");
    guiKetQua(uid, "THE_LA");
    vaoBaoLoi("THE KHONG HOP LE", "Lien he giam thi", 3);
  } else if (danhSach[i].ca != CA_HIEN_TAI) {
    Serial.println("   -> SAI CA THI");
    guiKetQua(uid, "SAI_CA");
    vaoBaoLoi("SAI CA THI!", String("Ca dang ky: ") + danhSach[i].ca, 3);
  } else if (danhSach[i].daVao) {
    Serial.println("   -> DA DIEM DANH ROI");
    guiKetQua(uid, "DA_DIEM_DANH");
    vaoBaoLoi("DA DIEM DANH", danhSach[i].ten, 1);
  } else {
    danhSach[i].daVao = true;
    Serial.println("   -> HOP LE, MO CONG");
    guiKetQua(uid, "HOP_LE");
    vaoMoCong(danhSach[i].ten);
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

  Serial.println("He thong san sang (firmware v3 - Wi-Fi + MQTT). Quet the de thu!");
  Serial.print("Dang ket noi Wi-Fi ");
  Serial.print(WIFI_SSID);
  Serial.println("...");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASS, 6);   // kênh 6: Wokwi kết nối nhanh hơn
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(khiNhanTin);
  mqtt.setSocketTimeout(3);              // thử kết nối tối đa 3 s rồi bỏ qua

  vaoCho();
}

void loop() {
  giuKetNoi();                   // Wi-Fi + MQTT (không chặn)
  switch (trangThai) {
    case CHO:     xuLyCho();     break;
    case MO_CONG: xuLyMoCong();  break;
    case BAO_LOI: xuLyBaoLoi();  break;
  }
  delay(10);                     // nghỉ rất ngắn để mô phỏng Wokwi chạy nhanh hơn
}
