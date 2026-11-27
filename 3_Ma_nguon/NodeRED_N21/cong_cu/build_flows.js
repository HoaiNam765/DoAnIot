// Sinh NodeRED_N21/flows.json (W5 middleware + W6 dashboard) cho nhom N21
const fs = require('fs')
const path = require('path')
const OUT = process.argv[2] || 'flows.json'
const SCHEMA = fs.readFileSync(process.argv[3], 'utf8')

let n = 0
const id = () => (Date.now().toString(16).slice(-8) + (++n).toString(16).padStart(8, '0'))
const nodes = []
const add = (o) => { if (typeof o.x === "number") { o.x = Math.round(o.x * 1.5); o.y = Math.round(o.y * 1.15) } nodes.push(o); return o.id }

// ---------- Hàm tiện ích dùng chung (chèn đầu mỗi function node) ----------
const TI = `
// ===== Tiện ích chung (sinh tự động) =====
const pad = (x) => String(x).padStart(2, '0');
const ngayNay = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const gioNay = (d = new Date()) => pad(d.getHours()) + ':' + pad(d.getMinutes());
const thoiGian = (d = new Date()) => ngayNay(d) + ' ' + gioNay(d) + ':' + pad(d.getSeconds());
const doiPhut = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const phutSangGio = (p) => pad(Math.floor(((p % 1440) + 1440) % 1440 / 60)) + ':' + pad(((p % 60) + 60) % 60);
const khongDau = (s) => String(s || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toUpperCase();
// =========================================
`
const fn = (code) => TI + code.trim() + '\n'

// ---------- Cấu hình ----------
const broker = add({ id: id(), type: 'mqtt-broker', name: 'HiveMQ cong cong', broker: 'broker.hivemq.com', port: '1883', clientid: '', autoConnect: true, usetls: false, protocolVersion: '4', keepalive: '30', cleansession: true, autoUnsubscribe: true, birthTopic: '', birthQos: '0', birthRetain: 'false', birthPayload: '', birthMsg: {}, closeTopic: '', closeQos: '0', closeRetain: 'false', closePayload: '', closeMsg: {}, willTopic: '', willQos: '0', willRetain: 'false', willPayload: '', willMsg: {}, userProps: '', sessionExpiry: '' })
const db = add({ id: id(), type: 'sqlitedb', db: 'n21.db', mode: 'RWC' })
const uiBase = add({ id: id(), type: 'ui-base', name: 'N21 Cong thi', path: '/dashboard', appIcon: '', includeClientData: true, acceptsClientConfig: ['ui-notification', 'ui-control'], showPathInSidebar: false, headerContent: 'page', navigationStyle: 'default', titleBarStyle: 'default', showReconnectNotification: true, notificationDisplayTime: 1, showDisconnectNotification: true, allowInstall: false })
const theme = add({ id: id(), type: 'ui-theme', name: 'N21', colors: { surface: '#0E1726', primary: '#10B981', bgPage: '#F3F5F7', groupBg: '#ffffff', groupOutline: '#d9d9e0' }, sizes: { density: 'default', pagePadding: '12px', groupGap: '12px', groupBorderRadius: '6px', widgetGap: '12px' } })
const BP = [{ name: 'Default', px: '0', cols: '3' }, { name: 'Tablet', px: '576', cols: '6' }, { name: 'Small Desktop', px: '768', cols: '9' }, { name: 'Desktop', px: '1024', cols: '12' }]
const page = (name, p, icon, order) => add({ id: id(), type: 'ui-page', name, ui: uiBase, path: p, icon, layout: 'grid', theme, breakpoints: BP, order, className: '', visible: 'true', disabled: 'false' })
const group = (name, pg, width, order) => add({ id: id(), type: 'ui-group', name, page: pg, width: String(width), height: '1', order, showTitle: true, className: '', visible: 'true', disabled: 'false', groupType: 'default' })
const pGiamSat = page('Giám sát cổng', '/giam-sat', 'shield-account', 1)
const pQuanLy = page('Quản lý thi', '/quan-ly', 'database-edit', 2)
const gTrangThai = group('Trạng thái', pGiamSat, 4, 1)
const gLanCuoi = group('Lần quẹt gần nhất', pGiamSat, 4, 2)
const gDieuKhien = group('Điều khiển (giám thị)', pGiamSat, 4, 3)
const gLichSu = group('Lịch sử điểm danh (30 lần gần nhất)', pGiamSat, 12, 4)
const gSinhVien = group('Sinh viên', pQuanLy, 6, 1)
const gCaThi = group('Ca thi', pQuanLy, 6, 2)
const gDangKy = group('Đăng ký dự thi', pQuanLy, 12, 3)

