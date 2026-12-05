import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from nhan_dien_tu_dong import NhanDienTuDong


class AI:
    mau = {'N21_01': None, 'N21_02': None}
    so_mat = 1
    scores = {'N21_01': .85, 'N21_02': .2}
    def nap_mau(self): pass
    def dac_trung(self, *_): return None, None
    def diem(self, _, mssv): return self.scores[mssv]


class AutoTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.auto = NhanDienTuDong(Path(self.temp.name))
        self.ai = AI()
        self.events = []
        self.gui = lambda topic, p: self.events.append((topic, p))
        self.frame = np.zeros((100, 100, 3), dtype=np.uint8)
        self.face = np.array([10, 10, 30, 30])
        self.auto.lenh({'act': 'start', 'session': 's1', 'ma_ca': 10}, self.ai, self.gui)
    def recognized(self): return [p for t, p in self.events if t == 'recognized']
    def frames(self, count=3):
        for _ in range(count): self.auto.xu_ly(self.frame, self.face, self.ai, self.gui)
    def test_stable_face_emits_once_then_rescans_after_leaving(self):
        self.frames(2)
        self.assertEqual(len(self.recognized()), 0)
        self.frames(10)
        self.assertEqual(len(self.recognized()), 1)
        self.assertEqual(self.recognized()[0]['mssv'], 'N21_01')
        self.auto.xu_ly(self.frame, None, self.ai, self.gui)
        self.auto.mat_luc -= 2
        self.auto.xu_ly(self.frame, None, self.ai, self.gui)
        self.frames()
        self.assertEqual(len(self.recognized()), 2)
    def test_ambiguous_and_multiple_faces_never_identify(self):
        self.ai.scores = {'N21_01': .85, 'N21_02': .83}
        self.frames()
        self.assertFalse(self.recognized()[0]['khop'])
        self.auto.reset_luot()
        self.ai.so_mat = 2
        self.frames()
        self.assertIsNone(self.recognized()[-1]['mssv'])
    def test_expiry_stop_and_renew(self):
        self.frames()
        self.auto.lenh({'act': 'start', 'session': 's1', 'ma_ca': 10}, self.ai, self.gui)
        self.frames()
        self.assertEqual(len(self.recognized()), 1)
        self.auto.han = 0
        self.auto.tick(self.ai, self.gui, True, False)
        self.assertIsNone(self.auto.session)
        self.frames()
        self.assertEqual(len(self.recognized()), 1)
    def test_enrollment_busy_does_not_emit_attendance(self):
        self.auto.tick(self.ai, self.gui, True, True)
        self.frames(6)
        self.assertEqual(len(self.recognized()), 0)


if __name__ == '__main__': unittest.main()
