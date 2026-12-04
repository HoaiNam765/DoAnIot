'use strict'
// Nhập danh sách sinh viên từ tệp Excel (.xlsx) vào một ca thi (thêm ngày 04/12/2026).
// Tệp này chỉ đọc và kiểm tra tệp, không đụng CSDL. Phần ghi CSDL nằm ở importStudents() trong diem_danh_camera.js.
//   docTepExcel(buffer) -> { dong_tieu_de, dong: [{dong, mssv, ho_ten, uid}], bo_qua: [{dong, mssv, ly_do}], canh_bao: [...] }
//     (ho_ten có thể rỗng: tệp chỉ có cột MSSV vẫn nhập được cho sinh viên đã có, 04/12/2026 tối)
//   taoTepMau()         -> Buffer tệp .xlsx mẫu (sheet "Danh sach" chỉ có tiêu đề, sheet "Huong dan" có ví dụ)
// Nạp exceljs khi dùng tới: máy chưa chạy "npm install" sau khi thêm thư viện thì chỉ chức năng nhập Excel báo lỗi,
// còn Dashboard và các API khác vẫn chạy.
let ExcelJS = null
function excel() {
    if (!ExcelJS) {
        try { ExcelJS = require('exceljs') } catch {
            throw new Error('Thiếu thư viện exceljs. Tắt hệ thống, chạy "npm install" trong thư mục NodeRED_N21 rồi chạy lại.')
        }
    }
    return ExcelJS
}