// ---------- Node cơ bản ----------
let Z = null
const tab = (label, info) => { Z = add({ id: id(), type: 'tab', label, disabled: false, info }); return Z }
const W = (...outs) => outs.map((o) => (o == null ? [] : Array.isArray(o) ? o : [o]))
const comment = (name, info, x, y) => add({ id: id(), type: 'comment', z: Z, name, info: info || '', x, y, wires: [] })
const inject = (name, x, y, wires, o = {}) => add({ id: id(), type: 'inject', z: Z, name, props: [{ p: 'payload' }], repeat: o.repeat || '', crontab: '', once: !!o.once, onceDelay: o.onceDelay || '1', topic: '', payload: o.payload || '', payloadType: o.payloadType || 'date', x, y, wires: W(wires) })
// outputs = 1: wires là 1 id hoặc mảng id; outputs > 1: wires là mảng theo từng cổng ra
const func = (name, code, x, y, wires, outputs = 1) => add({ id: id(), type: 'function', z: Z, name, func: fn(code), outputs, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x, y, wires: outputs === 1 ? W(wires) : wires.map((w) => (w == null ? [] : Array.isArray(w) ? w : [w])) })
const sqlite = (name, x, y, wires, mode = 'msg.topic') => add({ id: id(), type: 'sqlite', z: Z, mydb: db, sqlquery: mode, sql: '', name, x, y, wires: W(wires) })
const mqttIn = (name, topic, datatype, x, y, wires) => add({ id: id(), type: 'mqtt in', z: Z, name, topic, qos: '1', datatype, broker, nl: false, rap: true, rh: 0, inputs: 0, x, y, wires: W(wires) })
const mqttOut = (name, x, y) => add({ id: id(), type: 'mqtt out', z: Z, name, topic: '', qos: '1', retain: '', respTopic: '', contentType: '', userProps: '', correl: '', expiry: '', broker, x, y, wires: [] })
const debug = (name, x, y, active = true) => add({ id: id(), type: 'debug', z: Z, name, active, tosidebar: true, console: false, tostatus: false, complete: 'payload', targetType: 'msg', statusVal: '', statusType: 'auto', x, y, wires: [] })
const httpReq = (name, x, y, wires) => add({ id: id(), type: 'http request', z: Z, name, method: 'use', ret: 'obj', paytoqs: 'ignore', url: '', tls: '', persist: false, proxy: '', insecureHTTPParser: false, authType: '', senderr: false, headers: [], x, y, wires: W(wires) })
const uiText = (name, label, grp, order, x, y) => add({ id: id(), type: 'ui-text', z: Z, group: grp, order, width: 0, height: 0, name, label, format: '{{msg.payload}}', layout: 'row-spread', style: false, font: '', fontSize: 16, color: '#717171', wrapText: true, className: '', value: 'payload', valueType: 'msg', x, y, wires: [] })
const uiTable = (name, grp, order, x, y) => add({ id: id(), type: 'ui-table', z: Z, group: grp, name, label: '', order, width: 0, height: 0, maxrows: 10, passthru: false, autocols: true, showSearch: true, deselect: true, selectionType: 'none', columns: [], mobileBreakpoint: 'sm', mobileBreakpointType: 'defaults', action: 'replace', className: '', x, y, wires: [[]] })
const uiForm = (name, label, grp, order, fields, submit, x, y, wires) => add({ id: id(), type: 'ui-form', z: Z, name, group: grp, label, order, width: 0, height: 0, options: fields.map(([lab, key, type, required]) => ({ label: lab, key, type, required: required !== false, rows: null })), formValue: Object.fromEntries(fields.map(([, key]) => [key, ''])), payload: '', submit, cancel: 'Xóa ô', resetOnSubmit: true, topic: 'topic', topicType: 'msg', splitLayout: '', className: '', passthru: false, dropdownOptions: [], x, y, wires: W(wires) })
const uiNotify = (name, x, y) => add({ id: id(), type: 'ui-notification', z: Z, ui: uiBase, position: 'top right', colorDefault: true, color: '#000000', displayTime: '6', showCountdown: true, outputs: 0, allowDismiss: true, dismissText: 'Đóng', allowConfirm: false, confirmText: 'OK', raw: false, className: '', name, x, y, wires: [] })

// ============================================================
// TAB 1: W5 - Middleware xử lý cổng thi (+ widget trang Giám sát)
// ============================================================
tab('W5 - Xu ly cong thi', 'Tầng 3 Middleware: nhận mã thẻ từ ESP32, tra SQLite, áp luật R1/R2/R4, (W6) xác minh khuôn mặt, gửi lệnh mở/từ chối xuống cổng, ghi log, cảnh báo.')

const notifyGS = uiNotify('Thông báo dashboard', 1480, 520)
const tgReq = httpReq('Gửi Telegram', 1480, 580, [])
const tgDebugId = debug('Kết quả Telegram', 1680, 580, false)
nodes.find((x) => x.id === tgReq).wires = [[tgDebugId]]
const tgFn = func('Soạn tin Telegram', `
// Gửi cảnh báo qua Telegram Bot. Token và chat_id đặt trong bi_mat.json (không ghi vào flow).
const tg = global.get('telegram') || {};
if (!tg.token || !tg.chat_id) {
    node.status({ fill: 'grey', shape: 'ring', text: 'chua cau hinh Telegram' });
    return null;
}
node.status({ fill: 'green', shape: 'dot', text: 'da gui ' + gioNay() });
msg.url = 'https://api.telegram.org/bot' + tg.token + '/sendMessage';
msg.method = 'POST';
msg.headers = { 'content-type': 'application/json' };
msg.payload = { chat_id: tg.chat_id, text: '[N21 Cong thi] ' + msg.payload };
return msg;
`, 1280, 580, tgReq)

// --- Khởi tạo CSDL ---
comment('① Khởi tạo CSDL + dữ liệu mẫu', 'Chạy 1 lần khi Deploy/khởi động. Tạo bảng (nếu chưa có) và ca thi demo cho hôm nay nếu chưa có ca nào.', 170, 40)
const initDebug = debug('CSDL sẵn sàng', 860, 80, false)
const caMauSql = sqlite('Tạo ca demo', 860, 140, [])
const initCheck = func('Có ca thi hôm nay chưa?', `
// Nếu hôm nay chưa có ca nào -> tạo ca demo (bắt đầu cách đây 5 phút) để test ngay
if (msg.payload.length && msg.payload[0].so_ca > 0) return null;
msg.tre_phut = 5;
return msg;
`, 660, 140, [])
const initCount = sqlite('Đếm ca hôm nay', 460, 140, initCheck)
const initAfter = func('Kiểm tra ca hôm nay', `
msg.topic = 'SELECT COUNT(*) AS so_ca FROM ca_thi WHERE ngay = $ngay';
msg.payload = [ngayNay()];
return msg;
`, 660, 80, [[initCount, initDebug]].flat())
const initSql = sqlite('Chạy schema', 460, 80, initAfter, 'batch')
inject('Khởi động', 110, 80, func('Schema + mặc định', `
// Mặc định: tắt xác minh khuôn mặt (bật trên Dashboard khi camera AI đang chạy)
if (global.get('xac_minh_mat') === undefined) global.set('xac_minh_mat', false);
msg.topic = ${JSON.stringify(SCHEMA)};
return msg;
`, 280, 80, initSql), { once: true, onceDelay: '0.5', payloadType: 'date' })

