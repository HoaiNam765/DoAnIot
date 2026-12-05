// Cập nhật riêng node giao diện "Danh sách ca và lọc ngày" (trang Quản lý thi → nhóm Ca thi)
// từ cong_cu/danh_sach_ca.vue: thêm cột Đăng ký và nút Xóa ca thi (04/12/2026).
// Không chạy lại cap_nhat_camera.js vì script đó dựng lại nhiều node và sẽ đè các thay đổi sau 23/10/2026.
// Chạy lại được: node cong_cu/cap_nhat_xoa_ca.js (tự sao lưu flows.json vào sao_luu/). Chạy xong phải khởi động lại Node-RED.
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), file = path.join(root, 'flows.json')
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'))
const tpl = nodes.filter(n => n.type === 'ui-template' && n.name === 'Danh sách ca và lọc ngày')
if (tpl.length !== 1) throw Error('Phải có đúng 1 node "Danh sách ca và lọc ngày", thấy ' + tpl.length)
const moi = fs.readFileSync(path.join(__dirname, 'danh_sach_ca.vue'), 'utf8')
if (tpl[0].format === moi) { console.log('Không có gì thay đổi'); process.exit(0) }
const d = new Date(), p = n => String(n).padStart(2, '0')
const sl = path.resolve(root, '..', 'sao_luu', `flows_truoc_xoa_ca_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`)
fs.mkdirSync(sl, { recursive: true })
// Chỉ sao lưu lần chạy đầu trong ngày, để chạy lại không đè mất bản flow gốc
if (!fs.existsSync(path.join(sl, 'flows.json'))) fs.copyFileSync(file, path.join(sl, 'flows.json'))
tpl[0].format = moi
fs.writeFileSync(file, JSON.stringify(nodes, null, 2))
console.log('Đã cập nhật node', tpl[0].id, '· sao lưu ở', sl, '·', nodes.length, 'phần tử')
