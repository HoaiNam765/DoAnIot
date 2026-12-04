// Cập nhật riêng node giao diện "Danh sách đã vào / chưa vào" (trang Điểm danh theo ca) từ cong_cu/diem_danh_ca.vue:
// thêm cột "Ảnh nhận diện" (ảnh camera chụp lúc vào, điểm giống, lần bị từ chối gần nhất) — 04/12/2026.
// Không chạy lại cap_nhat_camera.js vì script đó dựng lại nhiều node và sẽ đè các thay đổi sau 23/10/2026.
// Chạy lại được: node cong_cu/cap_nhat_anh_diem_danh.js (tự sao lưu flows.json vào sao_luu/). Chạy xong phải khởi động lại Node-RED.
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), file = path.join(root, 'flows.json')
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'))
const tpl = nodes.filter(n => n.type === 'ui-template' && n.name === 'Danh sách đã vào / chưa vào')
if (tpl.length !== 1) throw Error('Phải có đúng 1 node "Danh sách đã vào / chưa vào", thấy ' + tpl.length)
const moi = fs.readFileSync(path.join(__dirname, 'diem_danh_ca.vue'), 'utf8')
if (tpl[0].format === moi) { console.log('Không có gì thay đổi'); process.exit(0) }
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const sl = path.resolve(root, '..', 'sao_luu', 'flows_truoc_anh_diem_danh_' + ngay)
fs.mkdirSync(sl, { recursive: true })
fs.copyFileSync(file, path.join(sl, 'flows.json'))
tpl[0].format = moi
fs.writeFileSync(file, JSON.stringify(nodes, null, 2))
console.log('Đã cập nhật node', tpl[0].id, '· sao lưu ở', sl)
