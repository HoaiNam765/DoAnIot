/**
 * Bắt buộc 2 lớp: chỉ mở cổng khi thẻ hợp lệ VÀ khuôn mặt khớp chủ thẻ (yêu cầu ngày 21/11/2026).
 *  - Luật quẹt thẻ luôn gửi yêu cầu xác minh khuôn mặt; sinh viên chưa có mẫu mặt bị từ chối (CHUA_DANG_KY_MAT).
 *  - Bỏ công tắc "Xác minh khuôn mặt" trên Dashboard (không còn chế độ chỉ quẹt thẻ).
 *  - Cập nhật giao diện trang Giám sát cổng từ cong_cu/giam_sat_camera.vue.
 * Chạy khi Node-RED đang TẮT:  node cong_cu/cap_nhat_the_va_mat.js   (trong thư mục NodeRED_N21)
 * Chạy lại nhiều lần không sao: phần đã cập nhật sẽ được bỏ qua.
 */
const fs = require('fs')
const path = require('path')

const goc = path.join(__dirname, '..')
const fileFlow = path.join(goc, 'flows.json')
const raw = fs.readFileSync(fileFlow, 'utf8')
let flows = JSON.parse(raw)
const veChuoi = (f) => JSON.stringify(f, null, raw.startsWith('[\n    {') ? 4 : 2) + (raw.endsWith('\n') ? '\n' : '')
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
const daLam = []

// Sao lưu một lần mỗi ngày chạy
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const thuMucSaoLuu = path.join(goc, '..', 'sao_luu', 'flows_truoc_the_va_mat_' + ngay)
if (!fs.existsSync(thuMucSaoLuu)) {
    fs.mkdirSync(thuMucSaoLuu, { recursive: true })
    fs.copyFileSync(fileFlow, path.join(thuMucSaoLuu, 'flows.json'))
}

// 1) Luật quẹt thẻ: luôn xác minh khuôn mặt
const luat = timFunction('Áp luật R1 R2 R4 + phòng')
if (!luat.func.includes('CHUA_DANG_KY_MAT')) {
    const moc = '// W6: xác minh khuôn mặt bằng camera AI (bật/tắt trên Dashboard)'
    const i = luat.func.indexOf(moc)
    const cuoi = 'return tra();'
    const j = luat.func.lastIndexOf(cuoi)
    if (i < 0 || j < i) throw new Error('Khong tim thay doan xac minh khuon mat trong luat RFID')
    luat.func = luat.func.slice(0, i) + [
        '// Bắt buộc 2 lớp: thẻ hợp lệ VÀ khuôn mặt khớp chủ thẻ thì mới mở cổng',
        'if (!sv.da_dang_ky_mat) {',
        "    qd.ket_qua = 'CHUA_DANG_KY_MAT';",
        "    qd.ghi_chu = 'Sinh vien chua dang ky khuon mat, khong the xac minh';",
        '    return tra();',
        '}',
        "const maCam = 'cam-' + Date.now();",
        "const cho = flow.get('cho_camera') || {};",
        'cho[maCam] = { qd, han: Date.now() + CHO_CAMERA_MS };',
        "flow.set('cho_camera', cho);",
        "return [{ payload: { ...qd, ket_qua: 'CHO_CAMERA' } }, { topic: 'n21/cam01/capture', payload: { ma_yc: maCam, mssv: sv.mssv } }];",
    ].join('\n') + luat.func.slice(j + cuoi.length)
    daLam.push('luat RFID luon xac minh khuon mat')
}

