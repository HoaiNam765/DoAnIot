import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
from dang_ky_khuon_mat import DangKyKhuonMat


class AI:
    so_mat = 1
    def dac_trung(self, *_):
        return np.zeros((112,112,3), dtype=np.uint8), np.ones(128, dtype=np.float32)
    def nap_mau(self): pass


class EnrollTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.enroll = DangKyKhuonMat(self.root, self.root/'dataset', self.root/'models')
        self.events = []
        self.gui = lambda t,p:self.events.append((t,p))
        self.ai = AI()
        self.frame = np.zeros((100,100,3), dtype=np.uint8)
        self.face = np.array([10,10,30,30])
        self.enroll.command({'act':'enroll_preview_start','session':'p1'}, self.gui)

    def capture(self):
        self.enroll.command({'act':'enroll_capture','session':'p1','request':'r1','mssv':'SV01'}, self.gui)

    def test_preview_never_enrolls_until_capture_and_never_emits_attendance(self):
        for _ in range(5): self.enroll.tick(self.frame,self.face,self.ai,self.gui)
        self.assertTrue((self.root/'enroll_preview.jpg').exists())
        self.assertFalse((self.root/'models').exists())
        self.assertTrue(all(t=='enroll_status' for t,_ in self.events))

    def test_capture_success_duplicate_command_and_old_lease(self):
        self.capture()
        with patch('dang_ky_khuon_mat.time.monotonic') as clock:
            for i in range(20):
                clock.return_value=i*.4+10
                self.enroll.tick(self.frame,self.face,self.ai,self.gui)
        self.assertEqual(self.enroll.result['state'],'success')
        self.assertEqual(len(list((self.root/'dataset'/'SV01').glob('*.jpg'))),20)
        self.assertEqual(np.load(self.root/'models'/'SV01.npy').shape,(20,128))
        self.capture()
        self.assertIsNone(self.enroll.job)
        self.enroll.deadline=0
        self.enroll.tick(None,None,self.ai,self.gui)
        self.assertIsNone(self.enroll.session)

    def test_cancel_and_timeout_preserve_previous_model(self):
        folder=self.root/'models';folder.mkdir();old=folder/'SV01.npy';old.write_bytes(b'old-model')
        self.capture();self.enroll.tick(self.frame,self.face,self.ai,self.gui)
        self.enroll.command({'act':'enroll_preview_stop','session':'p1'},self.gui)
        self.assertEqual(old.read_bytes(),b'old-model')
        self.assertEqual(self.enroll.result['state'],'cancelled')
        self.enroll.command({'act':'enroll_preview_start','session':'p2'},self.gui)
        self.enroll.command({'act':'enroll_capture','session':'p2','request':'r2','mssv':'SV01'},self.gui)
        self.enroll.job['deadline']=0
        self.enroll.tick(None,None,self.ai,self.gui)
        self.assertEqual(self.enroll.result['state'],'error')
        self.assertEqual(old.read_bytes(),b'old-model')

    def test_multiple_faces_and_invalid_requests(self):
        self.enroll.command({'act':'enroll_capture','session':'p1','request':'bad','mssv':'../bad'},self.gui)
        self.assertIsNone(self.enroll.job)
        self.capture();self.ai.so_mat=2
        self.enroll.tick(self.frame,self.face,self.ai,self.gui)
        self.assertEqual(self.enroll.job['count'],0)
        self.enroll.command({'act':'enroll_preview_stop','session':'other'},self.gui)
        self.assertEqual(self.enroll.session,'p1')


if __name__ == '__main__': unittest.main()