// Hàm sinh SQL tạo ca demo (dùng chung cho khởi động và nút "Đặt lại ca demo")
const DEMO_FN = `
// Ca 1: bắt đầu cách đây tre_phut phút, 120 phút, phòng A104 (cổng gate01) -> N21_01, N21_02
// Ca 2: bắt đầu sau 3 giờ -> N21_03 (thẻ Yellow) để test SAI_CA
const tre = Number(msg.tre_phut ?? (msg.payload && msg.payload.tre_phut) ?? 5) || 0;
const bay = doiPhut(gioNay());
// Không cho ca vượt qua nửa đêm: rút ngắn giờ kết thúc thay vì dời giờ bắt đầu
const bd1 = Math.max(0, Math.min(bay - tre, 1438));
const bd2 = (bay + 180 <= 1378) ? bay + 180 : Math.min(bay + 31, 1438);   // ca 2 luôn chưa mở cửa (> 30 phút nữa)
const ngay = ngayNay();
msg.topic = [
  "DELETE FROM diem_danh WHERE ma_ca IN (1, 2)",
  "DELETE FROM dang_ky_thi WHERE ma_ca IN (1, 2)",
  "DELETE FROM ca_thi WHERE ma_ca IN (1, 2)",
  "INSERT INTO ca_thi (ma_ca, ten_mon, ngay, gio_bat_dau, gio_ket_thuc, ma_phong) VALUES (1, 'Internet of Things', '" + ngay + "', '" + phutSangGio(bd1) + "', '" + phutSangGio(Math.min(bd1 + 120, 1439)) + "', 'A104')",
  "INSERT INTO ca_thi (ma_ca, ten_mon, ngay, gio_bat_dau, gio_ket_thuc, ma_phong) VALUES (2, 'Mang may tinh', '" + ngay + "', '" + phutSangGio(bd2) + "', '" + phutSangGio(Math.min(bd2 + 60, 1439)) + "', 'A104')",
  "INSERT OR IGNORE INTO dang_ky_thi VALUES (1, 'N21_01'), (1, 'N21_02'), (2, 'N21_03')"
].join(';\\n') + ';';
msg.payload = 'Ca demo: ca 1 bat dau ' + phutSangGio(bd1) + ' (tre ' + tre + ' phut), ca 2 bat dau ' + phutSangGio(bd2);
return msg;
`
const demoInit = func('SQL ca demo', DEMO_FN, 660, 200, [])
nodes.find((x) => x.id === initCheck).wires = [[demoInit]]
const demoInitSql = sqlite('Ghi ca demo', 860, 200, [initDebug], 'batch')
nodes.find((x) => x.id === demoInit).wires = [[demoInitSql]]
nodes.splice(nodes.findIndex((x) => x.id === caMauSql), 1)

// --- Luồng chính: quẹt thẻ ---
comment('② Quẹt thẻ: tra CSDL → luật R1 đúng ca, R2 đến muộn ≤15 phút, R4 lịch ca, đúng phòng → (W6) xác minh khuôn mặt → lệnh xuống cổng', 'ESP32 v4 gửi {"uid","ma_yc"} và chờ lệnh. ESP32 v3 (tự quyết) gửi thêm "ket_qua": Node-RED chỉ ghi log.', 430, 300)

const mqttCmd = mqttOut('Lệnh xuống thiết bị', 1480, 340)
const logSql = sqlite('Ghi log điểm danh', 1480, 400, [])
const lanCuoi = add({ id: id(), type: 'ui-template', z: Z, group: gLanCuoi, page: '', ui: '', name: 'Lần quẹt gần nhất', order: 1, width: 0, height: 0, head: '', format: fs.readFileSync(path.join(__dirname, 'lan_cuoi.vue'), 'utf8'), storeOutMessages: true, passthru: false, resendOnRefresh: true, templateScope: 'local', className: '', x: 1490, y: 460, wires: [[]] })

const XU_LY = func('Gửi lệnh + ghi log', `
// Nhận "quyết định" -> 1) lệnh MQTT xuống cổng  2) ghi log SQLite  3) cập nhật dashboard  4) cảnh báo
const qd = msg.payload;
const ten = khongDau(qd.ho_ten).slice(0, 16);
const caiCong = 'n21/' + (qd.ma_cong || 'gate01') + '/cmd';

// Đang chờ camera: báo ESP32 kéo dài thời gian chờ, chưa ghi log
if (qd.ket_qua === 'CHO_CAMERA') {
    node.status({ fill: 'blue', shape: 'ring', text: 'cho camera: ' + qd.mssv });
    return [{ topic: caiCong, payload: { act: 'wait', ma_yc: qd.ma_yc, d1: 'NHIN VAO CAMERA', d2: 'Dang xac minh..', them_ms: 12000 } }, null, null, null];
}

// Nội dung LCD 16x2 (không dấu, tối đa 16 ký tự; dòng 1 chừa 3 ô cho đồng hồ đếm ngược khi mở cổng)
const LCD = {
    HOP_LE:         ['MOI VAO', ten],
    MUON:           ['MUON ' + qd.tre + ' PHUT', ten],
    MO_TU_XA:       ['MOI VAO', 'MO TU XA'],
    THE_LA:         ['THE KHONG HOP LE', 'Lien he giam thi'],
    SAI_CA:         ['SAI CA THI!', qd.lcd2 || 'Khong co ca nay'],
    SAI_PHONG:      ['SAI PHONG THI!', 'Den phong ' + (qd.phong_dung || '?')],
    QUA_MUON:       ['QUA GIO VAO THI', 'Tre ' + qd.tre + ' phut'],
    DA_DIEM_DANH:   ['DA DIEM DANH', ten],
    SAI_NGUOI:      ['SAI NGUOI!', 'Goi giam thi'],
    KHONG_THAY_MAT: ['KHONG THAY MAT', 'Quet lai the'],
    CAMERA_LOI:     ['LOI CAMERA', 'Goi giam thi']
};
const MO = ['HOP_LE', 'MUON', 'MO_TU_XA'];
let lenh = null;
if (!qd.chi_ghi_log) {
    const [d1, d2] = (LCD[qd.ket_qua] || [qd.ket_qua, '']).map((s) => String(s).slice(0, 16));
    lenh = MO.includes(qd.ket_qua)
        ? { act: 'open', d1, d2 }
        : { act: 'deny', d1, d2, bip: qd.ket_qua === 'DA_DIEM_DANH' ? 1 : 3 };
    if (qd.ma_yc !== null && qd.ma_yc !== undefined) lenh.ma_yc = qd.ma_yc;
}

const now = thoiGian();
const ghiLog = {
    topic: 'INSERT INTO diem_danh (thoi_gian, ma_cong, uid, mssv, ma_ca, ket_qua, ghi_chu, diem_giong, anh) VALUES ($a, $b, $c, $d, $e, $f, $g, $h, $i)',
    payload: [now, qd.ma_cong || 'gate01', qd.uid || null, qd.mssv || null, qd.ma_ca || null, qd.ket_qua, qd.ghi_chu || '', qd.diem_giong ?? null, qd.anh || null]
};
const vao = MO.includes(qd.ket_qua);
const hienThi = { payload: { thoi_gian: now, uid: qd.uid || '-', mssv: qd.mssv, ho_ten: qd.ho_ten, ket_qua: qd.ket_qua, ghi_chu: qd.ghi_chu, anh: qd.anh || null, diem: qd.diem_giong ?? null, mau: vao ? '#10B981' : (qd.ket_qua === 'DA_DIEM_DANH' ? '#F59E0B' : '#E5484D') } };

// Cảnh báo: nghi thi hộ, camera lỗi, thẻ lạ
const CANH_BAO = { SAI_NGUOI: 'NGHI THI HO', KHONG_THAY_MAT: 'Khong thay khuon mat', CAMERA_LOI: 'Camera khong phan hoi', THE_LA: 'The la' };
let canhBao = null;
if (CANH_BAO[qd.ket_qua]) {
    canhBao = { payload: CANH_BAO[qd.ket_qua] + ' - cong ' + (qd.ma_cong || 'gate01') + ', the ' + (qd.uid || '-') + (qd.ho_ten ? ' (' + qd.ho_ten + ')' : '') + (qd.ghi_chu ? ': ' + qd.ghi_chu : '') + ' luc ' + now };
}
node.status({ fill: vao ? 'green' : 'red', shape: 'dot', text: qd.ket_qua + ' ' + (qd.mssv || qd.uid || '') });
return [lenh ? { topic: caiCong, payload: lenh } : null, ghiLog, hienThi, canhBao];
`, 1260, 400, [mqttCmd, logSql, lanCuoi, [notifyGS, tgFn]], 4)