// 2) Lệnh + log: nội dung LCD và cảnh báo cho sinh viên chưa có mẫu mặt
const lenh = timFunction('Gửi lệnh + ghi log')
if (!lenh.func.includes('CHUA_DANG_KY_MAT')) {
    lenh.func = thayMotLan(lenh.func,
        "    CAMERA_LOI:     ['LOI CAMERA', 'Goi giam thi']\n};",
        "    CAMERA_LOI:     ['LOI CAMERA', 'Goi giam thi'],\n    CHUA_DANG_KY_MAT: ['CHUA CO MAU MAT', 'Lien he giam thi']\n};",
        lenh.name)
    lenh.func = thayMotLan(lenh.func,
        "QUA_MUON: 'Qua gio vao thi' };",
        "QUA_MUON: 'Qua gio vao thi', CHUA_DANG_KY_MAT: 'Chua dang ky khuon mat' };",
        lenh.name)
    daLam.push('LCD + canh bao CHUA_DANG_KY_MAT')
}

// 3) Bỏ công tắc bật/tắt xác minh khuôn mặt và các node phụ của nó
const bo = new Set(flows.filter((n) =>
    (n.type === 'ui-switch' && n.name === 'Xác minh khuôn mặt') ||
    (n.type === 'function' && ['Lưu chế độ xác minh', 'Trạng thái công tắc'].includes(n.name)) ||
    (n.type === 'inject' && n.name === 'Đồng bộ công tắc')).map((n) => n.id))
if (bo.size) {
    flows = flows.filter((n) => !bo.has(n.id))
    for (const n of flows) if (Array.isArray(n.wires)) n.wires = n.wires.map((w) => w.filter((x) => !bo.has(x)))
    daLam.push('bo ' + bo.size + ' node cong tac xac minh')
}
const schema = flows.find((n) => n.type === 'function' && n.name === 'Schema + mặc định')
const dongCu = "if (global.get('xac_minh_mat') === undefined) global.set('xac_minh_mat', false);\n"
if (schema && schema.func.includes(dongCu)) { schema.func = schema.func.replace(dongCu, ''); daLam.push('bo bien xac_minh_mat') }

// 4) Ghi chú trong editor
const ghiChu = [
    ['② Quẹt thẻ: tra CSDL → luật R1 đúng ca, R2 đến muộn ≤15 phút, R4 lịch ca, đúng phòng → (W6) xác minh khuôn mặt → lệnh xuống cổng',
     '② Quẹt thẻ: tra CSDL → luật R1 đúng ca, R2 đến muộn ≤15 phút, R4 lịch ca, đúng phòng → BẮT BUỘC khớp khuôn mặt chủ thẻ → lệnh xuống cổng'],
    ['⑥ Điều khiển từ Dashboard: mở cổng từ xa (ghi log MO_TU_XA), bật/tắt xác minh khuôn mặt',
     '⑥ Điều khiển từ Dashboard: giám thị mở cổng từ xa (ghi log MO_TU_XA, không tính điểm danh)'],
]
for (const [cu, moi] of ghiChu) {
    const n = flows.find((x) => x.type === 'comment' && x.name === cu)
    if (n) { n.name = moi; daLam.push('sua ghi chu') }
}
const tabW7 = flows.find((n) => n.type === 'tab' && n.label === 'W7 - Camera theo ca')
if (tabW7 && !String(tabW7.info || '').includes('thẻ + khuôn mặt')) {
    tabW7.info = (tabW7.info || '') + ' Từ 21/11/2026: không tự mở cổng bằng khuôn mặt, chỉ mở khi quẹt thẻ + khuôn mặt.'
    daLam.push('ghi chu tab W7')
}

// 5) Giao diện trang Giám sát cổng
const giaoDien = flows.find((n) => n.type === 'ui-template' && n.name === 'Camera theo ca')
if (!giaoDien) throw new Error('Khong tim thay ui-template "Camera theo ca"')
const vue = fs.readFileSync(path.join(__dirname, 'giam_sat_camera.vue'), 'utf8')
if (giaoDien.format !== vue) { giaoDien.format = vue; daLam.push('giao dien Giam sat cong') }

if (daLam.length) {
    fs.writeFileSync(fileFlow, veChuoi(flows), 'utf8')
    console.log('Da cap nhat: ' + daLam.join('; ') + '. Sao luu: ' + thuMucSaoLuu)
} else {
    console.log('Flow da o che do the + khuon mat, khong lam gi them.')
}
