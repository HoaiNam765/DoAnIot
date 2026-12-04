"""
N21 - Camera AI (camera ao thay ESP32-CAM) cho cong thi RFID + Camera AI

Chay tren laptop co webcam. Dung chung topic voi ESP32-CAM that:
  n21/cam01/capture  (Node-RED -> camera) {"ma_yc": "...", "mssv": "N21_01"}  : chup + xac minh khuon mat
  n21/cam01/photo    (camera -> Node-RED) {"ma_yc","mssv","co_mat","khop","diem","giong_nhat","anh"}
  n21/cam01/enroll   (Node-RED -> camera) {"mssv": "N21_01", "so_anh": 20}   : chup dataset dang ky
  n21/cam01/enrolled (camera -> Node-RED) {"mssv","ok","so_anh","loi"}
  n21/cam01/status   online / offline (LWT, retained)

AI: YuNet (phat hien khuon mat) + SFace (trich dac trung 128 chieu, so sanh cosine) cua OpenCV.
Anh khuon mat chi luu tren may (dataset/, NodeRED_N21/anh_chup/); MQTT chi gui MSSV + diem.

Cach chay (trong thu muc CameraAI_N21):
  .venv\\Scripts\\python camera_ao.py                 # webcam 0, co cua so xem truoc
  .venv\\Scripts\\python camera_ao.py --camera 1      # chon webcam khac
  .venv\\Scripts\\python camera_ao.py --anh mau.jpg   # dung anh tinh thay webcam (kiem thu)
Bam phim q tren cua so (hoac Ctrl+C) de thoat.
"""
import argparse
import json
import queue
import random
import re
import time
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
import paho.mqtt.client as mqtt
from nhan_dien_tu_dong import NhanDienTuDong
from dang_ky_khuon_mat import DangKyKhuonMat
from webcam import Webcam

try:
    cv2.utils.logging.setLogLevel(cv2.utils.logging.LOG_LEVEL_ERROR)  # an canh bao dnn cua OpenCV 5
except Exception:
    pass

THU_MUC = Path(__file__).resolve().parent
MODEL_PHAT_HIEN = THU_MUC / "models" / "face_detection_yunet_2023mar.onnx"
MODEL_NHAN_DIEN = THU_MUC / "models" / "face_recognition_sface_2021dec.onnx"
THU_MUC_DATASET = THU_MUC / "dataset"        # dataset/<mssv>/01.jpg ... (anh mat da can chinh 112x112)
THU_MUC_MAU = THU_MUC / "embeddings"         # embeddings/<mssv>.npy (N x 128 dac trung)

TOPIC_GOC = "n21/cam01"
NGUONG_COSINE = 0.363      # nguong khuyen nghi cua SFace (cosine >= 0.363 -> cung nguoi)
THOI_GIAN_CHUP_S = 4.0     # xac minh: tim khuon mat toi da 4 giay
THOI_GIAN_DANG_KY_S = 25.0 # dang ky: toi da 25 giay de chup du so anh
KHOANG_CACH_ANH_S = 0.35   # dang ky: moi anh cach nhau it nhat 0.35 giay


def gio():
    return datetime.now().strftime("%H:%M:%S")