const MSSV_HOP_LE = /^[A-Za-z0-9_-]{1,64}$/      // cùng luật với đăng ký khuôn mặt (camera lưu theo MSSV)
const TOI_DA_BYTE = 2 * 1024 * 1024
const TOI_DA_DONG = 2000
const SO_DONG_TIM_TIEU_DE = 10
const KIEU_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// "Họ và tên" -> "ho va ten": bỏ dấu, viết thường, chỉ giữ chữ và số
function boDau(s) {
    return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

// Tên cột được chấp nhận (sau khi bỏ dấu)
const TEN_COT = {
    mssv: ['mssv', 'ma so sinh vien', 'ma sinh vien', 'ma sv'],
    ho_ten: ['ho ten', 'ho va ten', 'ho ten sinh vien', 'ten sinh vien'],
    uid: ['ma the rfid', 'ma the', 'the rfid', 'rfid', 'uid', 'ma rfid']
}

// Mã thẻ: chấp nhận 01:02:03:04, 01-02-03-04, 01 02 03 04, 01020304 (4 đến 10 byte HEX).
// Trả '' nếu ô trống, null nếu sai dạng.
function chuanHoaUid(s) {
    const t = String(s ?? '').trim().toUpperCase()
    if (!t) return ''
    const hex = t.replace(/[\s:.\-]/g, '')
    if (!/^[0-9A-F]+$/.test(hex) || hex.length % 2 || hex.length < 8 || hex.length > 20) return null
    return hex.match(/../g).join(':')
}

// So họ tên không phân biệt hoa thường và khoảng trắng thừa
function cungTen(a, b) {
    const g = s => String(s ?? '').normalize('NFC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('vi')
    return g(a) === g(b)
}

// Chữ hiển thị của một ô (số, công thức, chữ nhiều định dạng, liên kết đều về chuỗi)
function chuCuaO(o) {
    let t
    try { t = o.text } catch { t = o.value }
    return String(t ?? '').replace(/\s+/g, ' ').trim()
}

function timCot(row) {
    const cot = {}
    row.eachCell({ includeEmpty: false }, (o, so) => {
        const ten = boDau(chuCuaO(o))
        for (const [k, ds] of Object.entries(TEN_COT)) if (!cot[k] && ds.includes(ten)) cot[k] = so
    })
    return cot
}

async function docTepExcel(buf) {
    if (!Buffer.isBuffer(buf) || !buf.length) throw new Error('Tệp trống.')
    if (buf.length > TOI_DA_BYTE) throw new Error('Tệp quá lớn (tối đa 2 MB).')
    // .xlsx là tệp nén ZIP, luôn bắt đầu bằng "PK"
    if (buf[0] !== 0x50 || buf[1] !== 0x4B) {
        throw new Error('Không phải tệp Excel .xlsx. Tệp .xls cũ hoặc .csv: mở bằng Excel rồi lưu lại dạng "Excel Workbook (*.xlsx)".')
    }
    const wb = new (excel()).Workbook()
    try { await wb.xlsx.load(buf) } catch (e) { throw new Error('Không đọc được tệp Excel (' + e.message + ').') }
    const ws = wb.worksheets[0]
    if (!ws) throw new Error('Tệp Excel không có sheet nào.')

    // Dòng tiêu đề chỉ cần cột MSSV; cột Họ tên và Mã thẻ không bắt buộc
    let dongTieuDe = 0, cot = null
    for (let r = 1; r <= Math.min(SO_DONG_TIM_TIEU_DE, ws.rowCount); r++) {
        const c = timCot(ws.getRow(r))
        if (c.mssv) { dongTieuDe = r; cot = c; break }
    }
    if (!dongTieuDe) {
        throw new Error('Sheet đầu tiên không có dòng tiêu đề với cột "MSSV" (trong ' + SO_DONG_TIM_TIEU_DE + ' dòng đầu). Hãy dùng tệp mẫu.')
    }
    // Chỉ duyệt các dòng có dữ liệu (dòng chỉ được tô định dạng thì bỏ qua)
    const dongCoDuLieu = []
    ws.eachRow({ includeEmpty: false }, (row, so) => { if (so > dongTieuDe) dongCoDuLieu.push(row) })

    const dong = [], boQua = [], canhBao = []
    const daGapMssv = new Map(), daGapThe = new Map()
    let soDong = 0
    for (const row of dongCoDuLieu) {
        const r = row.number
        const mssv = chuCuaO(row.getCell(cot.mssv))
        const hoTen = cot.ho_ten ? chuCuaO(row.getCell(cot.ho_ten)) : ''
        const theGoc = cot.uid ? chuCuaO(row.getCell(cot.uid)) : ''
        if (!mssv && !hoTen && !theGoc) continue                          // dòng trống ở 3 cột cần đọc
        if (++soDong > TOI_DA_DONG) throw new Error('Tệp có quá ' + TOI_DA_DONG + ' dòng sinh viên.')
        if (!mssv) { boQua.push({ dong: r, mssv: '', ly_do: 'Thiếu MSSV' }); continue }
        if (!MSSV_HOP_LE.test(mssv)) { boQua.push({ dong: r, mssv, ly_do: 'MSSV chỉ được gồm chữ, số, dấu gạch ngang hoặc gạch dưới' }); continue }
        // Họ tên để trống vẫn nhận ở đây: MSSV đã có thì dùng tên trong hệ thống, MSSV mới thì importStudents() mới bỏ qua
        if (hoTen.length > 100) { boQua.push({ dong: r, mssv, ly_do: 'Họ tên dài quá 100 ký tự' }); continue }
        const khoa = mssv.toUpperCase()
        if (daGapMssv.has(khoa)) { boQua.push({ dong: r, mssv, ly_do: 'MSSV trùng với dòng ' + daGapMssv.get(khoa) }); continue }
        daGapMssv.set(khoa, r)
        let uid = chuanHoaUid(theGoc)
        if (uid === null) {
            canhBao.push({ dong: r, mssv, noi_dung: 'Mã thẻ "' + theGoc + '" không đúng dạng (ví dụ 01:02:03:04), chưa gán thẻ' })
            uid = ''
        } else if (uid && daGapThe.has(uid)) {
            canhBao.push({ dong: r, mssv, noi_dung: 'Mã thẻ ' + uid + ' trùng với dòng ' + daGapThe.get(uid) + ', chưa gán thẻ' })
            uid = ''
        }
        if (uid) daGapThe.set(uid, r)
        dong.push({ dong: r, mssv, ho_ten: hoTen, uid })
    }
    return { dong_tieu_de: dongTieuDe, dong, bo_qua: boQua, canh_bao: canhBao }
}

async function taoTepMau() {
    const wb = new (excel()).Workbook()
    wb.creator = 'N21 Cong thi'
    const ws = wb.addWorksheet('Danh sach')
    ws.columns = [
        { header: 'MSSV', key: 'mssv', width: 16 },
        { header: 'Họ tên', key: 'ho_ten', width: 32 },
        { header: 'Mã thẻ RFID', key: 'uid', width: 18 }
    ]
    ws.getRow(1).font = { bold: true }
    // Cột MSSV và mã thẻ để dạng chữ: Excel không xoá số 0 ở đầu và không đổi 11:22:33 thành giờ
    ws.getColumn(1).numFmt = '@'
    ws.getColumn(3).numFmt = '@'
    ws.views = [{ state: 'frozen', ySplit: 1 }]

    const hd = wb.addWorksheet('Huong dan')
    hd.getColumn(1).width = 100
    hd.addRows([
        ['Cách điền tệp danh sách sinh viên'],
        ['1. Điền ở sheet "Danh sach", từ dòng 2. Giữ nguyên dòng tiêu đề: MSSV, Họ tên, Mã thẻ RFID.'],
        ['2. MSSV chỉ gồm chữ, số, dấu gạch ngang hoặc gạch dưới (ví dụ 2001230535). Bắt buộc.'],
        ['3. Họ tên có dấu: bắt buộc với MSSV chưa có trong hệ thống. Sinh viên đã có thì để trống cũng được, hệ thống tự lấy tên.'],
        ['4. Mã thẻ RFID không bắt buộc, dạng 01:02:03:04 (viết 01-02-03-04 hay 01020304 cũng được).'],
        ['5. Sinh viên đã có trong hệ thống được giữ nguyên thông tin cũ, chỉ đăng ký thêm vào ca.'],
        ['6. Sinh viên chưa có khuôn mặt phải đăng ký khuôn mặt trên Dashboard trước giờ thi, nếu không quẹt thẻ sẽ bị từ chối.'],
        [''],
        ['Ví dụ (không điền vào sheet này):'],
        ['MSSV: 2001230001 | Họ tên: Nguyễn Văn An | Mã thẻ RFID: C0:FF:EE:99'],
        ['MSSV: 2001230002 | Họ tên: Trần Thị Bình | Mã thẻ RFID: (để trống, gán sau)']
    ])
    hd.getRow(1).font = { bold: true }
    return Buffer.from(await wb.xlsx.writeBuffer())
}

module.exports = { docTepExcel, taoTepMau, chuanHoaUid, cungTen, boDau, KIEU_XLSX, TOI_DA_BYTE }
