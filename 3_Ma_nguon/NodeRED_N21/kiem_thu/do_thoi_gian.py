"""Đo thời gian phản hồi và tỷ lệ nhận diện của hệ thống N21 qua MQTT.

Chạy song song trong lúc demo (trong thư mục NodeRED_N21):
    ..\\CameraAI_N21\\.venv\\Scripts\\python.exe kiem_thu\\do_thoi_gian.py
    ..\\CameraAI_N21\\.venv\\Scripts\\python.exe kiem_thu\\do_thoi_gian.py --nguoi N21_01

Từ 21/11/2026 cổng chỉ mở khi quẹt thẻ + khuôn mặt khớp chủ thẻ, nên hai chỉ số chính là:
  the_lenh       Quẹt thẻ -> lệnh mở/từ chối (gồm thời gian xác minh mặt)   rfid.ma_yc = cmd.ma_yc
  chup_xac_minh  Yêu cầu chụp -> kết quả xác minh 1:1                        capture.ma_yc = photo.ma_yc
Hai chỉ số của chế độ nhận diện 1:N cũ (đã tắt mở cổng) vẫn giữ nhưng sẽ không có số liệu:
  nhan_dien_mo   Camera nhận diện -> lệnh mở cổng (face_open)    recognized gần nhất, trong 5 s
  mo_ack         Lệnh mở cổng -> ESP32 xác nhận đã mở            face_open.ma_lenh = ack.ma_lenh
Mốc thời gian lấy tại laptop khi bản tin đi qua broker, nên đã gồm thời gian truyền mạng.

--nguoi <MSSV>: người thật đang đứng trước camera khi quẹt thẻ.
Mỗi kết quả xác minh 1:1 (photo) được chấm: quẹt thẻ của chính mình mà khớp = đúng,
quẹt thẻ người khác mà không khớp = đúng; ngược lại là sai; không thấy mặt tính riêng.
Dừng bằng Ctrl+C: in bảng thống kê và lưu CSV vào kiem_thu/ket_qua_do/.
"""
import argparse
import csv
import json
import os
import statistics
import sys
import threading
import time
import uuid
from datetime import datetime

import paho.mqtt.client as mqtt

TEN_CHI_SO = {
    "the_lenh": "Quẹt thẻ -> lệnh mở/từ chối",
    "chup_xac_minh": "Yêu cầu chụp -> kết quả xác minh 1:1",
    "nhan_dien_mo": "Camera nhận diện -> lệnh mở cổng",
    "mo_ack": "Lệnh mở cổng -> ESP32 xác nhận",
}


