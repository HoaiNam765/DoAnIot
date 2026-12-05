/**
 * Cập nhật flow Telegram trên flows.json đang dùng (không sinh lại từ build_flows.js).
 *  - Cảnh báo thêm: sai ca, sai phòng, quá giờ vào thi.
 *  - Cảnh báo có ảnh (nghi thi hộ, không thấy mặt) gửi kèm ảnh bằng sendPhoto.
 * Chạy khi Node-RED đang TẮT:  node cong_cu/cap_nhat_telegram.js   (trong thư mục NodeRED_N21)
 * Chạy lại nhiều lần không sao: phần đã cập nhật sẽ được bỏ qua.
 */
const fs = require('fs')
const path = require('path')

const goc = path.join(__dirname, '..')
const fileFlow = path.join(goc, 'flows.json')
const raw = fs.readFileSync(fileFlow, 'utf8')
const flows = JSON.parse(raw)
const thutLe = raw.startsWith('[\n    {') ? 4 : 2
const veChuoi = (f) => JSON.stringify(f, null, thutLe) + (raw.endsWith('\n') ? '\n' : '')

const timFunction = (ten) => {
    const n = flows.find((x) => x.type === 'function' && x.name === ten)
    if (!n) throw new Error('Khong tim thay function "' + ten + '"')
    return n
}
const thayMotLan = (chuoi, cu, moi, ten) => {
    const lan = chuoi.split(cu).length - 1
    if (lan !== 1) throw new Error('"' + ten + '": doan can sua xuat hien ' + lan + ' lan (can dung 1)')
    return chuoi.replace(cu, moi)
}
const tachTienIch = (func) => {
    const moc = '// =========================================\n'
    const i = func.indexOf(moc)
    return i >= 0 ? func.slice(0, i + moc.length) : ''
}

if (flows.some((n) => n.name === 'Đính kèm ảnh Telegram')) {
    console.log('Flow Telegram da duoc cap nhat truoc do, khong lam gi them.')
    process.exit(0)
}

// Sao lưu trước khi sửa
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const thuMucSaoLuu = path.join(goc, '..', 'sao_luu', 'truoc_telegram_' + ngay)
fs.mkdirSync(thuMucSaoLuu, { recursive: true })
fs.copyFileSync(fileFlow, path.join(thuMucSaoLuu, 'flows.json'))

// 1) Quyết định: thêm loại cảnh báo + mang theo tên ảnh
const lenh = timFunction('Gửi lệnh + ghi log')
let f = lenh.func
f = thayMotLan(f,
    "// Cảnh báo: nghi thi hộ, camera lỗi, thẻ lạ\n",
    "// Cảnh báo: nghi thi hộ, camera lỗi, thẻ lạ, sai ca, sai phòng, quá giờ (kèm tên ảnh nếu có)\n",
    lenh.name)
f = thayMotLan(f,
    "THE_LA: 'The la' };",
    "THE_LA: 'The la', SAI_CA: 'Sai ca thi', SAI_PHONG: 'Sai phong thi', QUA_MUON: 'Qua gio vao thi' };",
    lenh.name)
f = thayMotLan(f, "' luc ' + now };", "' luc ' + now, anh: qd.anh || null };", lenh.name)
lenh.func = f

