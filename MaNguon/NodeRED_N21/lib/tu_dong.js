// Tự động hoá vận hành (04/12/2026): báo cáo CSV cuối ca + sao lưu CSDL.
// Node-RED dùng qua global.get('tuDong') (khai báo trong settings.js, functionGlobalContext).
//   - xuLyCuoiCa(now)      : ca nào đã kết thúc (hôm nay, hôm qua) mà chưa có báo cáo -> xuất CSV, rồi sao lưu CSDL
//   - saoLuuNeuCan(now)    : sao lưu nếu bản gần nhất đã cũ hơn 6 giờ (gọi khi khởi động và 23:55 hằng ngày)
// Mọi hàm nhận thêm opt { db, thuMucBaoCao, thuMucSaoLuu, giu } để kiểm thử với CSDL tạm.
const fs = require('fs')
const path = require('path')
const sqlite3 = require('sqlite3')

const GOC = path.resolve(__dirname, '..')
const MAC_DINH = {
    db: path.join(GOC, 'n21.db'),
    thuMucBaoCao: path.join(GOC, 'bao_cao_ca'),
    thuMucSaoLuu: path.join(GOC, 'sao_luu_csdl'),
    giu: 30,                // giữ 30 bản sao lưu gần nhất
    cachToiThieuGio: 6,     // saoLuuNeuCan: bản gần nhất mới hơn 6 giờ thì không sao lưu nữa
}
const DA_VAO = ['HOP_LE', 'MUON']
const TU_CHOI = ['SAI_NGUOI', 'KHONG_THAY_MAT', 'CAMERA_LOI', 'CHUA_DANG_KY_MAT', 'QUA_MUON', 'SAI_PHONG']
const TEN_SAO_LUU = /^n21_\d{8}_\d{6}(_[a-z0-9_]+)?\.db$/

