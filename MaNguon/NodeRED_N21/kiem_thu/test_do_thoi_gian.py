"""Kiểm thử công cụ đo thời gian (không cần mạng).
Chạy trong NodeRED_N21:  ..\\CameraAI_N21\\.venv\\Scripts\\python.exe kiem_thu\\test_do_thoi_gian.py
"""
import csv
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
from do_thoi_gian import DoThoiGian  # noqa: E402


class DoThoiGianTest(unittest.TestCase):
    def test_ghep_cap_ban_tin_va_tinh_ms(self):
        d = DoThoiGian("n21", nguoi="N21_01")
        d.xu_ly("n21/gate01/rfid", '{"uid":"01:02:03:04","ma_yc":7}', 10.0)
        d.xu_ly("n21/gate01/cmd", '{"act":"wait","ma_yc":7}', 10.1)          # "wait" không phải quyết định
        d.xu_ly("n21/cam01/capture", '{"ma_yc":"cam-1","mssv":"N21_01"}', 10.2)
        d.xu_ly("n21/cam01/photo", '{"ma_yc":"cam-1","co_mat":true,"khop":true,"diem":0.8}', 10.9)
        d.xu_ly("n21/gate01/cmd", '{"act":"open","ma_yc":7,"d1":"MOI VAO"}', 11.0)
        d.xu_ly("n21/gate01/rfid", '{"uid":"01:02:03:04","ket_qua":"HOP_LE","che_do":"DU_PHONG"}', 12.0)
        d.xu_ly("n21/cam01/recognized", '{"mssv":"N21_01","khop":true,"diem":0.85}', 20.0)
        d.xu_ly("n21/gate01/cmd", '{"act":"face_open","session":"s","ma_lenh":"L1"}', 20.25)
        d.xu_ly("n21/gate01/ack", '{"act":"face_open","ma_lenh":"L1","result":"opened"}', 20.4)
        d.xu_ly("n21/cam01/recognized", '{"mssv":null,"khop":false,"diem":0.0}', 21.0)
        d.xu_ly("n21/cam01/recognized", '{"mssv":"N21_02","khop":true,"diem":0.5}', 22.0)
        ms = {k: [m[2] for m in d.mau if m[1] == k] for k in ("the_lenh", "chup_xac_minh", "nhan_dien_mo", "mo_ack")}
        self.assertEqual(ms, {"the_lenh": [1000.0], "chup_xac_minh": [700.0], "nhan_dien_mo": [250.0], "mo_ack": [150.0]})
        self.assertEqual(d.dem, {"dung": 1, "sai": 1, "khong_nhan": 1})
        with tempfile.TemporaryDirectory() as tm:
            with open(d.luu_csv(tm), encoding="utf-8-sig") as f:
                dong = list(csv.reader(f))
        self.assertEqual(dong[0], ["thoi_diem", "chi_so", "ms", "ghi_chu"])
        self.assertIn(["N21_01", "1", "1", "1", "0.85"], dong)

    def test_nguoi_chua_dang_ky_va_ban_tin_la(self):
        d = DoThoiGian("n21", nguoi="KHONG_CO")
        d.xu_ly("n21/cam01/recognized", '{"mssv":null}', 1.0)
        d.xu_ly("n21/cam01/recognized", '{"mssv":"N21_01","diem":0.4}', 2.0)
        d.xu_ly("n21/gate01/cmd", "khong phai json", 3.0)
        d.xu_ly("n21/gate01/ack", '{"act":"face_open","ma_lenh":"X","result":"opened"}', 4.0)
        self.assertEqual(d.dem, {"dung": 1, "sai": 1, "khong_nhan": 0})
        self.assertEqual(d.mau, [])

    def test_lenh_mo_qua_5_giay_khong_tinh_la_cua_lan_nhan_dien(self):
        d = DoThoiGian("n21")
        d.xu_ly("n21/cam01/recognized", '{"mssv":"N21_01"}', 1.0)
        d.xu_ly("n21/gate01/cmd", '{"act":"face_open","ma_lenh":"L"}', 7.0)
        self.assertEqual([m[1] for m in d.mau], [])


    def test_cham_xac_minh_1_1_theo_nguoi_that(self):
        d = DoThoiGian("n21", nguoi="N21_01")
        d.xu_ly("n21/cam01/photo", '{"ma_yc":"a","mssv":"N21_01","co_mat":true,"khop":true,"diem":0.8}', 1.0)   # thẻ mình, khớp
        d.xu_ly("n21/cam01/photo", '{"ma_yc":"b","mssv":"N21_02","co_mat":true,"khop":false,"diem":0.2}', 2.0)  # thẻ người khác, không khớp
        d.xu_ly("n21/cam01/photo", '{"ma_yc":"c","mssv":"N21_01","co_mat":true,"khop":false,"diem":0.3}', 3.0)  # thẻ mình mà không khớp
        d.xu_ly("n21/cam01/photo", '{"ma_yc":"d","mssv":"N21_02","co_mat":false,"khop":false}', 4.0)           # không thấy mặt
        self.assertEqual(d.xac_minh, {"dung": 2, "sai": 1, "khong_thay": 1})
        self.assertEqual(d.diem_khop, [0.8])


if __name__ == "__main__":
    unittest.main(verbosity=2)