class NhanDienKhuonMat:
    """Bao boc YuNet + SFace cua OpenCV."""

    def __init__(self):
        self.phat_hien = cv2.FaceDetectorYN.create(str(MODEL_PHAT_HIEN), "", (320, 320), 0.8, 0.3, 5000)
        self.nhan_dien = cv2.FaceRecognizerSF.create(str(MODEL_NHAN_DIEN), "")
        self.mau = {}  # mssv -> vector dac trung trung binh (da chuan hoa)
        self.nap_mau()

    def nap_mau(self):
        self.mau = {}
        THU_MUC_MAU.mkdir(exist_ok=True)
        for f in THU_MUC_MAU.glob("*.npy"):
            cac_vector = np.load(f)
            tb = cac_vector.mean(axis=0)
            self.mau[f.stem] = (tb / np.linalg.norm(tb)).astype(np.float32)
        print(f"[{gio()}] Da nap mau khuon mat: {sorted(self.mau) or 'chua co'}")

    def tim_mat(self, khung):
        """Tra ve khuon mat lon nhat (mang 15 so cua YuNet) hoac None."""
        h, w = khung.shape[:2]
        self.phat_hien.setInputSize((w, h))
        _, mat = self.phat_hien.detect(khung)
        self.so_mat = 0 if mat is None else len(mat)
        if mat is None or len(mat) == 0:
            return None
        return max(mat, key=lambda m: m[2] * m[3])

    def dac_trung(self, khung, mat):
        """Can chinh khuon mat ve 112x112 va trich vector 128 chieu (da chuan hoa)."""
        anh_mat = self.nhan_dien.alignCrop(khung, mat)
        v = self.nhan_dien.feature(anh_mat).flatten()
        return anh_mat, (v / np.linalg.norm(v)).astype(np.float32)

    def diem(self, v, mssv):
        return float(np.dot(v, self.mau[mssv])) if mssv in self.mau else None

    def giong_nhat(self, v):
        if not self.mau:
            return None, None
        ds = {m: float(np.dot(v, c)) for m, c in self.mau.items()}
        m = max(ds, key=ds.get)
        return m, ds[m]


XANH = (129, 185, 16)   # BGR cua #10B981
DO = (77, 72, 229)      # BGR cua #E5484D


def ve_khung(khung, mat, mau=XANH):
    if mat is not None:
        x, y, w, h = [int(t) for t in mat[:4]]
        cv2.rectangle(khung, (x, y), (x + w, y + h), mau, 2)
    return khung


