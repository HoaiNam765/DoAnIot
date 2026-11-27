"""Preview và chụp đăng ký có lease; không phát sự kiện mở cổng."""
import re
import time
import cv2
import numpy as np


class DangKyKhuonMat:
    def __init__(self, preview_dir, dataset_dir, model_dir):
        self.preview_dir, self.dataset_dir, self.model_dir = preview_dir, dataset_dir, model_dir
        self.session = None
        self.deadline = 0
        self.last_preview = 0
        self.last_status = 0
        self.job = None
        self.result = None
        self.seen_requests = []

    def status(self, gui):
        p = {'session': self.session, 'job': self.result}
        if self.job:
            p['job'] = {k: self.job[k] for k in ('request', 'mssv', 'count', 'total', 'state', 'text')}
        gui('enroll_status', p)
        self.last_status = time.monotonic()

    def cancel(self, gui):
        if self.job:
            self.result = {k: self.job[k] for k in ('request', 'mssv', 'count', 'total')}
            self.result.update(state='cancelled', text='Đã hủy chụp. Mẫu khuôn mặt cũ được giữ nguyên.')
        self.job = None
        self.session = None
        self.status(gui)

    def command(self, p, gui, available=True):
        act = p.get('act')
        if act == 'enroll_preview_start' and available and isinstance(p.get('session'), str):
            if self.session and self.session != p['session']:
                return
            if not self.session:
                self.result = None
            self.session = p['session']
            self.deadline = time.monotonic() + 20
        elif act == 'enroll_preview_stop' and p.get('session') == self.session:
            self.cancel(gui)
        elif act == 'enroll_capture' and self.session and p.get('session') == self.session and available:
            request, mssv = p.get('request'), str(p.get('mssv', ''))
            if not isinstance(request, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', mssv):
                return
            if self.job or request in self.seen_requests:
                return
            self.seen_requests = (self.seen_requests + [request])[-32:]
            self.result = None
            self.job = dict(request=request, mssv=mssv, count=0, total=20,
                            state='capturing', text='Nhìn thẳng camera rồi xoay nhẹ đầu.',
                            deadline=time.monotonic()+25, last=0, vectors=[], images=[])
        self.status(gui)

    def tick(self, frame, face, ai, gui):
        now = time.monotonic()
        if self.session and now > self.deadline:
            self.cancel(gui)
        if not self.session:
            return
        if frame is not None and now-self.last_preview > .4:
            preview = frame.copy()
            if face is not None:
                x, y, w, h = [int(v) for v in face[:4]]
                cv2.rectangle(preview, (x,y), (x+w,y+h), (16,185,129), 2)
            if preview.shape[1] > 800:
                preview = cv2.resize(preview, (800, int(preview.shape[0]*800/preview.shape[1])))
            temp = self.preview_dir / 'enroll_preview.tmp.jpg'
            if cv2.imwrite(str(temp), preview):
                try:
                    temp.replace(self.preview_dir / 'enroll_preview.jpg')
                except PermissionError:
                    pass
            self.last_preview = now
        j = self.job
        if j:
            if frame is None or face is None:
                j['text'] = 'Chưa thấy khuôn mặt. Hãy đứng vào giữa khung hình.'
            elif getattr(ai, 'so_mat', 0) != 1:
                j['text'] = 'Chỉ để một người trong khung hình.'
            elif now-j['last'] >= .35:
                image, vector = ai.dac_trung(frame, face)
                j['images'].append(image)
                j['vectors'].append(vector)
                j['count'] += 1
                j['last'] = now
                j['text'] = 'Đang chụp; xoay nhẹ đầu và giữ đủ ánh sáng.'
            if j['count'] >= j['total'] or now > j['deadline']:
                self.result = {k:j[k] for k in ('request','mssv','count','total')}
                if j['count'] >= j['total']:
                    try:
                        folder = self.dataset_dir / j['mssv']
                        folder.mkdir(parents=True, exist_ok=True)
                        # Chỉ ghi mẫu sau khi thu đủ ảnh; hủy/thiếu ảnh giữ nguyên dữ liệu cũ.
                        for i, image in enumerate(j['images'], 1):
                            if not cv2.imwrite(str(folder / f'{i:02d}.tmp.jpg'), image):
                                raise OSError('Không ghi được ảnh mẫu')
                        self.model_dir.mkdir(parents=True, exist_ok=True)
                        model = self.model_dir / (j['mssv']+'.tmp.npy')
                        np.save(model, np.stack(j['vectors']))
                        for i in range(1, j['total']+1):
                            (folder / f'{i:02d}.tmp.jpg').replace(folder / f'{i:02d}.jpg')
                        model.replace(self.model_dir / (j['mssv']+'.npy'))
                        ai.nap_mau()
                        self.result.update(state='success', text='Đã lưu 20 ảnh khuôn mặt.')
                    except Exception as e:
                        self.result.update(state='error', text='Không lưu được mẫu: '+str(e))
                else:
                    self.result.update(state='error', text='Chưa đủ 20 ảnh trong 25 giây. Hãy thử lại với đủ ánh sáng.')
                self.job = None
                self.status(gui)
        if now-self.last_status > .8:
            self.status(gui)