const camOut = mqttOut('Yêu cầu chụp (cam01)', 1060, 460)
const LUAT = func('Áp luật R1 R2 R4 + phòng', `
// Đầu vào: msg.yc (yêu cầu), msg.payload = các dòng đăng ký thi hôm nay của chủ thẻ
const MO_TRUOC = 30;      // mở cửa trước giờ thi 30 phút
const TRE_TOI_DA = 15;    // R2: trễ <= 15 phút vẫn cho vào (ghi MUON), trễ hơn -> từ chối
const CHO_CAMERA_MS = 10000;
const yc = msg.yc;
const rows = msg.payload || [];
const bay = doiPhut(gioNay());
const qd = { ...yc, mssv: null, ho_ten: null, ma_ca: null, ket_qua: null, ghi_chu: '' };
const tra = () => [{ payload: qd }, null];

// Thiết bị tự quyết (firmware v3 hoặc ESP32 chạy chế độ dự phòng): chỉ ghi log
if (yc.tu_quyet) {
    if (rows.length) { qd.mssv = rows[0].mssv; qd.ho_ten = rows[0].ho_ten; }
    qd.ket_qua = yc.che_do === 'DU_PHONG' ? 'DU_PHONG' : yc.tu_quyet;
    qd.ghi_chu = 'Thiet bi tu quyet (' + yc.che_do + '): ' + yc.tu_quyet;
    qd.chi_ghi_log = true;
    return tra();
}
// Thẻ không có trong CSDL
if (!rows.length) { qd.ket_qua = 'THE_LA'; qd.ghi_chu = 'The khong co trong CSDL'; return tra(); }

const sv = rows[0];
qd.mssv = sv.mssv; qd.ho_ten = sv.ho_ten;
const cacCa = rows.filter((r) => r.ma_ca !== null);
// R4 lịch ca: chỉ các ca đang trong khung giờ (từ 30 phút trước giờ bắt đầu đến giờ kết thúc)
const dangMo = cacCa.filter((r) => bay >= doiPhut(r.gio_bat_dau) - MO_TRUOC && bay <= doiPhut(r.gio_ket_thuc));
if (!dangMo.length) {
    qd.ket_qua = 'SAI_CA';
    const sau = cacCa.filter((r) => doiPhut(r.gio_bat_dau) - MO_TRUOC > bay).sort((a, b) => doiPhut(a.gio_bat_dau) - doiPhut(b.gio_bat_dau))[0];
    qd.lcd2 = sau ? 'Ca ' + sau.ma_ca + ' luc ' + sau.gio_bat_dau : 'Hom nay ko co ca';
    qd.ghi_chu = sau ? 'Chua den gio: ca ' + sau.ma_ca + ' bat dau ' + sau.gio_bat_dau : 'Khong co ca thi dang mo';
    return tra();
}
// R1 đúng ca + đúng phòng (phòng gắn với cổng)
const ca = dangMo.find((r) => r.ma_cong === yc.ma_cong);
if (!ca) {
    qd.ma_ca = dangMo[0].ma_ca; qd.ket_qua = 'SAI_PHONG'; qd.phong_dung = dangMo[0].ma_phong;
    qd.ghi_chu = 'Ca ' + dangMo[0].ma_ca + ' thi o phong ' + dangMo[0].ma_phong;
    return tra();
}
qd.ma_ca = ca.ma_ca;
if (ca.da_vao > 0) { qd.ket_qua = 'DA_DIEM_DANH'; qd.ghi_chu = 'Da vao ca ' + ca.ma_ca; return tra(); }
// R2 đến muộn
const tre = bay - doiPhut(ca.gio_bat_dau);
qd.tre = tre;
if (tre > TRE_TOI_DA) { qd.ket_qua = 'QUA_MUON'; qd.ghi_chu = 'Tre ' + tre + ' phut (toi da ' + TRE_TOI_DA + ')'; return tra(); }
qd.ket_qua = tre > 0 ? 'MUON' : 'HOP_LE';
if (tre > 0) qd.ghi_chu = 'Tre ' + tre + ' phut';

// W6: xác minh khuôn mặt bằng camera AI (bật/tắt trên Dashboard)
if (global.get('xac_minh_mat')) {
    if (sv.da_dang_ky_mat) {
        const maCam = 'cam-' + Date.now();
        const cho = flow.get('cho_camera') || {};
        cho[maCam] = { qd, han: Date.now() + CHO_CAMERA_MS };
        flow.set('cho_camera', cho);
        return [{ payload: { ...qd, ket_qua: 'CHO_CAMERA' } }, { topic: 'n21/cam01/capture', payload: { ma_yc: maCam, mssv: sv.mssv } }];
    }
    qd.ghi_chu = (qd.ghi_chu ? qd.ghi_chu + '; ' : '') + 'Chua dang ky khuon mat';
}
return tra();
`, 860, 400, [XU_LY, camOut], 2)

