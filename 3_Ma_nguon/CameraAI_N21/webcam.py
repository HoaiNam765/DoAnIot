"""Webcam tự hồi phục (04/12/2026).

Mất hình liên tục quá `cho_s` giây (rút cáp, webcam bị ứng dụng khác chiếm, driver treo) thì giải phóng
và mở lại; chưa mở được thì cứ `cho_s` giây thử lại một lần. Camera AI vẫn chạy trong lúc chờ: Node-RED
thấy camera chưa sẵn sàng và tự báo CAMERA_LOI cho lượt quẹt thẻ, không cần ai khởi động lại chương trình.
"""
import time


class Webcam:
    def __init__(self, mo, cho_s=3.0, dong_ho=time.monotonic, log=print):
        self.mo = mo                # hàm mở webcam, trả về đối tượng có isOpened(), read(), release()
        self.cho_s = cho_s
        self.dong_ho = dong_ho
        self.log = log
        self.cam = None
        self.so_lan_mo_lai = 0
        self.so_lan_that_bai = 0
        self.lan_co_hinh = dong_ho()
        self.lan_thu_mo = dong_ho()
        self._mo(lan_dau=True)

    @property
    def dang_mo(self):
        return self.cam is not None

    def _giai_phong(self):
        if self.cam is not None:
            try:
                self.cam.release()
            except Exception:
                pass
        self.cam = None

    def _mo(self, lan_dau=False):
        self.lan_thu_mo = self.dong_ho()
        self._giai_phong()
        try:
            cam = self.mo()
        except Exception as e:      # driver lỗi: coi như chưa mở được
            cam = None
            self.log(f"Loi khi mo webcam: {e}")
        if cam is not None and cam.isOpened():
            self.cam = cam
            self.lan_co_hinh = self.dong_ho()
            if not lan_dau:
                self.so_lan_mo_lai += 1
                self.log(f"Da mo lai webcam (lan {self.so_lan_mo_lai})")
            self.so_lan_that_bai = 0
            return True
        if cam is not None:
            try:
                cam.release()
            except Exception:
                pass
        self.so_lan_that_bai += 1
        if self.so_lan_that_bai == 1 or self.so_lan_that_bai % 10 == 0:   # không in dồn dập mỗi 3 giây
            self.log(f"Chua mo duoc webcam (lan thu {self.so_lan_that_bai}), {self.cho_s:g} s nua thu lai")
        return False

    def doc(self):
        """Trả về khung hình, hoặc None khi chưa có hình (tự mở lại nếu mất hình quá cho_s giây)."""
        bay_gio = self.dong_ho()
        if self.cam is not None:
            ok, khung = self.cam.read()
            if ok and khung is not None:
                self.lan_co_hinh = bay_gio
                return khung
            if bay_gio - self.lan_co_hinh >= self.cho_s and bay_gio - self.lan_thu_mo >= self.cho_s:
                self.log(f"Mat hinh tu webcam qua {self.cho_s:g} s -> mo lai")
                self._mo()
        elif bay_gio - self.lan_thu_mo >= self.cho_s:
            self._mo()
        return None

    def release(self):
        self._giai_phong()
