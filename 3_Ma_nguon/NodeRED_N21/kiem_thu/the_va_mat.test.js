// Bắt buộc thẻ + khuôn mặt ở luồng quẹt thẻ (Node-RED). Chạy: node --test kiem_thu/the_va_mat.test.js
const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('vm')
const flows = require('../flows.json')

const fn = (ten) => flows.find((n) => n.type === 'function' && n.name === ten)
function apLuat(sv, gio = '11:50:00') {
    const now = new Date('2026-10-23T' + gio).getTime()
    class Clock extends Date { constructor(...a) { super(...(a.length ? a : [now])) } static now() { return now } }
    const cho = {}
    const out = vm.runInNewContext('(function(){' + fn('Áp luật R1 R2 R4 + phòng').func + '})()', {
        Date: Clock, global: { get: () => false }, flow: { get: () => cho, set: () => {} },
        msg: { yc: { ma_cong: 'gate01', uid: '01:02:03:04', ma_yc: 7 }, payload: [{ ma_ca: 1, mssv: 'N21_01', ho_ten: 'A', gio_bat_dau: '12:00', gio_ket_thuc: '14:00', ma_cong: 'gate01', ma_phong: 'A104', da_vao: 0, ...sv }] },
    })
    return { out, cho }
}
const guiLenh = (qd) => vm.runInNewContext('(function(){' + fn('Gửi lệnh + ghi log').func + '})()', { msg: { payload: qd }, node: { status() {} } })

test('Thẻ hợp lệ luôn phải qua xác minh khuôn mặt, không còn công tắc tắt', () => {
    const { out, cho } = apLuat({ da_dang_ky_mat: 1 })
    assert.equal(out[0].payload.ket_qua, 'CHO_CAMERA')
    assert.equal(out[1].topic, 'n21/cam01/capture')
    assert.equal(out[1].payload.mssv, 'N21_01')
    assert.equal(Object.values(cho)[0].qd.ket_qua, 'HOP_LE')
    assert.ok(!flows.some((n) => n.type === 'ui-switch' && n.name === 'Xác minh khuôn mặt'))
    assert.ok(!JSON.stringify(flows).includes('xac_minh_mat'))
})

test('Sinh viên chưa có mẫu khuôn mặt bị từ chối, LCD báo lý do và có cảnh báo', () => {
    const { out } = apLuat({ da_dang_ky_mat: 0 })
    assert.equal(out[0].payload.ket_qua, 'CHUA_DANG_KY_MAT')
    assert.equal(out[1], null)
    const lenh = guiLenh(out[0].payload)
    assert.equal(lenh[0].payload.act, 'deny')
    assert.equal(lenh[0].payload.d1, 'CHUA CO MAU MAT')
    assert.match(lenh[3].payload, /^Chua dang ky khuon mat/)
})

test('Sai ca bị từ chối trước bước khuôn mặt; mặt không khớp chủ thẻ thì không mở', () => {
    assert.equal(apLuat({ da_dang_ky_mat: 1 }, '08:00:00').out[0].payload.ket_qua, 'SAI_CA')
    const maCam = 'cam-1'
    const cho = { [maCam]: { qd: { ket_qua: 'HOP_LE', mssv: 'N21_01', ho_ten: 'A', ma_cong: 'gate01', uid: '01:02:03:04', ma_yc: 7 }, han: Date.now() + 10000 } }
    const kq = vm.runInNewContext('(function(){' + fn('Kết quả camera AI').func + '})()', {
        msg: { payload: { ma_yc: maCam, co_mat: true, khop: false, diem: 0.2, giong_nhat: 'N21_02' } },
        flow: { get: () => cho, set: () => {} }, node: { warn() {} },
    })
    assert.equal(kq.payload.ket_qua, 'SAI_NGUOI')
    assert.equal(guiLenh(kq.payload)[0].payload.act, 'deny')
})