const traCuu = sqlite('Tra cứu sinh viên + ca hôm nay', 650, 400, LUAT)
const chuanBi = func('Chuẩn bị tra cứu', `
const p = msg.payload;
if (!p || typeof p !== 'object' || !p.uid) { node.warn('Tin rfid khong hop le: ' + JSON.stringify(p)); return null; }
const ma_cong = (msg.topic.split('/')[1]) || 'gate01';
const yc = { uid: String(p.uid).toUpperCase(), ma_yc: p.ma_yc ?? null, ma_cong };
if (p.ket_qua) { yc.tu_quyet = p.ket_qua; yc.che_do = p.che_do || 'V3'; }
msg.yc = yc;
msg.topic = "SELECT sv.mssv, sv.ho_ten, sv.da_dang_ky_mat, c.ma_ca, c.ten_mon, c.gio_bat_dau, c.gio_ket_thuc, c.ma_phong, p.ma_cong, " +
    "(SELECT COUNT(*) FROM diem_danh d WHERE d.mssv = sv.mssv AND d.ma_ca = c.ma_ca AND d.ket_qua IN ('HOP_LE','MUON')) AS da_vao " +
    "FROM sinh_vien sv " +
    "LEFT JOIN dang_ky_thi dk ON dk.mssv = sv.mssv " +
    "LEFT JOIN ca_thi c ON c.ma_ca = dk.ma_ca AND c.ngay = $ngay " +
    "LEFT JOIN phong_thi p ON p.ma_phong = c.ma_phong " +
    "WHERE sv.uid = $uid";
msg.payload = [ngayNay(), yc.uid];
return msg;
`, 440, 400, traCuu)
mqttIn('n21/+/rfid', 'n21/+/rfid', 'json', 140, 400, chuanBi)

// Kết quả camera + hết giờ chờ
const camKq = func('Kết quả camera AI', `
// Nhận kết quả xác minh khuôn mặt từ camera ảo (Python) và chuyển thành quyết định
const p = msg.payload || {};
const cho = flow.get('cho_camera') || {};
const muc = cho[p.ma_yc];
if (!muc) { node.warn('Ket qua camera khong khop yeu cau nao (co the da het gio)'); return null; }
delete cho[p.ma_yc]; flow.set('cho_camera', cho);
const qd = { ...muc.qd, anh: p.anh || null, diem_giong: (typeof p.diem === 'number') ? Number(p.diem.toFixed(3)) : null };
if (!p.co_mat) { qd.ket_qua = 'KHONG_THAY_MAT'; qd.ghi_chu = 'Camera khong thay khuon mat'; }
else if (!p.khop) {
    qd.ket_qua = 'SAI_NGUOI';
    qd.ghi_chu = 'Mat khong khop ' + qd.mssv + ' (diem ' + (qd.diem_giong ?? '?') + ')' + (p.giong_nhat ? ', giong ' + p.giong_nhat : '');
} else {
    qd.ghi_chu = (qd.ghi_chu ? qd.ghi_chu + '; ' : '') + 'Khop khuon mat ' + qd.diem_giong;
}
return { payload: qd };
`, 860, 520, XU_LY)
mqttIn('n21/cam01/photo', 'n21/cam01/photo', 'json', 640, 520, camKq)
inject('Mỗi 1 giây', 650, 580, func('Hết giờ chờ camera', `
// Kịch bản bất thường: camera không trả lời trong 10 giây -> từ chối + cảnh báo
const cho = flow.get('cho_camera') || {};
const ra = [];
for (const k of Object.keys(cho)) {
    if (Date.now() > cho[k].han) {
        ra.push({ payload: { ...cho[k].qd, ket_qua: 'CAMERA_LOI', ghi_chu: 'Camera khong phan hoi sau 10 giay' } });
        delete cho[k];
    }
}
if (!ra.length) return null;
flow.set('cho_camera', cho);
return [ra];
`, 860, 580, XU_LY), { repeat: '1' })

// --- Lịch sử điểm danh trên dashboard ---
comment('③ Lịch sử điểm danh → bảng trên Dashboard (cập nhật sau mỗi lần ghi log và mỗi 30 s)', '', 290, 680)
const tblLichSu = uiTable('Bảng lịch sử', gLichSu, 1, 1080, 720)
const lichSuSql = sqlite('Đọc 30 log gần nhất', 860, 720, tblLichSu)
const lichSuQ = func('SQL lịch sử', `
msg.topic = "SELECT d.thoi_gian AS 'Thời gian', d.uid AS 'Thẻ', IFNULL(s.ho_ten, '-') AS 'Họ tên', IFNULL(d.mssv, '-') AS 'MSSV', IFNULL(d.ma_ca, '-') AS 'Ca', d.ket_qua AS 'Kết quả', d.ghi_chu AS 'Ghi chú', IFNULL(d.diem_giong, '') AS 'Độ giống' " +
    "FROM diem_danh d LEFT JOIN sinh_vien s ON s.mssv = d.mssv ORDER BY d.id DESC LIMIT 30";
msg.payload = [];
return msg;
`, 650, 720, lichSuSql)
nodes.find((x) => x.id === logSql).wires = [[lichSuQ]]
inject('Mỗi 30 giây', 440, 720, lichSuQ, { repeat: '30', once: true, onceDelay: '2' })
const evGS = add({ id: id(), type: 'ui-event', z: Z, ui: uiBase, name: 'Khi mở trang', x: 440, y: 760, wires: [[lichSuQ]] })