class DoThoiGian:
    def __init__(self, goc, nguoi=None):
        self.goc = goc
        self.nguoi = nguoi
        self.khoa = threading.Lock()
        self.mau = []                      # (thời điểm, chỉ số, ms, ghi chú)
        self.cho_the = {}                  # ma_yc -> mốc quẹt thẻ
        self.cho_chup = {}                 # ma_yc -> mốc yêu cầu chụp
        self.cho_ack = {}                  # ma_lenh -> mốc lệnh mở
        self.nhan_dien_cuoi = None         # mốc recognized có MSSV gần nhất
        self.dem = {"dung": 0, "sai": 0, "khong_nhan": 0}
        self.diem_dung = []
        self.xac_minh = {"dung": 0, "sai": 0, "khong_thay": 0}   # chấm kết quả xác minh 1:1
        self.diem_khop = []

    def topics(self):
        g = self.goc
        return [f"{g}/gate01/rfid", f"{g}/gate01/cmd", f"{g}/gate01/ack",
                f"{g}/cam01/capture", f"{g}/cam01/photo", f"{g}/cam01/recognized"]

    def ghi(self, chi_so, giay, ghi_chu=""):
        ms = round(giay * 1000, 1)
        self.mau.append((datetime.now().strftime("%Y-%m-%d %H:%M:%S"), chi_so, ms, ghi_chu))
        print(f"[{datetime.now():%H:%M:%S}] {TEN_CHI_SO[chi_so]}: {ms:.0f} ms {ghi_chu}".rstrip(), flush=True)

    def xu_ly(self, topic, du_lieu, bay_gio=None):
        """Xử lý một bản tin; bay_gio = time.perf_counter() lúc nhận (để kiểm thử)."""
        t = time.perf_counter() if bay_gio is None else bay_gio
        try:
            p = json.loads(du_lieu)
        except (ValueError, TypeError):
            return
        if not isinstance(p, dict):
            return
        duoi = topic[len(self.goc) + 1:] if topic.startswith(self.goc + "/") else topic
        with self.khoa:
            if duoi == "gate01/rfid":
                if "ma_yc" in p and "ket_qua" not in p:      # bỏ bản tin chế độ dự phòng
                    self.cho_the[str(p["ma_yc"])] = t
            elif duoi == "gate01/cmd":
                act = p.get("act")
                ma = str(p.get("ma_yc")) if p.get("ma_yc") is not None else None
                if act in ("open", "deny") and ma in self.cho_the:
                    self.ghi("the_lenh", t - self.cho_the.pop(ma), f"({act})")
                elif act == "face_open" and p.get("ma_lenh"):
                    if self.nhan_dien_cuoi is not None and t - self.nhan_dien_cuoi <= 5:
                        self.ghi("nhan_dien_mo", t - self.nhan_dien_cuoi)
                        self.nhan_dien_cuoi = None
                    self.cho_ack.setdefault(p["ma_lenh"], t)
            elif duoi == "gate01/ack":
                if p.get("act") == "face_open" and p.get("ma_lenh") in self.cho_ack:
                    bat_dau = self.cho_ack.pop(p["ma_lenh"])
                    self.ghi("mo_ack", t - bat_dau, f"({p.get('result')})")
            elif duoi == "cam01/capture":
                if p.get("ma_yc"):
                    self.cho_chup[str(p["ma_yc"])] = t
            elif duoi == "cam01/photo":
                ma = str(p.get("ma_yc"))
                if ma in self.cho_chup:
                    kq = "khớp" if p.get("khop") else ("không thấy mặt" if not p.get("co_mat") else "không khớp")
                    self.ghi("chup_xac_minh", t - self.cho_chup.pop(ma), f"({kq})")
                if self.nguoi and p.get("mssv"):
                    the_cua_minh = p["mssv"] == self.nguoi
                    if not p.get("co_mat"):
                        loai = "khong_thay"
                    else:
                        loai = "dung" if the_cua_minh == bool(p.get("khop")) else "sai"
                        if p.get("khop") and isinstance(p.get("diem"), (int, float)):
                            self.diem_khop.append(float(p["diem"]))
                    self.xac_minh[loai] += 1
                    print(f"[{datetime.now():%H:%M:%S}] Xác minh: thẻ của {p['mssv']}, "
                          f"{'khớp' if p.get('khop') else 'không khớp'} (điểm {p.get('diem')}) -> {loai}", flush=True)
            elif duoi == "cam01/recognized":
                mssv = p.get("mssv")
                if mssv:
                    self.nhan_dien_cuoi = t
                if self.nguoi:
                    if not mssv:
                        loai = "dung" if self.nguoi == "KHONG_CO" else "khong_nhan"
                    elif mssv == self.nguoi:
                        loai = "dung"
                        if isinstance(p.get("diem"), (int, float)):
                            self.diem_dung.append(float(p["diem"]))
                    else:
                        loai = "sai"
                    self.dem[loai] += 1
                    print(f"[{datetime.now():%H:%M:%S}] Nhận diện: {mssv or 'không rõ'}"
                          f" (điểm {p.get('diem')}) -> {loai}", flush=True)

    def tong_ket(self):
        dong = []
        for khoa, ten in TEN_CHI_SO.items():
            ms = [m[2] for m in self.mau if m[1] == khoa]
            if ms:
                dong.append((ten, len(ms), round(statistics.mean(ms)), round(min(ms)), round(max(ms)),
                             round(statistics.median(ms))))
            else:
                dong.append((ten, 0, None, None, None, None))
        return dong

    def in_tong_ket(self):
        print("\n=== Thời gian phản hồi (ms) ===")
        print(f"{'Chỉ số':40} {'Số lần':>6} {'TB':>7} {'Nhỏ nhất':>9} {'Lớn nhất':>9} {'Trung vị':>9}")
        for ten, n, tb, nho, lon, tv in self.tong_ket():
            if n:
                print(f"{ten:40} {n:>6} {tb:>7} {nho:>9} {lon:>9} {tv:>9}")
            else:
                print(f"{ten:40} {0:>6} {'-':>7} {'-':>9} {'-':>9} {'-':>9}")
        if self.nguoi:
            tong = sum(self.xac_minh.values())
            diem = f", điểm TB khi khớp {statistics.mean(self.diem_khop):.3f}" if self.diem_khop else ""
            print(f"\n=== Xác minh 1:1 với người thật = {self.nguoi} ===")
            print(f"Tổng {tong}: đúng {self.xac_minh['dung']}, sai {self.xac_minh['sai']}, "
                  f"không thấy mặt {self.xac_minh['khong_thay']}{diem}")
            if sum(self.dem.values()):
                diem1n = f", điểm TB {statistics.mean(self.diem_dung):.3f}" if self.diem_dung else ""
                print(f"(Chế độ 1:N cũ) Tổng {sum(self.dem.values())}: đúng {self.dem['dung']}, sai người {self.dem['sai']}, "
                      f"không nhận diện {self.dem['khong_nhan']}{diem1n}")

    def luu_csv(self, thu_muc):
        os.makedirs(thu_muc, exist_ok=True)
        ten = os.path.join(thu_muc, f"do_{datetime.now():%Y%m%d_%H%M%S}.csv")
        with open(ten, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f)
            w.writerow(["thoi_diem", "chi_so", "ms", "ghi_chu"])
            w.writerows(self.mau)
            w.writerow([])
            w.writerow(["chi_so", "so_lan", "trung_binh_ms", "nho_nhat_ms", "lon_nhat_ms", "trung_vi_ms"])
            w.writerows(self.tong_ket())
            if self.nguoi:
                w.writerow([])
                w.writerow(["nguoi_that", "xac_minh_dung", "xac_minh_sai", "khong_thay_mat", "diem_tb_khi_khop"])
                w.writerow([self.nguoi, self.xac_minh["dung"], self.xac_minh["sai"], self.xac_minh["khong_thay"],
                            round(statistics.mean(self.diem_khop), 3) if self.diem_khop else ""])
                if sum(self.dem.values()):
                    w.writerow(["nguoi_that_1N", "dung", "sai_nguoi", "khong_nhan_dien", "diem_tb_khi_dung"])
                    w.writerow([self.nguoi, self.dem["dung"], self.dem["sai"], self.dem["khong_nhan"],
                                round(statistics.mean(self.diem_dung), 3) if self.diem_dung else ""])
        return ten


