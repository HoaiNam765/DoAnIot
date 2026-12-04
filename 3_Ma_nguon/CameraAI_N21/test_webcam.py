"""Kiểm thử webcam.py: tự mở lại khi mất hình, thử lại khi chưa mở được (không cần webcam thật)."""
import unittest

from webcam import Webcam


class DongHo:
    def __init__(self):
        self.t = 100.0

    def __call__(self):
        return self.t


class CamGia:
    """Webcam giả: `hinh` là danh sách True/False cho từng lần read()."""

    def __init__(self, mo_duoc=True, hinh=None):
        self.mo_duoc = mo_duoc
        self.hinh = list(hinh or [])
        self.da_giai_phong = False

    def isOpened(self):
        return self.mo_duoc

    def read(self):
        ok = self.hinh.pop(0) if self.hinh else True
        return (ok, "khung") if ok else (False, None)

    def release(self):
        self.da_giai_phong = True


def tao(cac_cam, dong_ho):
    goi = []

    def mo():
        cam = cac_cam[min(len(goi), len(cac_cam) - 1)]
        goi.append(cam)
        return cam
    return Webcam(mo, cho_s=3.0, dong_ho=dong_ho, log=lambda s: None), goi


class TestWebcam(unittest.TestCase):
    def test_doc_binh_thuong(self):
        dh = DongHo()
        w, goi = tao([CamGia()], dh)
        self.assertTrue(w.dang_mo)
        self.assertEqual(w.doc(), "khung")
        self.assertEqual(len(goi), 1)

    def test_mat_hinh_qua_3s_thi_mo_lai(self):
        dh = DongHo()
        cu = CamGia(hinh=[False] * 50)
        moi = CamGia()
        w, goi = tao([cu, moi], dh)
        dh.t += 1
        self.assertIsNone(w.doc())
        dh.t += 1.5
        self.assertIsNone(w.doc())
        self.assertEqual(len(goi), 1, "chưa đủ 3 s thì chưa mở lại")
        dh.t += 1
        self.assertIsNone(w.doc())
        self.assertEqual(len(goi), 2, "mất hình 3,5 s thì mở lại")
        self.assertTrue(cu.da_giai_phong)
        self.assertEqual(w.so_lan_mo_lai, 1)
        self.assertEqual(w.doc(), "khung", "webcam mới có hình")

    def test_khong_mo_duoc_thi_thu_lai_moi_3s(self):
        dh = DongHo()
        hong = CamGia(mo_duoc=False)
        w, goi = tao([hong, hong, CamGia()], dh)
        self.assertFalse(w.dang_mo)
        self.assertIsNone(w.doc())
        self.assertEqual(len(goi), 1)
        dh.t += 3
        self.assertIsNone(w.doc())
        self.assertEqual(len(goi), 2, "3 s sau thử lại")
        dh.t += 1
        w.doc()
        self.assertEqual(len(goi), 2, "chưa tới 3 s thì không thử")
        dh.t += 2
        w.doc()
        self.assertEqual(len(goi), 3)
        self.assertTrue(w.dang_mo)
        self.assertEqual(w.doc(), "khung")

    def test_ham_mo_bao_loi_khong_lam_dung_chuong_trinh(self):
        dh = DongHo()

        def mo():
            raise RuntimeError("driver loi")
        w = Webcam(mo, cho_s=3.0, dong_ho=dh, log=lambda s: None)
        self.assertFalse(w.dang_mo)
        dh.t += 3
        self.assertIsNone(w.doc())

    def test_release(self):
        dh = DongHo()
        cam = CamGia()
        w, _ = tao([cam], dh)
        w.release()
        self.assertTrue(cam.da_giai_phong)
        self.assertFalse(w.dang_mo)


if __name__ == "__main__":
    unittest.main()
