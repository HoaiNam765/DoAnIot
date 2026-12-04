// Cập nhật riêng node giao diện "Camera theo ca" (trang Giám sát cổng) từ cong_cu/giam_sat_camera.vue.
// Không chạy lại cap_nhat_camera.js vì script đó dựng lại nhiều node và sẽ đè các thay đổi sau 23/10/2026.
// Chạy lại được: node cong_cu/cap_nhat_trang_thai_cong.js (tự sao lưu flows.json vào sao_luu/).
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), file = path.join(root, 'flows.json')
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'))
const tpl = nodes.filter(n => n.type === 'ui-template' && n.name === 'Camera theo ca')
if (tpl.length !== 1) throw Error('Phải có đúng 1 node "Camera theo ca", thấy ' + tpl.length)
const moi = fs.readFileSync(path.join(__dirname, 'giam_sat_camera.vue'), 'utf8')
if (tpl[0].format === moi) { console.log('Không có gì thay đổi'); process.exit(0) }
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const sl = path.resolve(root, '..', 'sao_luu', 'flows_truoc_trang_thai_cong_' + ngay)
fs.mkdirSync(sl, { recursive: true })
fs.copyFileSync(file, path.join(sl, 'flows.json'))
tpl[0].format = moi
fs.writeFileSync(file, JSON.stringify(nodes, null, 2))
console.log('Đã cập nhật node', tpl[0].id, '· sao lưu ở', sl)