// --- Trạng thái thiết bị (R5 watchdog) ---
comment('④ Trạng thái cổng & camera (LWT online/offline) → log + cảnh báo khi mất kết nối (R5 watchdog)', '', 330, 800)
const txtCong = uiText('Cổng gate01', 'Cổng gate01', gTrangThai, 1, 1080, 820)
const txtCam = uiText('Camera cam01', 'Camera AI cam01', gTrangThai, 2, 1080, 860)
const ttSql = sqlite('Ghi trạng thái', 1080, 900, [])
const ttFn = func('Trạng thái thiết bị', `
const thietBi = msg.topic.split('/')[1];               // gate01 / cam01
const tt = String(msg.payload).trim();
const truoc = flow.get('tt_' + thietBi);
flow.set('tt_' + thietBi, tt);
const hien = { payload: (tt === 'online' ? '🟢 online' : '🔴 offline') + ' (' + gioNay() + ')' };
const ra = [thietBi === 'gate01' ? hien : null, thietBi === 'cam01' ? hien : null, null, null];
if (truoc !== tt) {
    ra[2] = { topic: 'INSERT INTO trang_thai_thiet_bi (thoi_gian, thiet_bi, trang_thai) VALUES ($a, $b, $c)', payload: [thoiGian(), thietBi, tt] };
    if (tt === 'offline' && truoc !== undefined) ra[3] = { payload: 'Thiet bi ' + thietBi + ' MAT KET NOI luc ' + thoiGian() };
}
return ra;
`, 860, 860, [txtCong, txtCam, ttSql, [notifyGS, tgFn]], 4)
mqttIn('n21/+/status', 'n21/+/status', 'utf8', 640, 860, ttFn)

// --- R4 lịch ca: ca hiện tại + thông báo bắt đầu / kết thúc ---
comment('⑤ R4 lịch ca thi: mỗi 30 s xác định ca đang diễn ra ở cổng gate01, thông báo khi ca bắt đầu / kết thúc', '', 320, 960)
const txtCa = uiText('Ca hiện tại', 'Ca hiện tại', gTrangThai, 3, 1080, 1000)
const txtSiSo = uiText('Sĩ số', 'Có mặt / đăng ký', gTrangThai, 4, 1080, 1040)
const caFn = func('Ca đang diễn ra', `
const bay = doiPhut(gioNay());
const dsCa = msg.payload || [];
const ca = dsCa.find((c) => bay >= doiPhut(c.gio_bat_dau) - 30 && bay <= doiPhut(c.gio_ket_thuc));
const da = flow.get('thong_bao_ca') || {};
const thongBao = [];
for (const c of dsCa) {
    const kBd = ngayNay() + '-bd-' + c.ma_ca, kKt = ngayNay() + '-kt-' + c.ma_ca;
    const bd = doiPhut(c.gio_bat_dau), kt = doiPhut(c.gio_ket_thuc);
    if (bay >= bd && bay <= bd + 2 && !da[kBd]) { da[kBd] = 1; thongBao.push({ payload: 'Ca ' + c.ma_ca + ' (' + c.ten_mon + ', phong ' + c.ma_phong + ') BAT DAU ' + c.gio_bat_dau + '. Da vao: ' + c.so_vao + '/' + c.so_dk }); }
    if (bay > kt && bay <= kt + 5 && !da[kKt]) { da[kKt] = 1; thongBao.push({ payload: 'Ca ' + c.ma_ca + ' (' + c.ten_mon + ') KET THUC. Co mat ' + c.so_vao + '/' + c.so_dk + ', vang ' + (c.so_dk - c.so_vao) }); }
}
flow.set('thong_bao_ca', da);
return [
    { payload: ca ? 'Ca ' + ca.ma_ca + ' · ' + ca.ten_mon + ' · ' + ca.gio_bat_dau + '–' + ca.gio_ket_thuc + ' · ' + ca.ma_phong : 'Không có ca đang mở' },
    { payload: ca ? ca.so_vao + ' / ' + ca.so_dk : '-' },
    thongBao.length ? thongBao : null
];
`, 860, 1020, [txtCa, txtSiSo, [notifyGS, tgFn]], 3)
const caSql = sqlite('Ca hôm nay của cổng', 650, 1020, caFn)
const sqlCaHomNay = func('SQL ca hôm nay', `
msg.topic = "SELECT c.ma_ca, c.ten_mon, c.gio_bat_dau, c.gio_ket_thuc, c.ma_phong, " +
    "(SELECT COUNT(*) FROM dang_ky_thi d WHERE d.ma_ca = c.ma_ca) AS so_dk, " +
    "(SELECT COUNT(DISTINCT x.mssv) FROM diem_danh x WHERE x.ma_ca = c.ma_ca AND x.ket_qua IN ('HOP_LE','MUON')) AS so_vao " +
    "FROM ca_thi c JOIN phong_thi p ON p.ma_phong = c.ma_phong WHERE c.ngay = $ngay AND p.ma_cong = $cong ORDER BY c.gio_bat_dau";
msg.payload = [ngayNay(), 'gate01'];
return msg;
`, 440, 1020, caSql)
inject('Mỗi 30 giây', 220, 1020, sqlCaHomNay, { repeat: '30', once: true, onceDelay: '3' })
nodes.find((x) => x.id === evGS).wires = [[lichSuQ, sqlCaHomNay]]

