// Áp luật "một sinh viên không đăng ký hai ca trùng giờ" (04/12/2026) cho hai function "SQL ca demo" trong flow
// (lúc khởi động và form "Đặt lại ca demo"): chỉ thêm N21_01, N21_02 vào ca 1 và N21_03 vào ca 2
// nếu sinh viên đó chưa có ca khác cùng ngày trùng giờ. Phần đăng ký qua Dashboard và nhập Excel kiểm ở lib/diem_danh_camera.js.
// Chạy lại được: node cong_cu/cap_nhat_trung_gio.js (tự sao lưu flows.json vào sao_luu/). Chạy xong phải khởi động lại Node-RED.
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), file = path.join(root, 'flows.json')
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'))

const CU = `"INSERT OR IGNORE INTO dang_ky_thi VALUES (1, 'N21_01'), (1, 'N21_02'), (2, 'N21_03')"`
const MOI = `"INSERT OR IGNORE INTO dang_ky_thi (ma_ca, mssv) SELECT x.ma_ca, x.mssv FROM " +
  "(SELECT 1 AS ma_ca, 'N21_01' AS mssv UNION ALL SELECT 1, 'N21_02' UNION ALL SELECT 2, 'N21_03') x " +
  "JOIN ca_thi c ON c.ma_ca = x.ma_ca WHERE NOT EXISTS (SELECT 1 FROM dang_ky_thi k JOIN ca_thi c2 ON c2.ma_ca = k.ma_ca " +
  "WHERE k.mssv = x.mssv AND c2.ma_ca <> c.ma_ca AND c2.ngay = c.ngay AND c2.gio_bat_dau < c.gio_ket_thuc AND c.gio_bat_dau < c2.gio_ket_thuc)"`
const TB_CU = `' phut), ca 2 bat dau ' + phutSangGio(bd2);\nreturn msg;`
const TB_MOI = `' phut), ca 2 bat dau ' + phutSangGio(bd2) + '. Sinh vien da co ca khac trung gio thi khong duoc them vao ca demo.';\nreturn msg;`

const ham = nodes.filter(n => n.type === 'function' && n.name === 'SQL ca demo')
if (ham.length !== 2) throw Error('Phải có đúng 2 function "SQL ca demo", thấy ' + ham.length)
let doi = 0
for (const n of ham) {
    if (n.func.includes(MOI)) continue
    if (n.func.split(CU).length !== 2) throw Error('Không thấy đúng 1 câu INSERT cũ trong node ' + n.id)
    n.func = n.func.replace(CU, MOI)
    if (n.func.includes('msg.thong_bao')) {          // form "Đặt lại ca demo" (tab W6): báo thêm luật trùng giờ
        if (n.func.split(TB_CU).length !== 2) throw Error('Không thấy câu thông báo cũ trong node ' + n.id)
        n.func = n.func.replace(TB_CU, TB_MOI)
    }
    doi++
}
if (!doi) { console.log('Không có gì thay đổi'); process.exit(0) }
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const sl = path.resolve(root, '..', 'sao_luu', 'flows_truoc_trung_gio_' + ngay)
fs.mkdirSync(sl, { recursive: true })
fs.copyFileSync(file, path.join(sl, 'flows.json'))
fs.writeFileSync(file, JSON.stringify(nodes, null, 2))
console.log('Đã cập nhật', doi, 'function "SQL ca demo" · sao lưu ở', sl)