def main():
    ap = argparse.ArgumentParser(description="Đo thời gian phản hồi hệ thống N21 qua MQTT")
    ap.add_argument("--broker", default="broker.hivemq.com")
    ap.add_argument("--port", type=int, default=1883)
    ap.add_argument("--goc", default="n21", help="tiền tố topic (mặc định n21)")
    ap.add_argument("--nguoi", help="MSSV người thật trước camera, hoặc KHONG_CO")
    ap.add_argument("--thoi-gian", type=float, default=0, help="tự dừng sau số giây này (0 = đến khi Ctrl+C)")
    ap.add_argument("--chup", help="tự gửi yêu cầu xác minh 1:1 với mẫu của MSSV này (không cần quẹt thẻ)")
    ap.add_argument("--so-lan", type=int, default=10, help="số lần chụp khi dùng --chup")
    ap.add_argument("--cach", type=float, default=4, help="số giây giữa hai lần chụp khi dùng --chup")
    ap.add_argument("--ra", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "ket_qua_do"))
    args = ap.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    do = DoThoiGian(args.goc, args.nguoi)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"n21-do-{uuid.uuid4().hex[:8]}")
    da_ket_noi = threading.Event()

    def khi_ket_noi(c, userdata, flags, reason_code, properties):
        c.subscribe([(t, 0) for t in do.topics()])
        print(f"Đã kết nối {args.broker}, đang nghe {args.goc}/... (Ctrl+C để dừng)", flush=True)
        da_ket_noi.set()

    def tu_chup():
        # Gửi yêu cầu chụp thẳng cho camera, như Node-RED làm khi có người quẹt thẻ
        if not da_ket_noi.wait(20):
            print("Không kết nối được broker, không gửi yêu cầu chụp.", flush=True)
            return
        time.sleep(1)
        for i in range(args.so_lan):
            ma = f"do-{i + 1}-{uuid.uuid4().hex[:6]}"
            client.publish(f"{args.goc}/cam01/capture", json.dumps({"ma_yc": ma, "mssv": args.chup}), qos=1)
            print(f"[{datetime.now():%H:%M:%S}] Lần {i + 1}/{args.so_lan}: yêu cầu so mặt với mẫu {args.chup}", flush=True)
            time.sleep(args.cach)

    client.on_connect = khi_ket_noi
    client.on_message = lambda c, u, m: do.xu_ly(m.topic, m.payload.decode("utf-8", "replace"))
    client.connect(args.broker, args.port, keepalive=30)
    client.loop_start()
    luong_chup = None
    if args.chup:
        luong_chup = threading.Thread(target=tu_chup, daemon=True)
        luong_chup.start()
    try:
        bat_dau = time.monotonic()
        while not args.thoi_gian or time.monotonic() - bat_dau < args.thoi_gian:
            if luong_chup is not None and not luong_chup.is_alive() and not args.thoi_gian:
                time.sleep(3)          # chờ kết quả của lần chụp cuối rồi tự dừng
                break
            time.sleep(0.2)
    except KeyboardInterrupt:
        pass
    finally:
        client.loop_stop()
        client.disconnect()
    do.in_tong_ket()
    print("\nĐã lưu:", do.luu_csv(args.ra))


if __name__ == "__main__":
    main()