// --- Điều khiển từ dashboard ---
comment('⑥ Điều khiển từ Dashboard: mở cổng từ xa (ghi log MO_TU_XA), bật/tắt xác minh khuôn mặt', '', 300, 1120)
const btnMo = add({ id: id(), type: 'ui-button', z: Z, group: gDieuKhien, name: 'Mở cổng từ xa', label: 'Mở cổng từ xa', order: 1, width: 0, height: 0, emulateClick: false, tooltip: 'Gửi lệnh mở cổng gate01', color: '', bgcolor: '', className: '', icon: 'gate-open', iconPosition: 'left', payload: 'open', payloadType: 'str', topic: 'mo_tu_xa', topicType: 'str', buttonColor: '', textColor: '', iconColor: '', enableClick: true, enablePointerdown: false, pointerdownPayload: '', pointerdownPayloadType: 'str', enablePointerup: false, pointerupPayload: '', pointerupPayloadType: 'str', x: 150, y: 1160, wires: [[]] })
const moFn = func('Lệnh mở từ xa', `
const nguoi = (msg._client && msg._client.user && msg._client.user.username) || 'giam thi';
return { payload: { ket_qua: 'MO_TU_XA', ma_cong: 'gate01', ma_yc: null, ghi_chu: 'Mo tu Dashboard boi ' + nguoi } };
`, 400, 1160, XU_LY)
nodes.find((x) => x.id === btnMo).wires = [[moFn]]
const swMat = add({ id: id(), type: 'ui-switch', z: Z, name: 'Xác minh khuôn mặt', label: 'Xác minh khuôn mặt (camera AI)', group: gDieuKhien, order: 2, width: 0, height: 0, passthru: false, decouple: false, topic: 'xac_minh_mat', topicType: 'str', style: '', className: '', layout: 'row-spread', clickableArea: 'switch', onvalue: 'true', onvalueType: 'bool', onicon: '', oncolor: '', offvalue: 'false', offvalueType: 'bool', officon: '', offcolor: '', x: 160, y: 1220, wires: [[]] })
const swFn = func('Lưu chế độ xác minh', `
global.set('xac_minh_mat', msg.payload === true);
node.status({ fill: msg.payload ? 'green' : 'grey', shape: 'dot', text: msg.payload ? 'BAT xac minh mat' : 'TAT xac minh mat' });
return { payload: 'Xac minh khuon mat: ' + (msg.payload ? 'BAT' : 'TAT') };
`, 400, 1220, notifyGS)
nodes.find((x) => x.id === swMat).wires = [[swFn]]
inject('Đồng bộ công tắc', 160, 1270, func('Trạng thái công tắc', `
return { payload: global.get('xac_minh_mat') === true };
`, 400, 1270, swMat), { once: true, onceDelay: '2' })

// ============================================================
// TAB 2: W6 - Quản lý thi (Dashboard trang Quản lý) + đăng ký khuôn mặt
// ============================================================
tab('W6 - Quan ly thi', 'Tầng 4 Ứng dụng: quản lý sinh viên, ca thi, đăng ký dự thi; ra lệnh camera AI chụp dataset khuôn mặt.')
const notifyQL = uiNotify('Thông báo quản lý', 1240, 160)
const camOut2 = mqttOut('Lệnh camera (cam01)', 1240, 520)

// Bảng danh sách
const tblSV = uiTable('Bảng sinh viên', gSinhVien, 9, 1240, 260)
const tblCa = uiTable('Bảng ca thi', gCaThi, 9, 1240, 340)
const tblDK = uiTable('Bảng đăng ký', gDangKy, 9, 1240, 420)
const svSql = sqlite('Đọc sinh viên', 1040, 260, tblSV)
const caSql2 = sqlite('Đọc ca thi', 1040, 340, tblCa)
const dkSql = sqlite('Đọc đăng ký', 1040, 420, tblDK)
const docBang = func('SQL đọc 3 bảng', `
const sv = { topic: "SELECT mssv AS 'MSSV', ho_ten AS 'Họ tên', uid AS 'Thẻ RFID', CASE da_dang_ky_mat WHEN 1 THEN 'Đã có' ELSE 'Chưa' END AS 'Khuôn mặt' FROM sinh_vien ORDER BY mssv", payload: [] };
const ca = { topic: "SELECT c.ma_ca AS 'Mã ca', c.ten_mon AS 'Môn', c.ngay AS 'Ngày', c.gio_bat_dau || '–' || c.gio_ket_thuc AS 'Giờ', c.ma_phong AS 'Phòng', p.ma_cong AS 'Cổng' FROM ca_thi c LEFT JOIN phong_thi p ON p.ma_phong = c.ma_phong ORDER BY c.ngay DESC, c.gio_bat_dau", payload: [] };
const dk = { topic: "SELECT d.ma_ca AS 'Mã ca', c.ten_mon AS 'Môn', c.ngay || ' ' || c.gio_bat_dau AS 'Bắt đầu', d.mssv AS 'MSSV', s.ho_ten AS 'Họ tên', c.ma_phong AS 'Phòng' FROM dang_ky_thi d LEFT JOIN ca_thi c ON c.ma_ca = d.ma_ca LEFT JOIN sinh_vien s ON s.mssv = d.mssv ORDER BY d.ma_ca, d.mssv", payload: [] };
return [sv, ca, dk];
`, 840, 340, [svSql, caSql2, dkSql], 3)
inject('Mỗi 60 giây', 640, 340, docBang, { repeat: '60', once: true, onceDelay: '2' })
add({ id: id(), type: 'ui-event', z: Z, ui: uiBase, name: 'Khi mở trang', x: 640, y: 390, wires: [[docBang]] })

const ghiSql = sqlite('Ghi thay đổi', 640, 160, [])
const sauGhi = func('Báo kết quả', `
return [{ payload: msg.thong_bao || 'Da luu' }, msg];
`, 840, 160, [notifyQL, docBang], 2)
nodes.find((x) => x.id === ghiSql).wires = [[sauGhi]]

comment('Biểu mẫu trên trang Quản lý → SQL → báo kết quả + làm mới bảng', '', 260, 60)
const fSV = uiForm('Thêm / sửa sinh viên', 'Thêm / sửa sinh viên', gSinhVien, 1,
    [['MSSV', 'mssv', 'text'], ['Họ tên', 'ho_ten', 'text'], ['Mã thẻ RFID (vd 01:02:03:04)', 'uid', 'text', false]], 'Lưu sinh viên', 150, 100, [])
