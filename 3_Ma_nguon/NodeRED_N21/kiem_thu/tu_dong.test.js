// Kiểm thử lib/tu_dong.js (báo cáo CSV cuối ca, sao lưu CSDL) trên CSDL tạm, không đụng n21.db thật.
// Chạy: node --test kiem_thu/tu_dong.test.js
const test = require('node:test')
const assert = require('node:assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const sqlite3 = require('sqlite3')
const tuDong = require('../lib/tu_dong')

const SCHEMA = fs.readFileSync(path.join(__dirname, '..', 'csdl', 'schema.sql'), 'utf8')

function exec(file, sql) {
    return new Promise((ok, loi) => {
        const db = new sqlite3.Database(file, (e) => {
            if (e) return loi(e)
            db.exec(sql, (e2) => db.close(() => (e2 ? loi(e2) : ok())))
        })
    })
}
function demDong(file, bang) {
    return new Promise((ok, loi) => {
        const db = new sqlite3.Database(file, sqlite3.OPEN_READONLY, (e) => {
            if (e) return loi(e)
            db.get(`SELECT COUNT(*) AS n FROM ${bang}`, (e2, r) => db.close(() => (e2 ? loi(e2) : ok(r.n))))
        })
    })
}

// Ca 1 hôm nay 08:00–09:00 (đã xong lúc 10:00), ca 2 hôm nay 13:00–14:00 (chưa xong lúc 10:00)
async function taoMoiTruong() {
    const thu = fs.mkdtempSync(path.join(os.tmpdir(), 'n21_tu_dong_'))
    const db = path.join(thu, 'n21.db')
    await exec(db, SCHEMA + `
        INSERT INTO sinh_vien (mssv, ho_ten, uid) VALUES ('T_04', 'Lê Văn, Thử', 'C0:FF:EE:99');
        INSERT INTO ca_thi (ma_ca, ten_mon, ngay, gio_bat_dau, gio_ket_thuc, ma_phong) VALUES (1, 'IoT', '2026-12-04', '08:00', '09:00', 'A104');
        INSERT INTO ca_thi (ma_ca, ten_mon, ngay, gio_bat_dau, gio_ket_thuc, ma_phong) VALUES (2, 'Mạng', '2026-12-04', '13:00', '14:00', 'A104');
        INSERT INTO dang_ky_thi VALUES (1, 'N21_01'), (1, 'N21_02'), (1, 'N21_03'), (1, 'T_04'), (2, 'N21_01');
        INSERT INTO diem_danh (thoi_gian, ma_cong, uid, mssv, ma_ca, ket_qua) VALUES
            ('2026-12-04 07:55:10', 'gate01', '11:22:33:44', 'N21_02', 1, 'SAI_NGUOI'),
            ('2026-12-04 07:58:03', 'gate01', '01:02:03:04', 'N21_01', 1, 'HOP_LE'),
            ('2026-12-04 08:01:00', 'gate01', '01:02:03:04', 'N21_01', 1, 'DA_DIEM_DANH'),
            ('2026-12-04 08:12:44', 'gate01', 'C0:FF:EE:99', 'T_04', 1, 'MUON'),
            ('2026-12-04 08:20:00', 'gate01', '55:66:77:88', 'N21_03', 1, 'QUA_MUON');
    `)
    return { thu, opt: { db, thuMucBaoCao: path.join(thu, 'bao_cao_ca'), thuMucSaoLuu: path.join(thu, 'sao_luu_csdl') } }
}

test('Cuối ca: xuất CSV đúng có mặt/vắng, rồi sao lưu; chạy lại không xuất trùng', async () => {
    const { opt } = await taoMoiTruong()
    const luc = new Date(2026, 11, 4, 10, 0, 0)
    const kq = await tuDong.xuLyCuoiCa(luc, opt)
    assert.strictEqual(kq.length, 1, 'chỉ ca 1 đã kết thúc')
    assert.deepStrictEqual([kq[0].ma_ca, kq[0].co_mat, kq[0].vang, kq[0].tong], [1, 2, 2, 4])
    assert.strictEqual(kq[0].ten_file, 'ca1_2026-12-04.csv')
    const csv = fs.readFileSync(kq[0].file, 'utf8')
    assert.ok(csv.startsWith('﻿STT,MSSV,Họ tên'), 'có BOM và dòng tiêu đề')
    const dong = csv.trim().split('\r\n')
    assert.strictEqual(dong.length, 5)
    assert.ok(dong.some((d) => d.includes('N21_01') && d.includes('Có,07:58:03,HOP_LE')))
    assert.ok(dong.some((d) => d.includes('"Lê Văn, Thử"') && d.includes('Có,08:12:44,MUON')), 'tên có dấu phẩy được đặt trong ngoặc kép')
    assert.ok(dong.some((d) => d.includes('N21_02') && d.includes('Vắng') && d.includes('SAI_NGUOI lúc 07:55:10')))
    assert.ok(dong.some((d) => d.includes('N21_03') && d.includes('Vắng') && d.includes('QUA_MUON lúc 08:20:00')))
    // DA_DIEM_DANH không tính là bị từ chối
    assert.ok(dong.some((d) => d.includes('N21_01') && d.endsWith(',0,')))
    assert.ok(kq[0].sao_luu && fs.existsSync(path.join(opt.thuMucSaoLuu, kq[0].sao_luu)), 'có bản sao lưu cuối ca')
    assert.deepStrictEqual(await tuDong.xuLyCuoiCa(luc, opt), [], 'lần sau không xuất lại')
    const sau = await tuDong.xuLyCuoiCa(new Date(2026, 11, 4, 14, 1, 0), opt)
    assert.deepStrictEqual(sau.map((r) => r.ma_ca), [2], 'ca 2 xuất sau khi kết thúc')
})

test('Ca của hôm qua chưa có báo cáo vẫn được xuất (Node-RED tắt lúc ca kết thúc)', async () => {
    const { opt } = await taoMoiTruong()
    const kq = await tuDong.xuLyCuoiCa(new Date(2026, 11, 5, 0, 10, 0), opt)
    assert.deepStrictEqual(kq.map((r) => r.ma_ca), [1, 2])
})

test('Sao lưu: bản sao đọc được, giữ đúng số bản mới nhất, saoLuuNeuCan bỏ qua khi vừa sao lưu', async () => {
    const { opt } = await taoMoiTruong()
    fs.mkdirSync(opt.thuMucSaoLuu, { recursive: true })
    for (let i = 1; i <= 5; i++) fs.writeFileSync(path.join(opt.thuMucSaoLuu, `n21_2026110${i}_235500_hang_ngay.db`), 'cu')
    fs.writeFileSync(path.join(opt.thuMucSaoLuu, 'ghi_chu.txt'), 'khong phai ban sao luu')
    const kq = await tuDong.saoLuuCSDL(new Date(2026, 11, 4, 10, 0, 0), { ...opt, giu: 3, lyDo: 'thu' })
    assert.strictEqual(await demDong(kq.file, 'diem_danh'), 5, 'bản sao có đủ dữ liệu')
    const con = fs.readdirSync(opt.thuMucSaoLuu).sort()
    assert.deepStrictEqual(con, ['ghi_chu.txt', 'n21_20261104_235500_hang_ngay.db', 'n21_20261105_235500_hang_ngay.db', 'n21_20261204_100000_thu.db'])
    assert.strictEqual(kq.xoa.length, 3)
    const boQua = await tuDong.saoLuuNeuCan(new Date(2026, 11, 4, 12, 0, 0), opt)
    assert.strictEqual(boQua.bo_qua, true, 'vừa sao lưu 2 giờ trước thì bỏ qua')
    const lai = await tuDong.saoLuuNeuCan(new Date(2026, 11, 4, 17, 0, 0), opt)
    assert.ok(lai.ten_file.endsWith('_dinh_ky.db'), 'quá 6 giờ thì sao lưu')
})

test('Sao lưu hai lần trong cùng một giây không ghi đè nhau', async () => {
    const { opt } = await taoMoiTruong()
    const luc = new Date(2026, 11, 4, 10, 0, 0)
    const a = await tuDong.saoLuuCSDL(luc, opt)
    const b = await tuDong.saoLuuCSDL(luc, opt)
    assert.notStrictEqual(a.file, b.file)
    assert.ok(fs.existsSync(a.file) && fs.existsSync(b.file))
    assert.deepStrictEqual([a.ten_file, b.ten_file], ['n21_20261204_100000.db', 'n21_20261204_100000_2.db'], 'giữ nguyên ngày giờ trong tên')
})
