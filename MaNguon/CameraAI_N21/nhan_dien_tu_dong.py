"""Nhận diện 1:N theo phiên do giám thị bật; một sự kiện cho mỗi lượt xuất hiện."""
import time
import uuid
from datetime import datetime
import cv2


class NhanDienTuDong:
    def __init__(self, thu_muc_anh, nguong=0.363):
        self.thu_muc_anh = thu_muc_anh
        self.nguong = max(0.363, nguong)
        self.session = None
        self.ma_ca = None
        self.han = 0
        self.lan_status = 0
        self.lan_preview = 0
        self.frame_ok = False
        self.busy = False
        self.reset_luot()

    def reset_luot(self):
        self.ung_vien = None
        self.so_khung = 0
        self.da_gui = None
        self.mat_luc = None

    def status(self, ai, gui):
        gui('auto_status', {'version': 3, 'session': self.session, 'models': sorted(ai.mau),
                            'frame_ok': self.frame_ok, 'busy': self.busy})
        self.lan_status = time.monotonic()

    def lenh(self, nd, ai, gui):
        act = nd.get('act')
        if act == 'start' and isinstance(nd.get('session'), str):
            if self.session != nd['session']:
                self.reset_luot()
                ai.nap_mau()
            self.session = nd['session']
            self.ma_ca = nd.get('ma_ca')
            self.han = time.monotonic() + min(20000, max(1000, int(nd.get('ttl_ms', 20000)))) / 1000
        elif act == 'stop' and nd.get('session') == self.session:
            self.session = None
            self.reset_luot()
        self.status(ai, gui)

    def tick(self, ai, gui, frame_ok, busy):
        self.frame_ok = frame_ok
        self.busy = busy
        if self.session and time.monotonic() > self.han:
            self.session = None
            self.reset_luot()
        if time.monotonic() - self.lan_status > 3:
            self.status(ai, gui)

    def xu_ly(self, khung, mat, ai, gui):
        if not self.session:
            return
        now = time.monotonic()
        if now - self.lan_preview > 0.4:
            # Ghi JPEG cục bộ, Dashboard lấy qua API được bảo vệ đăng nhập.
            preview = khung.copy()
            if mat is not None:
                x, y, w, h = [int(v) for v in mat[:4]]
                cv2.rectangle(preview, (x, y), (x+w, y+h), (16, 185, 129), 2)
            if preview.shape[1] > 800:
                preview = cv2.resize(preview, (800, int(preview.shape[0]*800/preview.shape[1])))
            temp = self.thu_muc_anh / 'camera_preview.tmp.jpg'
            if cv2.imwrite(str(temp), preview, [cv2.IMWRITE_JPEG_QUALITY, 75]):
                try:
                    temp.replace(self.thu_muc_anh / 'camera_preview.jpg')
                except PermissionError:
                    pass  # Trình duyệt có thể đang đọc ảnh trên Windows.
            self.lan_preview = now
        if self.busy:
            return
        if mat is None:
            self.ung_vien = None
            self.so_khung = 0
            if self.mat_luc is None:
                self.mat_luc = now
            elif now - self.mat_luc > 1.2:
                self.da_gui = None
            return
        self.mat_luc = None
        # Không chọn tùy ý một người nếu trong khung có nhiều khuôn mặt.
        if getattr(ai, 'so_mat', 1) != 1:
            ten, diem = None, 0.0
        else:
            _, v = ai.dac_trung(khung, mat)
            scores = sorted(((m, ai.diem(v, m)) for m in ai.mau), key=lambda p: p[1], reverse=True)
            ten, diem = scores[0] if scores else (None, 0.0)
            if diem < self.nguong or (len(scores) > 1 and diem-scores[1][1] < 0.05):
                ten = None
        key = ten or '__khong_ro__'
        if key != self.ung_vien:
            self.ung_vien, self.so_khung = key, 1
        else:
            self.so_khung += 1
        if self.so_khung < 3 or self.da_gui == key:
            return
        self.da_gui = key
        anh = None
        if ten:
            anh = f"auto_{datetime.now():%Y%m%d_%H%M%S}_{uuid.uuid4().hex[:8]}.jpg"
            cv2.imwrite(str(self.thu_muc_anh / anh), khung)
        gui('recognized', {'session': self.session, 'ma_ca': self.ma_ca, 'ma_yc': uuid.uuid4().hex,
                           'ts': int(time.time()*1000), 'mssv': ten, 'khop': bool(ten),
                           'diem': round(float(diem), 4), 'anh': anh})