def main():
    ap = argparse.ArgumentParser(description="N21 Camera AI (camera ao)")
    ap.add_argument("--camera", type=int, default=0, help="so thu tu webcam (mac dinh 0)")
    ap.add_argument("--anh", help="dung anh tinh thay webcam (kiem thu)")
    ap.add_argument("--broker", default="broker.hivemq.com")
    ap.add_argument("--port", type=int, default=1883)
    ap.add_argument("--nguong", type=float, default=NGUONG_COSINE, help="nguong cosine de coi la cung nguoi")
    ap.add_argument("--thu-muc-anh", default=str(THU_MUC.parent / "NodeRED_N21" / "anh_chup"),
                    help="noi luu anh chup khi xac minh (Node-RED phuc vu tai /anh/)")
    ap.add_argument("--khong-cua-so", action="store_true", help="khong mo cua so xem truoc")
    args = ap.parse_args()

    thu_muc_anh = Path(args.thu_muc_anh)
    thu_muc_anh.mkdir(parents=True, exist_ok=True)
    THU_MUC_DATASET.mkdir(exist_ok=True)
    ai = NhanDienKhuonMat()

    # ---------- Nguon anh ----------
    if args.anh:
        anh_tinh = cv2.imread(args.anh)
        if anh_tinh is None:
            raise SystemExit(f"Khong doc duoc anh {args.anh}")
        cam = None
        print(f"[{gio()}] Dung anh tinh: {args.anh}")
    else:
        # Webcam tự hồi phục: mất hình quá 3 s thì tự mở lại; chưa mở được thì vẫn chạy và thử lại mỗi 3 s
        cam = Webcam(lambda: cv2.VideoCapture(args.camera, cv2.CAP_DSHOW), log=lambda s: print(f"[{gio()}] {s}"))
        if cam.dang_mo:
            print(f"[{gio()}] Da mo webcam {args.camera}")

    def doc_khung():
        if cam is None:
            return anh_tinh.copy()
        return cam.doc()

    # ---------- MQTT ----------
    hang_doi = queue.Queue()
    lenh_tu_dong = queue.Queue()
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"n21-cam01-{random.randint(0, 0xFFFFFF):06x}")
    client.will_set(f"{TOPIC_GOC}/status", "offline", qos=1, retain=True)

    def khi_ket_noi(c, userdata, flags, rc, props=None):
        print(f"[{gio()}] MQTT ket noi {args.broker}: {rc}")
        c.publish(f"{TOPIC_GOC}/status", "online", qos=1, retain=True)
        c.subscribe([(f"{TOPIC_GOC}/capture", 1), (f"{TOPIC_GOC}/enroll", 1), (f"{TOPIC_GOC}/auto", 1)])

    def khi_nhan_tin(c, userdata, m):
        try:
            noi_dung = json.loads(m.payload.decode("utf-8"))
        except Exception:
            print(f"[{gio()}] Tin khong phai JSON tren {m.topic}")
            return
        if not isinstance(noi_dung, dict):
            return
        loai = m.topic.rsplit("/", 1)[-1]
        if loai == 'auto':
            lenh_tu_dong.put(noi_dung)
        else:
            print(f"[{gio()}] [MQTT nhan] {m.topic} {noi_dung}")
            hang_doi.put((loai, noi_dung))

    client.on_connect = khi_ket_noi
    client.on_message = khi_nhan_tin
    client.reconnect_delay_set(1, 10)
    client.connect_async(args.broker, args.port, keepalive=30)
    client.loop_start()

    def gui(topic, du_lieu):
        client.publish(f"{TOPIC_GOC}/{topic}", json.dumps(du_lieu, ensure_ascii=False), qos=1)
        if topic not in ('auto_status', 'enroll_status'):
            print(f"[{gio()}] [MQTT gui] {TOPIC_GOC}/{topic} {du_lieu}")

    # ---------- Vong lap chinh (khong chan, cua so luon cap nhat) ----------
    viec = None          # viec dang lam: dict(loai, han, ...)
    tu_dong = NhanDienTuDong(thu_muc_anh, args.nguong)
    dang_ky = DangKyKhuonMat(thu_muc_anh, THU_MUC_DATASET, THU_MUC_MAU)
    dong_trang_thai = "Cho lenh tu Node-RED..."
    try:
        while True:
            while not lenh_tu_dong.empty():
                nd = lenh_tu_dong.get()
                if str(nd.get('act', '')).startswith('enroll_'):
                    dang_ky.command(nd, gui, available=not tu_dong.session and viec is None)
                elif nd.get('act') != 'start' or not dang_ky.session:
                    tu_dong.lenh(nd, ai, gui)
            khung = doc_khung()
            tu_dong.tick(ai, gui, khung is not None, viec is not None or bool(dang_ky.session))
            if khung is None:
                dang_ky.tick(None, None, ai, gui)
                time.sleep(0.05)
                continue
            mat = ai.tim_mat(khung)
            dang_ky.tick(khung, mat, ai, gui)
            bay_gio = time.time()

            if viec is None and not hang_doi.empty():
                loai, nd = hang_doi.get()
                if dang_ky.session:
                    if loai == 'capture':
                        gui('photo', {'ma_yc': nd.get('ma_yc'), 'mssv': nd.get('mssv'), 'khop': False,
                                      'co_mat': False, 'loi': 'Camera dang dang ky khuon mat'})
                    else:
                        gui('enrolled', {'mssv': nd.get('mssv'), 'ok': False, 'loi': 'Camera dang duoc su dung'})
                    continue
                if loai == "capture":
                    viec = {"loai": "capture", "han": bay_gio + THOI_GIAN_CHUP_S, "ma_yc": nd.get("ma_yc"), "mssv": nd.get("mssv")}
                    dong_trang_thai = f"Xac minh {nd.get('mssv')}: nhin vao camera"
                elif loai == "enroll" and nd.get("mssv"):
                    mssv = str(nd["mssv"]).strip()
                    if not re.fullmatch(r'[A-Za-z0-9_-]{1,64}', mssv):
                        gui('enrolled', {'mssv': mssv, 'ok': False, 'loi': 'MSSV chi gom chu, so, gach duoi hoac gach ngang'})
                        continue
                    thu_muc = THU_MUC_DATASET / mssv
                    thu_muc.mkdir(parents=True, exist_ok=True)
                    for f in thu_muc.glob("*.jpg"):
                        f.unlink()
                    viec = {"loai": "enroll", "han": bay_gio + THOI_GIAN_DANG_KY_S, "mssv": mssv,
                            "can": int(nd.get("so_anh", 20)), "vector": [], "lan_cuoi": 0.0, "thu_muc": thu_muc}

            if viec and viec["loai"] == "capture":
                if mat is not None or bay_gio > viec["han"]:
                    kq = {"ma_yc": viec["ma_yc"], "mssv": viec["mssv"], "co_mat": mat is not None,
                          "khop": False, "diem": None, "giong_nhat": None, "anh": None}
                    ten_anh = f"{datetime.now():%Y%m%d_%H%M%S}_{viec['mssv']}.jpg"
                    mau_khung = DO
                    if mat is not None:
                        _, v = ai.dac_trung(khung, mat)
                        d = ai.diem(v, viec["mssv"])
                        gn, dgn = ai.giong_nhat(v)
                        kq["diem"] = round(d, 3) if d is not None else None
                        kq["khop"] = d is not None and d >= args.nguong
                        if gn and gn != viec["mssv"] and dgn >= args.nguong:
                            kq["giong_nhat"] = gn
                        if d is None:
                            kq["loi"] = "chua co mau khuon mat cua " + str(viec["mssv"])
                        mau_khung = XANH if kq["khop"] else DO
                    anh_luu = ve_khung(khung.copy(), mat, mau_khung)
                    nhan = f"{viec['mssv']} {'KHOP' if kq['khop'] else 'KHONG KHOP'} {kq['diem'] if kq['diem'] is not None else '-'}"
                    cv2.putText(anh_luu, nhan, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, mau_khung, 2)
                    cv2.putText(anh_luu, datetime.now().strftime("%Y-%m-%d %H:%M:%S"), (10, anh_luu.shape[0] - 12),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
                    cv2.imwrite(str(thu_muc_anh / ten_anh), anh_luu)
                    kq["anh"] = ten_anh
                    gui("photo", kq)
                    dong_trang_thai = f"{viec['mssv']}: {'KHOP' if kq['khop'] else 'KHONG KHOP'} ({kq['diem']})"
                    viec = None

            elif viec and viec["loai"] == "enroll":
                if mat is not None and bay_gio - viec["lan_cuoi"] >= KHOANG_CACH_ANH_S:
                    anh_mat, v = ai.dac_trung(khung, mat)
                    viec["vector"].append(v)
                    viec["lan_cuoi"] = bay_gio
                    cv2.imwrite(str(viec["thu_muc"] / f"{len(viec['vector']):02d}.jpg"), anh_mat)
                dong_trang_thai = f"Dang ky {viec['mssv']}: {len(viec['vector'])}/{viec['can']} anh - xoay nhe dau"
                if len(viec["vector"]) >= viec["can"] or bay_gio > viec["han"]:
                    so = len(viec["vector"])
                    if so >= max(5, viec["can"] // 2):
                        np.save(THU_MUC_MAU / f"{viec['mssv']}.npy", np.stack(viec["vector"]))
                        ai.nap_mau()
                        gui("enrolled", {"mssv": viec["mssv"], "ok": True, "so_anh": so})
                        dong_trang_thai = f"Da luu khuon mat {viec['mssv']} ({so} anh)"
                    else:
                        gui("enrolled", {"mssv": viec["mssv"], "ok": False, "so_anh": so, "loi": "khong du anh co khuon mat"})
                        dong_trang_thai = f"Dang ky {viec['mssv']} that bai ({so} anh)"
                    viec = None

            tu_dong.busy = viec is not None or bool(dang_ky.session)
            tu_dong.xu_ly(khung, mat, ai, gui)
            if tu_dong.session and viec is None:
                dong_trang_thai = f"Nhan dien tu dong - ca {tu_dong.ma_ca} - moi lan mot nguoi"

            if not args.khong_cua_so:
                hien = ve_khung(khung.copy(), mat)
                cv2.rectangle(hien, (0, 0), (hien.shape[1], 34), (14, 23, 38), -1)
                cv2.putText(hien, "N21 Camera AI - " + dong_trang_thai, (8, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
                cv2.imshow("N21 Camera AI (q de thoat)", hien)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break
            else:
                time.sleep(0.03)
    except KeyboardInterrupt:
        pass
    finally:
        client.publish(f"{TOPIC_GOC}/status", "offline", qos=1, retain=True).wait_for_publish(3)
        client.loop_stop()
        client.disconnect()
        if cam is not None:
            cam.release()
        cv2.destroyAllWindows()
        print(f"[{gio()}] Da tat camera AI")


if __name__ == "__main__":
    main()