nodes.find((x) => x.id === fSV).wires = [[func('SQL sinh viên', `
const p = msg.payload;
msg.topic = "INSERT INTO sinh_vien (mssv, ho_ten, uid) VALUES ($a, $b, $c) ON CONFLICT(mssv) DO UPDATE SET ho_ten = excluded.ho_ten, uid = excluded.uid";
msg.payload = [String(p.mssv).trim(), String(p.ho_ten).trim(), p.uid ? String(p.uid).trim().toUpperCase() : null];
msg.thong_bao = 'Da luu sinh vien ' + msg.payload[0];
return msg;
`, 400, 100, ghiSql)]]
const fXoa = uiForm('Xóa sinh viên', 'Xóa sinh viên', gSinhVien, 2, [['MSSV cần xóa', 'mssv', 'text']], 'Xóa', 150, 160, [])
nodes.find((x) => x.id === fXoa).wires = [[func('SQL xóa sinh viên', `
const m = String(msg.payload.mssv).trim();
msg.topic = "DELETE FROM dang_ky_thi WHERE mssv = '" + m.replace(/'/g, "''") + "'; DELETE FROM sinh_vien WHERE mssv = '" + m.replace(/'/g, "''") + "';";
msg.thong_bao = 'Da xoa sinh vien ' + m;
return msg;
`, 400, 160, sqlite('Xóa (batch)', 640, 220, [sauGhi], 'batch'))]]
const fMat = uiForm('Đăng ký khuôn mặt', 'Đăng ký khuôn mặt (camera AI chụp 20 ảnh)', gSinhVien, 3, [['MSSV', 'mssv', 'text']], 'Bắt đầu chụp', 150, 520, [])
nodes.find((x) => x.id === fMat).wires = [[func('Lệnh chụp dataset', `
const m = String(msg.payload.mssv).trim();
return [{ topic: 'n21/cam01/enroll', payload: { mssv: m, so_anh: 20 } }, { payload: 'Da gui lenh chup khuon mat cho ' + m + '. Nhin thang vao webcam, xoay nhe dau.' }];
`, 400, 520, [camOut2, notifyQL], 2)]]
const datMat = func('Cập nhật đã có khuôn mặt', `
const p = msg.payload || {};
if (!p.ok) return [null, { payload: 'Chup khuon mat ' + (p.mssv || '') + ' THAT BAI: ' + (p.loi || 'khong ro') }];
return [{ topic: "UPDATE sinh_vien SET da_dang_ky_mat = 1 WHERE mssv = $a", payload: [p.mssv], thong_bao: 'Da luu khuon mat ' + p.mssv + ' (' + p.so_anh + ' anh)' }, null];
`, 400, 600, [ghiSql, notifyQL], 2)
mqttIn('n21/cam01/enrolled', 'n21/cam01/enrolled', 'json', 160, 600, datMat)

const fCa = uiForm('Tạo ca thi', 'Tạo ca thi', gCaThi, 1,
    [['Môn thi', 'ten_mon', 'text'], ['Ngày', 'ngay', 'date'], ['Giờ bắt đầu', 'gio_bat_dau', 'time'], ['Giờ kết thúc', 'gio_ket_thuc', 'time'], ['Phòng (A104 = cổng gate01)', 'ma_phong', 'text']], 'Tạo ca', 150, 280, [])
nodes.find((x) => x.id === fCa).wires = [[func('SQL ca thi', `
const p = msg.payload;
msg.topic = "INSERT INTO ca_thi (ten_mon, ngay, gio_bat_dau, gio_ket_thuc, ma_phong) VALUES ($a, $b, $c, $d, $e)";
msg.payload = [p.ten_mon, String(p.ngay).slice(0, 10), String(p.gio_bat_dau).slice(0, 5), String(p.gio_ket_thuc).slice(0, 5), String(p.ma_phong || 'A104').trim().toUpperCase()];
msg.thong_bao = 'Da tao ca thi ' + p.ten_mon + ' ngay ' + msg.payload[1];
return msg;
`, 400, 280, ghiSql)]]
const fDemo = uiForm('Đặt lại ca demo', 'Đặt lại ca demo (để test luật R2)', gCaThi, 2, [['Ca 1 bắt đầu cách đây bao nhiêu phút? (-10 = 10 phút nữa)', 'tre_phut', 'number']], 'Đặt lại', 150, 340, [])
nodes.find((x) => x.id === fDemo).wires = [[func('SQL ca demo', DEMO_FN + '', 400, 340, [])]]
const demoFn2 = nodes[nodes.length - 1]
demoFn2.func = demoFn2.func.replace("msg.payload = 'Ca demo", "msg.thong_bao = 'Ca demo")
demoFn2.wires = [[sqlite('Ghi ca demo (batch)', 640, 340, [sauGhi], 'batch')]]

const fDK = uiForm('Đăng ký dự thi', 'Đăng ký sinh viên vào ca thi', gDangKy, 1, [['Mã ca', 'ma_ca', 'number'], ['MSSV', 'mssv', 'text']], 'Đăng ký', 150, 420, [])
nodes.find((x) => x.id === fDK).wires = [[func('SQL đăng ký', `
const p = msg.payload;
msg.topic = "INSERT OR IGNORE INTO dang_ky_thi (ma_ca, mssv) VALUES ($a, $b)";
msg.payload = [Number(p.ma_ca), String(p.mssv).trim()];
msg.thong_bao = 'Da dang ky ' + msg.payload[1] + ' vao ca ' + msg.payload[0];
return msg;
`, 400, 420, ghiSql)]]
const fHuy = uiForm('Hủy đăng ký', 'Hủy đăng ký', gDangKy, 2, [['Mã ca', 'ma_ca', 'number'], ['MSSV', 'mssv', 'text']], 'Hủy', 150, 460, [])
nodes.find((x) => x.id === fHuy).wires = [[func('SQL hủy đăng ký', `
const p = msg.payload;
msg.topic = "DELETE FROM dang_ky_thi WHERE ma_ca = $a AND mssv = $b";
msg.payload = [Number(p.ma_ca), String(p.mssv).trim()];
msg.thong_bao = 'Da huy dang ky ' + msg.payload[1] + ' khoi ca ' + msg.payload[0];
return msg;
`, 400, 460, ghiSql)]]

fs.writeFileSync(OUT, JSON.stringify(nodes, null, 2))
console.log('Wrote', OUT, nodes.length, 'nodes')
