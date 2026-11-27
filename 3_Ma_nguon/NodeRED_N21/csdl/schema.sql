-- N21 - Cong thi RFID + Camera AI: co so du lieu SQLite (file NodeRED_N21/n21.db)
-- Node-RED tu chay doan nay khi khoi dong (node "Khoi tao CSDL"); file nay de doc va dua vao bao cao.

-- Sinh viên: thẻ RFID và trạng thái đăng ký khuôn mặt
CREATE TABLE IF NOT EXISTS sinh_vien (
    mssv            TEXT PRIMARY KEY,
    ho_ten          TEXT NOT NULL,
    uid             TEXT UNIQUE,              -- mã thẻ RFID, dạng 01:02:03:04
    da_dang_ky_mat  INTEGER NOT NULL DEFAULT 0 -- 1 = camera AI đã lưu khuôn mặt
);

-- Phòng thi: mỗi phòng gắn với một cổng (ESP32)
CREATE TABLE IF NOT EXISTS phong_thi (
    ma_phong  TEXT PRIMARY KEY,
    ten_phong TEXT,
    ma_cong   TEXT NOT NULL                   -- gate01 = cổng trong mô phỏng Wokwi
);

-- Ca thi: môn, ngày, giờ, phòng
CREATE TABLE IF NOT EXISTS ca_thi (
    ma_ca        INTEGER PRIMARY KEY AUTOINCREMENT,
    ten_mon      TEXT NOT NULL,
    ngay         TEXT NOT NULL,               -- YYYY-MM-DD
    gio_bat_dau  TEXT NOT NULL,               -- HH:MM
    gio_ket_thuc TEXT NOT NULL,               -- HH:MM
    ma_phong     TEXT NOT NULL REFERENCES phong_thi(ma_phong)
);

-- Đăng ký dự thi: sinh viên nào thi ca nào
CREATE TABLE IF NOT EXISTS dang_ky_thi (
    ma_ca INTEGER NOT NULL REFERENCES ca_thi(ma_ca),
    mssv  TEXT    NOT NULL REFERENCES sinh_vien(mssv),
    PRIMARY KEY (ma_ca, mssv)
);

-- Lịch sử điểm danh (log sự kiện): mọi lần quẹt thẻ / mở cổng từ xa
CREATE TABLE IF NOT EXISTS diem_danh (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    thoi_gian  TEXT NOT NULL,                 -- YYYY-MM-DD HH:MM:SS (giờ máy)
    ma_cong    TEXT,
    uid        TEXT,
    mssv       TEXT,
    ma_ca      INTEGER,
    ket_qua    TEXT NOT NULL,                 -- HOP_LE, MUON, THE_LA, SAI_CA, SAI_PHONG, QUA_MUON,
                                              -- DA_DIEM_DANH, SAI_NGUOI, KHONG_THAY_MAT, CAMERA_LOI, MO_TU_XA, DU_PHONG
    ghi_chu    TEXT,
    diem_giong REAL,                          -- độ giống khuôn mặt (SFace, cosine)
    anh        TEXT                           -- tên file ảnh trong NodeRED_N21/anh_chup
);

-- Lịch sử trạng thái thiết bị (online/offline) cho cổng và camera
CREATE TABLE IF NOT EXISTS trang_thai_thiet_bi (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    thoi_gian  TEXT NOT NULL,
    thiet_bi   TEXT NOT NULL,                 -- gate01 / cam01
    trang_thai TEXT NOT NULL                  -- online / offline
);

-- Dữ liệu mẫu (chỉ thêm khi chưa có). MSSV tạm N21_01..03, sửa lại trên Dashboard.
INSERT OR IGNORE INTO phong_thi VALUES ('A104', 'Phong A104', 'gate01');
INSERT OR IGNORE INTO phong_thi VALUES ('A105', 'Phong A105', 'gate02');
INSERT OR IGNORE INTO sinh_vien (mssv, ho_ten, uid) VALUES ('N21_01', 'Đặng Hoài Nam',      '01:02:03:04');
INSERT OR IGNORE INTO sinh_vien (mssv, ho_ten, uid) VALUES ('N21_02', 'Bùi Phụ Nhiên',      '11:22:33:44');
INSERT OR IGNORE INTO sinh_vien (mssv, ho_ten, uid) VALUES ('N21_03', 'Nguyễn Nhật Trường', '55:66:77:88');
-- Thẻ Red AA:BB:CC:DD cố ý không có trong bảng -> THE_LA
