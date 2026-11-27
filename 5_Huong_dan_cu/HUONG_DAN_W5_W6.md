# Hướng dẫn chạy Tuần 5–6: Node-RED + SQLite + Dashboard + Camera AI

Toàn bộ chạy trên laptop của Nam (máy chủ). Có 3 phần, mỗi phần mở **một cửa sổ PowerShell riêng**:

| Phần | Thư mục | Vai trò |
|---|---|---|
| Node-RED | `NodeRED_N21\` | Tầng 3: tra SQLite, áp luật, ghi log, gửi lệnh. Tầng 4: Dashboard |
| Camera AI | `CameraAI_N21\` | Webcam + AI nhận diện khuôn mặt (thay ESP32-CAM) |
| ESP32 | `Wokwi_N21_VSCode\` | Firmware **v4** chạy trên Wokwi trong VS Code |

## Bước 1: Chạy Node-RED

```powershell
cd C:\IOT\Project\NodeRED_N21
npm start
```

- Trình soạn flow: http://127.0.0.1:1880
- Dashboard: http://127.0.0.1:1880/dashboard
  - Tài khoản giám thị: `giamthi`
  - Mật khẩu thử nằm ở mục `mat_khau_thu` trong `NodeRED_N21\bi_mat.json`
- Lần chạy đầu, Node-RED tự tạo `n21.db` gồm 6 bảng, 3 sinh viên mẫu (3 thành viên nhóm, MSSV tạm `N21_01..03`) và 2 ca thi demo cho hôm nay.

## Bước 2: Chạy Camera AI

```powershell
cd C:\IOT\Project\CameraAI_N21
.venv\Scripts\python camera_ao.py
```

- Cửa sổ "N21 Camera AI" hiện hình webcam. Bấm `q` để tắt.
- Máy khác chưa có `.venv` thì tạo trước:
  ```powershell
  python -m venv .venv
  .venv\Scripts\pip install -r requirements.txt
  ```

## Bước 3: Chạy ESP32 v4 trên Wokwi (VS Code)

Mở thư mục `Wokwi_N21_VSCode`, bấm **Build** rồi `F1` → **Wokwi: Start Simulator**.

## Bước 4: Đăng ký khuôn mặt (mỗi người 1 lần)

1. Vào Dashboard, trang **Quản lý thi**, mục "Đăng ký khuôn mặt". Nhập MSSV (vd `N21_01`) rồi bấm **Bắt đầu chụp**.
2. Người đó nhìn thẳng webcam, xoay nhẹ đầu khoảng 10 giây. Camera chụp 20 ảnh và lưu vào `CameraAI_N21\dataset\N21_01\`.
3. Bảng Sinh viên đổi cột Khuôn mặt thành "Đã có".

Chỉ chụp người đã đồng ý. Ảnh chỉ lưu trên laptop, không gửi lên mạng.

## Bước 5: Thử các luật

1. Trang **Giám sát cổng**: bật công tắc **Xác minh khuôn mặt** (cần camera đang chạy).
2. Trang **Quản lý thi** → "Đặt lại ca demo": nhập số phút ca 1 đã bắt đầu.
   - `-10`: ca bắt đầu 10 phút nữa → **HOP_LE**.
   - `5`: trễ 5 phút → **MUON**, vẫn vào.
   - `20`: trễ 20 phút → **QUA_MUON**, bị từ chối.
3. Quẹt thẻ trên Wokwi và xem LCD, Serial, Dashboard.

| Thẻ | Chủ thẻ | Kết quả mong đợi |
|---|---|---|
| Blue `01:02:03:04` | Đặng Hoài Nam (ca 1) | `HOP_LE` / `MUON`; bật xác minh thì LCD "NHIN VAO CAMERA" rồi mở cổng nếu đúng mặt |
| Green `11:22:33:44` | Bùi Phụ Nhiên (ca 1) | Như trên |
| Yellow `55:66:77:88` | Nguyễn Nhật Trường (ca 2) | `SAI_CA`, LCD "Ca 2 luc hh:mm" |
| Red `AA:BB:CC:DD` | không có | `THE_LA` + cảnh báo |
| Blue lần 2 | | `DA_DIEM_DANH` |
| Blue nhưng người khác đứng trước camera | | `SAI_NGUOI` + cảnh báo "NGHI THI HO" |
| Blue nhưng che camera | | `KHONG_THAY_MAT` |
| Blue khi tắt camera AI | | Sau 10 s: `CAMERA_LOI` + cảnh báo |
| Tắt Node-RED rồi quẹt thẻ | | Sau 5 s ESP32 tự dùng danh sách dự phòng, LCD "DU PHONG" |

## Telegram (tùy chọn)

Dán `token` của bot (tạo bằng BotFather) và `chat_id` vào mục `telegram` của `NodeRED_N21\bi_mat.json`, rồi chạy lại Node-RED. Các cảnh báo sẽ gửi về Telegram:
- Thẻ lạ, sai người, camera lỗi.
- Thiết bị mất kết nối.
- Ca thi bắt đầu / kết thúc.

## Thử Node-RED khi chưa mở Wokwi

```powershell
cd C:\IOT\Project\NodeRED_N21\kiem_thu
..\..\CameraAI_N21\.venv\Scripts\python gia_lap_esp32.py 01:02:03:04 55:66:77:88 AA:BB:CC:DD
```

Script giả lập ESP32 v4 (gửi mã thẻ, in lệnh nhận về). Chỉ dùng để kiểm tra; **ảnh minh chứng báo cáo phải chụp từ Wokwi**.

## Ảnh cần chụp cho báo cáo (lưu vào `Anh_Tuan5_6\`)

1. `anh1_flow.png`: tab "W5 - Xu ly cong thi" trong trình soạn Node-RED.
2. `anh2_csdl.png`: Dashboard → bảng Sinh viên / Ca thi / Đăng ký.
3. `anh3_luat.png`: Wokwi LCD "MUON x PHUT" và Serial nhận lệnh từ Node-RED.
4. `anh4_lich_su.png`: Dashboard → Giám sát: bảng lịch sử có HOP_LE / MUON / SAI_CA / THE_LA.
5. `anh5_dang_ky_mat.png`: cửa sổ Camera AI lúc chụp dataset + thông báo "Đã lưu khuôn mặt".
6. `anh6_xac_minh.png`: quẹt thẻ, ô "Lần quẹt gần nhất" có ảnh và KHOP.
7. `anh7_bat_thuong.png`: SAI_NGUOI hoặc CAMERA_LOI kèm cảnh báo.