const pad = (x) => String(x).padStart(2, '0')
const ngayCua = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const gioCua = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const nhanThoiGian = (d) => `${ngayCua(d).replace(/-/g, '')}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

function moDb(file) {
    return new Promise((ok, loi) => {
        const db = new sqlite3.Database(file, sqlite3.OPEN_READWRITE, (e) => (e ? loi(e) : ok(db)))
        db.configure('busyTimeout', 5000)
    })
}
const all = (db, sql, ts = []) => new Promise((ok, loi) => db.all(sql, ts, (e, r) => (e ? loi(e) : ok(r))))
const run = (db, sql, ts = []) => new Promise((ok, loi) => db.run(sql, ts, (e) => (e ? loi(e) : ok())))
const dong = (db) => new Promise((ok) => db.close(() => ok()))

async function voiDb(opt, viec) {
    const db = await moDb(opt.db)
    try { return await viec(db) } finally { await dong(db) }
}

// ---------- Báo cáo CSV cuối ca ----------
function oCsv(v) {
    const s = v === null || v === undefined ? '' : String(v)
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}
// UTF-8 có BOM để Excel đọc đúng tiếng Việt
const taoCsv = (hang) => '﻿' + hang.map((h) => h.map(oCsv).join(',')).join('\r\n') + '\r\n'

const tenFileBaoCao = (ca) => `ca${ca.ma_ca}_${ca.ngay}.csv`

async function duLieuCa(db, maCa) {
    const ca = (await all(db, 'SELECT c.ma_ca, c.ten_mon, c.ngay, c.gio_bat_dau, c.gio_ket_thuc, c.ma_phong FROM ca_thi c WHERE c.ma_ca = ?', [maCa]))[0]
    if (!ca) throw new Error('Không có ca ' + maCa)
    const vao = DA_VAO.map(() => '?').join(','), tc = TU_CHOI.map(() => '?').join(',')
    const ds = await all(db, `SELECT s.mssv, s.ho_ten, s.uid,
            (SELECT d.thoi_gian FROM diem_danh d WHERE d.ma_ca = k.ma_ca AND d.mssv = k.mssv AND d.ket_qua IN (${vao}) ORDER BY d.thoi_gian LIMIT 1) AS gio_vao,
            (SELECT d.ket_qua FROM diem_danh d WHERE d.ma_ca = k.ma_ca AND d.mssv = k.mssv AND d.ket_qua IN (${vao}) ORDER BY d.thoi_gian LIMIT 1) AS ket_qua,
            (SELECT COUNT(*) FROM diem_danh d WHERE d.ma_ca = k.ma_ca AND d.mssv = k.mssv AND d.ket_qua IN (${tc})) AS so_tu_choi,
            (SELECT d.ket_qua || ' lúc ' || substr(d.thoi_gian, 12, 8) FROM diem_danh d WHERE d.ma_ca = k.ma_ca AND d.mssv = k.mssv AND d.ket_qua IN (${tc}) ORDER BY d.thoi_gian DESC LIMIT 1) AS tu_choi_cuoi
        FROM dang_ky_thi k JOIN sinh_vien s ON s.mssv = k.mssv
        WHERE k.ma_ca = ? ORDER BY s.ho_ten, s.mssv`, [...DA_VAO, ...DA_VAO, ...TU_CHOI, ...TU_CHOI, maCa])
    return { ca, ds }
}

async function xuatBaoCaoCa(maCa, opt = {}) {
    opt = { ...MAC_DINH, ...opt }
    const { ca, ds } = await voiDb(opt, (db) => duLieuCa(db, maCa))
    const hang = [['STT', 'MSSV', 'Họ tên', 'Mã thẻ', 'Có mặt', 'Giờ vào', 'Kết quả', 'Số lượt bị từ chối', 'Lần từ chối gần nhất']]
    ds.forEach((s, i) => hang.push([i + 1, s.mssv, s.ho_ten, s.uid, s.gio_vao ? 'Có' : 'Vắng',
        s.gio_vao ? s.gio_vao.slice(11, 19) : '', s.ket_qua || '', s.so_tu_choi, s.tu_choi_cuoi || '']))
    fs.mkdirSync(opt.thuMucBaoCao, { recursive: true })
    const file = path.join(opt.thuMucBaoCao, tenFileBaoCao(ca))
    fs.writeFileSync(file + '.tmp', taoCsv(hang), 'utf8')
    fs.renameSync(file + '.tmp', file)                       // ghi xong mới đổi tên: không để file dở dang
    const coMat = ds.filter((s) => s.gio_vao).length
    return { ma_ca: ca.ma_ca, ten_mon: ca.ten_mon, ngay: ca.ngay, file, ten_file: path.basename(file), co_mat: coMat, vang: ds.length - coMat, tong: ds.length }
}

// Ca đã kết thúc (hôm nay đã qua giờ kết thúc, hoặc của hôm qua) mà chưa có file báo cáo
async function caCanBaoCao(now = new Date(), opt = {}) {
    opt = { ...MAC_DINH, ...opt }
    const homQua = new Date(now.getTime() - 86400000)
    const ds = await voiDb(opt, (db) => all(db,
        'SELECT ma_ca, ngay FROM ca_thi WHERE (ngay = ? AND gio_ket_thuc < ?) OR ngay = ? ORDER BY ngay, gio_ket_thuc, ma_ca',
        [ngayCua(now), gioCua(now), ngayCua(homQua)]))
    return ds.filter((ca) => !fs.existsSync(path.join(opt.thuMucBaoCao, tenFileBaoCao(ca))))
}

async function xuLyCuoiCa(now = new Date(), opt = {}) {
    opt = { ...MAC_DINH, ...opt }
    const ketQua = []
    for (const ca of await caCanBaoCao(now, opt)) ketQua.push(await xuatBaoCaoCa(ca.ma_ca, opt))
    if (ketQua.length) {
        const sl = await saoLuuCSDL(now, { ...opt, lyDo: 'cuoi_ca' })
        ketQua.forEach((r) => { r.sao_luu = sl.ten_file })
    }
    return ketQua
}

// ---------- Sao lưu CSDL ----------
function danhSachSaoLuu(opt) {
    if (!fs.existsSync(opt.thuMucSaoLuu)) return []
    return fs.readdirSync(opt.thuMucSaoLuu).filter((f) => TEN_SAO_LUU.test(f)).sort()   // tên bắt đầu bằng thời gian -> sắp theo tên = theo thời gian
}

async function saoLuuCSDL(now = new Date(), opt = {}) {
    opt = { ...MAC_DINH, ...opt }
    fs.mkdirSync(opt.thuMucSaoLuu, { recursive: true })
    const goc = `n21_${nhanThoiGian(now)}${opt.lyDo ? '_' + opt.lyDo : ''}`
    let ten = goc + '.db'
    for (let k = 2; fs.existsSync(path.join(opt.thuMucSaoLuu, ten)); k++) ten = `${goc}_${k}.db`
    const file = path.join(opt.thuMucSaoLuu, ten)
    // VACUUM INTO chép một bản nhất quán của CSDL ngay cả khi Node-RED đang ghi
    await voiDb(opt, (db) => run(db, 'VACUUM INTO ?', [file]))
    const ds = danhSachSaoLuu(opt)
    const xoa = ds.slice(0, Math.max(0, ds.length - opt.giu))
    xoa.forEach((f) => fs.unlinkSync(path.join(opt.thuMucSaoLuu, f)))
    return { file, ten_file: ten, xoa }
}

async function saoLuuNeuCan(now = new Date(), opt = {}) {
    opt = { ...MAC_DINH, ...opt }
    const ds = danhSachSaoLuu(opt)
    if (ds.length) {
        const m = ds[ds.length - 1].match(/^n21_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})(\d{2})/)
        const luc = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])
        if (now - luc < opt.cachToiThieuGio * 3600000) return { bo_qua: true, gan_nhat: ds[ds.length - 1] }
    }
    return saoLuuCSDL(now, { ...opt, lyDo: opt.lyDo || 'dinh_ky' })
}

module.exports = { xuLyCuoiCa, xuatBaoCaoCa, caCanBaoCao, saoLuuCSDL, saoLuuNeuCan, taoCsv, MAC_DINH }
