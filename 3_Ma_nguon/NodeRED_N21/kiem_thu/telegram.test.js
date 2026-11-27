// Kiểm thử phần cảnh báo Telegram trong flows.json (không gửi tin thật, không cần mạng).
// Chạy: node --test kiem_thu/telegram.test.js   (trong thư mục NodeRED_N21)
const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('vm')
const flows = require('../flows.json')

const fn = (ten) => flows.find((n) => n.type === 'function' && n.name === ten)
const chay = (ten, msg, bienChung = {}) => vm.runInNewContext('(function(){' + fn(ten).func + '})()', {
    msg,
    node: { status() {}, warn() {}, error() {} },
    global: { get: (k) => bienChung[k] },
    flow: { get: () => undefined, set() {} },
    Buffer
})
const coToken = { telegram: { token: '123:ABC', chat_id: '42' }, thuMucAnh: 'C:/anh' }

test('Sai ca, sai phòng, quá giờ cũng sinh cảnh báo; cảnh báo mang theo tên ảnh', () => {
    const saiCa = chay('Gửi lệnh + ghi log', { payload: { ket_qua: 'SAI_CA', ma_cong: 'gate01', uid: '55:66:77:88', mssv: 'N21_03', ho_ten: 'Nguyễn Nhật Trường', ghi_chu: 'Khong co ca thi dang mo', ma_yc: 3 } })
    assert.match(saiCa[3].payload, /^Sai ca thi - cong gate01, the 55:66:77:88/)
    assert.equal(saiCa[0].payload.act, 'deny')
    for (const kq of ['SAI_PHONG', 'QUA_MUON', 'THE_LA', 'CAMERA_LOI']) {
        assert.ok(chay('Gửi lệnh + ghi log', { payload: { ket_qua: kq, ma_cong: 'gate01', uid: 'AA:BB:CC:DD', ma_yc: 1, tre: 20 } })[3], kq)
    }
    const nguoi = chay('Gửi lệnh + ghi log', { payload: { ket_qua: 'SAI_NGUOI', ma_cong: 'gate01', uid: '11:22:33:44', ho_ten: 'B', anh: '20261120_N21_02.jpg', ma_yc: 4 } })
    assert.match(nguoi[3].payload, /^NGHI THI HO/)
    assert.equal(nguoi[3].anh, '20261120_N21_02.jpg')
    const hopLe = chay('Gửi lệnh + ghi log', { payload: { ket_qua: 'HOP_LE', ma_cong: 'gate01', uid: '01:02:03:04', ho_ten: 'A', ma_yc: 5 } })
    assert.equal(hopLe[3], null)
    assert.equal(hopLe[0].payload.act, 'open')
})

test('Chưa có token thì không gửi; có ảnh đi cổng sendPhoto, không ảnh đi sendMessage', () => {
    assert.equal(chay('Soạn tin Telegram', { payload: 'x' }, { telegram: { token: '', chat_id: '' } }), null)
    const chu = chay('Soạn tin Telegram', { payload: 'The la - cong gate01' }, coToken)
    assert.equal(chu[1], null)
    assert.match(chu[0].url, /\/bot123:ABC\/sendMessage$/)
    assert.equal(chu[0].payload.chat_id, '42')
    assert.equal(chu[0].payload.text, '[N21 Cong thi] The la - cong gate01')
    const anh = chay('Soạn tin Telegram', { payload: 'NGHI THI HO', anh: 'a_b-1.jpg' }, coToken)
    assert.equal(anh[0], null)
    assert.equal(anh[1].filename, 'C:/anh/a_b-1.jpg')
    assert.match(anh[1].tg_url, /\/sendPhoto$/)
    // Tên ảnh lạ (có đường dẫn) không bao giờ được đọc
    const la = chay('Soạn tin Telegram', { payload: 'x', anh: '../bi_mat.json' }, coToken)
    assert.equal(la[1], null)
    assert.match(la[0].url, /sendMessage$/)
})

test('Đính kèm ảnh dựng multipart; không đọc được ảnh thì vẫn gửi chữ', () => {
    const goc = { anh: 'a.jpg', caption: '[N21 Cong thi] NGHI THI HO', chat_id: '42', tg_url: 'https://api.telegram.org/botT/sendPhoto', filename: 'C:/anh/a.jpg' }
    const m = chay('Đính kèm ảnh Telegram', { ...goc, payload: Buffer.from([255, 216, 255, 217]) })
    assert.equal(m.headers['content-type'], 'multipart/form-data')
    assert.ok(Buffer.isBuffer(m.payload.photo.value))
    assert.equal(m.payload.photo.options.filename, 'a.jpg')
    assert.equal(m.payload.chat_id, '42')
    assert.equal(m.filename, undefined)
    assert.equal(m.tg_url, undefined)
    const loi = chay('Đính kèm ảnh Telegram', { ...goc, error: { message: 'ENOENT' } })
    assert.match(loi.url, /\/botT\/sendMessage$/)
    assert.match(loi.payload.text, /khong doc duoc anh/)
})

test('Dây nối: Soạn tin → (1) Gửi Telegram, (2) Đọc ảnh → Đính kèm → Gửi Telegram', () => {
    const gui = flows.find((n) => n.type === 'http request' && n.name === 'Gửi Telegram')
    const soan = fn('Soạn tin Telegram')
    const doc = flows.find((n) => n.name === 'Đọc ảnh cảnh báo')
    const dinh = fn('Đính kèm ảnh Telegram')
    assert.equal(soan.outputs, 2)
    assert.deepEqual(soan.wires, [[gui.id], [doc.id]])
    assert.deepEqual(doc.wires, [[dinh.id]])
    assert.deepEqual(dinh.wires, [[gui.id]])
    assert.equal(doc.type, 'file in')
    assert.equal(doc.filenameType, 'msg')
    assert.equal(doc.format, '')
    assert.equal(doc.z, soan.z)
})