// 2) Soạn tin: có ảnh -> cổng 2 (đọc file, sendPhoto); không ảnh -> cổng 1 (sendMessage)
const soan = timFunction('Soạn tin Telegram')
const guiTelegram = flows.find((n) => n.type === 'http request' && n.name === 'Gửi Telegram')
if (!guiTelegram) throw new Error('Khong tim thay node "Gửi Telegram"')
soan.func = tachTienIch(soan.func) + [
    '// Gửi cảnh báo qua Telegram Bot. Token và chat_id đặt trong bi_mat.json (không ghi vào flow).',
    '// Cảnh báo có ảnh (vd nghi thi hộ) -> cổng 2: đọc file ảnh rồi sendPhoto; còn lại -> cổng 1: sendMessage.',
    "const tg = global.get('telegram') || {};",
    'if (!tg.token || !tg.chat_id) {',
    "    node.status({ fill: 'grey', shape: 'ring', text: 'chua cau hinh Telegram' });",
    '    return null;',
    '}',
    "const noiDung = '[N21 Cong thi] ' + msg.payload;",
    "const anh = (typeof msg.anh === 'string' && /^[\\w.-]+\\.jpg$/.test(msg.anh)) ? msg.anh : null;",
    "const thuMuc = global.get('thuMucAnh');",
    "node.status({ fill: 'green', shape: 'dot', text: 'da gui ' + gioNay() + (anh ? ' (kem anh)' : '') });",
    'if (anh && thuMuc) {',
    "    return [null, { filename: thuMuc + '/' + anh, anh: anh, caption: noiDung, chat_id: tg.chat_id,",
    "                    tg_url: 'https://api.telegram.org/bot' + tg.token + '/sendPhoto' }];",
    '}',
    "msg.url = 'https://api.telegram.org/bot' + tg.token + '/sendMessage';",
    "msg.method = 'POST';",
    "msg.headers = { 'content-type': 'application/json' };",
    'msg.payload = { chat_id: tg.chat_id, text: noiDung };',
    'return [msg, null];'
].join('\n') + '\n'
soan.outputs = 2

const idDoc = 'a21e1e9a00000001'
const idDinh = 'a21e1e9a00000002'
soan.wires = [[guiTelegram.id], [idDoc]]

const docAnh = {
    id: idDoc, type: 'file in', z: soan.z, g: soan.g, name: 'Đọc ảnh cảnh báo',
    filename: 'filename', filenameType: 'msg', format: '', chunk: false, sendError: true,
    encoding: 'none', allProps: false,
    x: (soan.x || 0) + 40, y: (soan.y || 0) + 60, wires: [[idDinh]]
}
const dinhKem = {
    id: idDinh, type: 'function', z: soan.z, g: soan.g, name: 'Đính kèm ảnh Telegram',
    func: [
        '// Gửi ảnh cảnh báo bằng sendPhoto (multipart/form-data); msg.payload là nội dung file ảnh.',
        '// Không đọc được ảnh (file mất) thì vẫn gửi cảnh báo dạng chữ.',
        'const ok = Buffer.isBuffer(msg.payload) && msg.payload.length > 0;',
        'if (!ok) {',
        "    msg.url = String(msg.tg_url).replace('/sendPhoto', '/sendMessage');",
        "    msg.method = 'POST';",
        "    msg.headers = { 'content-type': 'application/json' };",
        "    msg.payload = { chat_id: msg.chat_id, text: msg.caption + ' (khong doc duoc anh)' };",
        '} else {',
        '    msg.url = msg.tg_url;',
        "    msg.method = 'POST';",
        "    msg.headers = { 'content-type': 'multipart/form-data' };",
        '    msg.payload = {',
        '        chat_id: String(msg.chat_id),',
        '        caption: String(msg.caption).slice(0, 1000),',
        "        photo: { value: msg.payload, options: { filename: msg.anh, contentType: 'image/jpeg' } }",
        '    };',
        '}',
        'delete msg.tg_url;',
        'delete msg.filename;',
        'return msg;'
    ].join('\n') + '\n',
    outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [],
    x: (soan.x || 0) + 260, y: (soan.y || 0) + 60, wires: [[guiTelegram.id]]
}
if (!docAnh.g) delete docAnh.g
if (!dinhKem.g) delete dinhKem.g
const viTri = flows.indexOf(soan)
flows.splice(viTri + 1, 0, docAnh, dinhKem)

fs.writeFileSync(fileFlow, veChuoi(flows), 'utf8')
console.log('Da cap nhat flow Telegram. Ban sao luu: ' + thuMucSaoLuu)
