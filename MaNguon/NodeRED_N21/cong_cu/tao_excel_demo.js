// Tạo 2 tệp Excel để chạy thử chức năng nhập danh sách sinh viên (04/12/2026), ghi vào thư mục demo/ ở gốc dự án.
//   node cong_cu/tao_excel_demo.js
// 1_danh_sach_ca_demo.xlsx : nhập vào ca 1 sau khi "Đặt lại ca demo" -30.
//     N21_THU (mới, thẻ Key Fob C0:FF:EE:99, chưa có khuôn mặt) + N21_01, N21_02 (đã có, đã đăng ký ca 1).
// 2_phong_A105_co_loi.xlsx : nhập vào một ca phòng A105 để thử sai phòng và xem cách xử lý dòng lỗi.
//     N21_03 (tên không dấu, mã thẻ của N21_01 -> 2 cảnh báo, vẫn được đăng ký) + 3 dòng bị bỏ qua.
const ExcelJS = require('exceljs'), fs = require('fs'), path = require('path')
const ra = path.resolve(__dirname, '..', '..', 'demo')

async function ghi(ten, dong) {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Danh sach')
    ws.columns = [{ header: 'MSSV', width: 16 }, { header: 'Họ tên', width: 30 }, { header: 'Mã thẻ RFID', width: 18 }]
    ws.getRow(1).font = { bold: true }
    ws.getColumn(1).numFmt = '@'
    ws.getColumn(3).numFmt = '@'
    for (const d of dong) ws.addRow(d)
    await wb.xlsx.writeFile(path.join(ra, ten))
    console.log('Đã tạo', path.join(ra, ten))
}

;(async () => {
    fs.mkdirSync(ra, { recursive: true })
    await ghi('1_danh_sach_ca_demo.xlsx', [
        ['N21_THU', 'Sinh viên thử', 'C0:FF:EE:99'],
        ['N21_01', 'Đặng Hoài Nam', '01:02:03:04'],
        ['N21_02', 'Bùi Phụ Nhiên', '11:22:33:44']
    ])
    await ghi('2_phong_A105_co_loi.xlsx', [
        ['N21_03', 'Nguyen Nhat Truong', '01:02:03:04'],
        ['', 'Thiếu MSSV', ''],
        ['N21 03', 'MSSV có khoảng trắng', ''],
        ['N21_03', 'Trùng MSSV dòng 2', '']
    ])
})().catch(e => { console.error(e); process.exit(1) })
