// Thêm nhóm ⑥ "Tự động vận hành" vào tab W5 của flows.json (04/12/2026):
//   - Mỗi 60 giây: ca nào đã kết thúc mà chưa có báo cáo -> xuất CSV (bao_cao_ca/) + sao lưu CSDL,
//     báo lên Dashboard và Telegram (dùng lại node "Thông báo dashboard", "Soạn tin Telegram")
//   - Khi khởi động (bỏ qua nếu vừa sao lưu < 6 giờ) và 23:55 hằng ngày: sao lưu CSDL (sao_luu_csdl/, giữ 30 bản)
// Logic nằm ở lib/tu_dong.js (có kiểm thử kiem_thu/tu_dong.test.js); settings.js nạp nó vào global 'tuDong'.
// Chạy lại được: node cong_cu/cap_nhat_tu_dong.js (tự sao lưu flows.json vào sao_luu/, thay đúng các node của nhóm này).
const fs = require('fs'), path = require('path')
const root = path.resolve(__dirname, '..'), file = path.join(root, 'flows.json')
const nodes = JSON.parse(fs.readFileSync(file, 'utf8'))

const TAB = 'W5 - Xu ly cong thi'
const tab = nodes.find(n => n.type === 'tab' && n.label === TAB)
if (!tab) throw Error('Không thấy tab ' + TAB)
const motNode = (loai, ten) => {
    const ds = nodes.filter(n => n.type === loai && n.name === ten)
    if (ds.length !== 1) throw Error(`Phải có đúng 1 node ${loai} "${ten}", thấy ${ds.length}`)
    return ds[0].id
}
const thongBao = motNode('ui-notification', 'Thông báo dashboard')
const telegram = motNode('function', 'Soạn tin Telegram')

const ID = (k) => 'f6d10000000000' + String(k).padStart(2, '0')
const cu = new Set([1, 2, 3, 4, 5, 6].map(ID))
const conLai = nodes.filter(n => !cu.has(n.id))
const y0 = Math.max(...conLai.filter(n => n.z === tab.id).map(n => n.y || 0)) + 90

const ham = (moTa, than) => `// ${moTa}\nconst tuDong = global.get('tuDong');\n` +
    `if (!tuDong) { node.warn('Chua nap lib/tu_dong.js (kiem tra settings.js)'); return null; }\n${than}\nreturn null;\n`

const them = [
    { id: ID(1), type: 'comment', z: tab.id, name: '⑥ Tự động vận hành: hết ca tự xuất báo cáo CSV (bao_cao_ca/) và sao lưu CSDL; sao lưu khi khởi động và 23:55 hằng ngày (lib/tu_dong.js)', info: '', x: 560, y: y0, wires: [] },
    { id: ID(2), type: 'inject', z: tab.id, name: 'Mỗi 60 giây: có ca vừa kết thúc?', props: [{ p: 'payload' }], repeat: '60', crontab: '', once: true, onceDelay: '20', topic: '', payload: '', payloadType: 'date', x: 230, y: y0 + 60, wires: [[ID(3)]] },
    { id: ID(3), type: 'function', z: tab.id, name: 'Tự xuất báo cáo cuối ca', outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x: 560, y: y0 + 60, wires: [[thongBao, telegram]],
      func: ham('Ca nào đã kết thúc mà chưa có báo cáo -> xuất CSV vào bao_cao_ca/ (tải ở /bao-cao/<tên file>) rồi sao lưu CSDL',
        "tuDong.xuLyCuoiCa(new Date()).then((kq) => {\n" +
        "    if (!kq.length) return node.done();\n" +
        "    node.status({ fill: 'green', shape: 'dot', text: 'da xuat ' + kq.map((r) => r.ten_file).join(', ') });\n" +
        "    node.send([kq.map((r) => ({ bao_cao: r, payload: 'Ca ' + r.ma_ca + ' (' + r.ten_mon + ') da ket thuc: co mat ' + r.co_mat + '/' + r.tong + ', vang ' + r.vang + '. Bao cao: /bao-cao/' + r.ten_file }))]);\n" +
        "    node.done();\n" +
        "}).catch((e) => { node.status({ fill: 'red', shape: 'ring', text: e.message }); node.error('Tu dong cuoi ca loi: ' + e.message, msg); });") },
    { id: ID(4), type: 'inject', z: tab.id, name: 'Khi khởi động', props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }], repeat: '', crontab: '', once: true, onceDelay: '30', topic: 'khoi_dong', payload: '', payloadType: 'date', x: 200, y: y0 + 120, wires: [[ID(6)]] },
    { id: ID(5), type: 'inject', z: tab.id, name: '23:55 hằng ngày', props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }], repeat: '', crontab: '55 23 * * *', once: false, onceDelay: 0.1, topic: 'hang_ngay', payload: '', payloadType: 'date', x: 210, y: y0 + 170, wires: [[ID(6)]] },
    { id: ID(6), type: 'function', z: tab.id, name: 'Sao lưu CSDL', outputs: 1, timeout: 0, noerr: 0, initialize: '', finalize: '', libs: [], x: 540, y: y0 + 145, wires: [[]],
      func: ham('Sao lưu n21.db vào sao_luu_csdl/ (giữ 30 bản). Khi khởi động: bỏ qua nếu bản gần nhất mới hơn 6 giờ; 23:55: luôn sao lưu',
        "const viec = msg.topic === 'hang_ngay' ? tuDong.saoLuuCSDL(new Date(), { lyDo: 'hang_ngay' }) : tuDong.saoLuuNeuCan(new Date(), { lyDo: 'khoi_dong' });\n" +
        "viec.then((kq) => {\n" +
        "    node.status(kq.bo_qua ? { fill: 'grey', shape: 'ring', text: 'bo qua, gan nhat ' + kq.gan_nhat } : { fill: 'green', shape: 'dot', text: 'da sao luu ' + kq.ten_file });\n" +
        "    node.done();\n" +
        "}).catch((e) => { node.status({ fill: 'red', shape: 'ring', text: e.message }); node.error('Sao luu loi: ' + e.message, msg); });") },
]

const moi = conLai.concat(them)
if (JSON.stringify(moi) === JSON.stringify(nodes)) { console.log('Không có gì thay đổi'); process.exit(0) }
const ngay = new Date().toISOString().slice(0, 10).replace(/-/g, '')
const sl = path.resolve(root, '..', 'sao_luu', 'flows_truoc_tu_dong_' + ngay)
fs.mkdirSync(sl, { recursive: true })
if (!fs.existsSync(path.join(sl, 'flows.json'))) fs.copyFileSync(file, path.join(sl, 'flows.json'))
fs.writeFileSync(file, JSON.stringify(moi, null, 2))
console.log(`Đã thêm ${them.length} node vào tab ${TAB} (tổng ${moi.length} phần tử) · sao lưu ở ${sl}`)
