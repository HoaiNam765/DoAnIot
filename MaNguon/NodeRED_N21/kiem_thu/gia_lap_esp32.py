"""
N21 - Gia lap ESP32 (firmware v4) de kiem thu Node-RED khi KHONG mo Wokwi.
Gui ma the len n21/gate01/rfid dung dinh dang v4 va in lenh Node-RED tra ve tren n21/gate01/cmd.

Chay (dung Python cua CameraAI_N21):
  ..\\..\\CameraAI_N21\\.venv\\Scripts\\python gia_lap_esp32.py 01:02:03:04 11:22:33:44 55:66:77:88 AA:BB:CC:DD
  ..\\..\\CameraAI_N21\\.venv\\Scripts\\python gia_lap_esp32.py --cho 15 01:02:03:04   # cho lau hon khi bat xac minh khuon mat
Luu y: day chi la cong cu kiem thu; minh chung bao cao phai chup tu Wokwi.
"""
import argparse
import json
import random
import threading
import time

import paho.mqtt.client as mqtt

ap = argparse.ArgumentParser()
ap.add_argument("uid", nargs="+", help="ma the, vd 01:02:03:04")
ap.add_argument("--cong", default="gate01")
ap.add_argument("--cho", type=float, default=5.0, help="so giay cho lenh cho moi the")
ap.add_argument("--broker", default="broker.hivemq.com")
args = ap.parse_args()

lenh = {}
co_lenh = threading.Event()


def khi_ket_noi(c, u, f, rc, p=None):
    c.subscribe(f"n21/{args.cong}/cmd", 1)


def khi_nhan(c, u, m):
    nd = json.loads(m.payload)
    print(f"   <- cmd {nd}")
    if nd.get("act") != "wait":
        lenh.update(nd)
        co_lenh.set()


c = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2, client_id=f"n21-gialap-{random.randint(0, 0xFFFFFF):06x}")
c.on_connect = khi_ket_noi
c.on_message = khi_nhan
c.connect(args.broker, 1883, 30)
c.loop_start()
time.sleep(2)

for i, uid in enumerate(args.uid, start=1):
    ma_yc = random.randint(1000, 9999)
    co_lenh.clear()
    lenh.clear()
    print(f"-> rfid {{'uid': '{uid}', 'ma_yc': {ma_yc}}}")
    c.publish(f"n21/{args.cong}/rfid", json.dumps({"uid": uid, "ma_yc": ma_yc}), qos=1)
    if not co_lenh.wait(args.cho):
        print("   (het gio cho -> ESP32 that se chuyen sang che do du phong)")
    elif lenh.get("ma_yc") != ma_yc:
        print("   (lenh khong dung ma_yc -> ESP32 bo qua)")
    time.sleep(1)

c.loop_stop()
c.disconnect()
