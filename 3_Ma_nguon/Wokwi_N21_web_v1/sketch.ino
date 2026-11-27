/*
 * N21 - Cong thi RFID + Camera AI  (Tang 1 - mo phong tren Wokwi)
 * Quet the RFID -> kiem tra danh sach -> mo cong (dung ca) hoac bao loi (sai ca / the la)
 * Linh kien: ESP32, RFID RC522, LCD 1602 I2C, Servo, LED xanh/do, coi, PIR (thay cam bien IR)
 */
#include <SPI.h>
#include <MFRC522.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

// ---------- Chân kết nối (khớp với diagram.json) ----------
const int RFID_SS   = 5;    // chân SDA của RC522
const int RFID_RST  = 27;
const int SERVO_PIN = 13;
const int LED_XANH  = 25;
const int LED_DO    = 26;
const int COI       = 14;
const int PIR_PIN   = 34;   // cảm biến chuyển động (thay cho cảm biến IR)

MFRC522 rfid(RFID_SS, RFID_RST);
LiquidCrystal_I2C lcd(0x27, 16, 2);   // địa chỉ I2C 0x27, màn 16 cột x 2 dòng
Servo cong;

// ---------- "Cơ sở dữ liệu" tạm thời (các tuần sau chuyển lên Node-RED) ----------
const int CA_HIEN_TAI = 1;            // ca thi đang diễn ra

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

// ---------- Hàm tiện ích ----------
void hienThi(String dong1, String dong2) {
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(dong1);
  lcd.setCursor(0, 1);
  lcd.print(dong2);
}

void manHinhCho() {
  hienThi("N21 - CONG THI", "Moi quet the...");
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

// Thẻ hợp lệ: mở cổng, chờ sinh viên đi qua rồi đóng lại
void moCong(const char* ten) {
  hienThi("MOI VAO", ten);
  digitalWrite(LED_XANH, HIGH);
  tone(COI, 2000, 150);        // 1 tiếng bíp ngắn
  cong.write(90);              // mở cổng

  // Chờ PIR báo sinh viên đã đi qua, tối đa 10 giây
  unsigned long batDau = millis();
  bool daQua = false;
  while (millis() - batDau < 10000) {
    if (digitalRead(PIR_PIN) == HIGH) {
      daQua = true;
      break;
    }
    delay(50);
  }
  Serial.println(daQua ? "   PIR: sinh vien da di qua -> dong cong" : "   Het 10 giay -> tu dong cong");
  delay(1000);
  cong.write(0);               // đóng cổng
  digitalWrite(LED_XANH, LOW);
}

// Thẻ không hợp lệ: LED đỏ nháy + còi kêu, cổng giữ đóng
void baoLoi(String dong1, String dong2, int soTiengBip) {
  hienThi(dong1, dong2);
  for (int k = 0; k < soTiengBip; k++) {
    digitalWrite(LED_DO, HIGH);
    tone(COI, 800);
    delay(250);
    digitalWrite(LED_DO, LOW);
    noTone(COI);
    delay(150);
  }
  digitalWrite(LED_DO, HIGH);
  delay(1500);
  digitalWrite(LED_DO, LOW);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_XANH, OUTPUT);
  pinMode(LED_DO, OUTPUT);
  pinMode(PIR_PIN, INPUT);

  SPI.begin();                 // SCK 18, MISO 19, MOSI 23
  rfid.PCD_Init();

  lcd.init();
  lcd.backlight();

  cong.setPeriodHertz(50);
  cong.attach(SERVO_PIN, 500, 2400);
  cong.write(0);               // cổng đóng khi khởi động

  manHinhCho();
  Serial.println("He thong san sang. Quet the de thu!");
}

void loop() {
  // Chưa có thẻ mới thì chờ
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(50);
    return;
  }

  String uid = docUID();
  Serial.print("Quet the: ");
  Serial.println(uid);

  int i = timSinhVien(uid);
  if (i < 0) {
    Serial.println("   -> THE LA (khong co trong danh sach)");
    baoLoi("THE KHONG HOP LE", "Lien he giam thi", 3);
  } else if (danhSach[i].ca != CA_HIEN_TAI) {
    Serial.println("   -> SAI CA THI");
    baoLoi("SAI CA THI!", String("Ca dang ky: ") + danhSach[i].ca, 3);
  } else if (danhSach[i].daVao) {
    Serial.println("   -> DA DIEM DANH ROI");
    baoLoi("DA DIEM DANH", danhSach[i].ten, 1);
  } else {
    danhSach[i].daVao = true;
    Serial.println("   -> HOP LE, MO CONG");
    moCong(danhSach[i].ten);
  }

  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
  manHinhCho();
}
