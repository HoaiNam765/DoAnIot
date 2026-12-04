/**
 * N21 - Cau hinh Node-RED (Tang 3 Middleware + Tang 4 Dashboard)
 * Chay: npm start  (trong thu muc NodeRED_N21)
 *   - Trinh soan flow : http://127.0.0.1:1880
 *   - Dashboard        : http://127.0.0.1:1880/dashboard  (dang nhap tai khoan giam thi, xem bi_mat.json)
 *   - Anh camera       : http://127.0.0.1:1880/anh/<ten file>
 *   - Bao cao cuoi ca  : http://127.0.0.1:1880/bao-cao/ca<ma ca>_<ngay>.csv  (tu xuat khi ca ket thuc)
 */
const fs = require('fs')
const path = require('path')

// Thông tin riêng (mật khẩu dashboard, token Telegram) để trong bi_mat.json, không ghi vào flow
let biMat = { dashboard: null, telegram: { token: '', chat_id: '' } }
try {
    biMat = JSON.parse(fs.readFileSync(path.join(__dirname, 'bi_mat.json'), 'utf8'))
} catch (e) {
    console.log('[N21] Khong doc duoc bi_mat.json -> dashboard khong dat mat khau, Telegram tat')
}

// Thư mục ảnh do camera AI lưu (dùng chung với CameraAI_N21)
const thuMucAnh = path.join(__dirname, 'anh_chup')
if (!fs.existsSync(thuMucAnh)) fs.mkdirSync(thuMucAnh)

// Tự động vận hành (lib/tu_dong.js): báo cáo CSV cuối ca và bản sao lưu CSDL
const tuDong = require('./lib/tu_dong')
for (const d of [tuDong.MAC_DINH.thuMucBaoCao, tuDong.MAC_DINH.thuMucSaoLuu]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d)
}

// Chỉ khi tự kiểm thử giao diện trên máy: đặt biến môi trường N21_TAT_DANG_NHAP=1 để tạm bỏ đăng nhập
const tatDangNhap = process.env.N21_TAT_DANG_NHAP === '1'
if (tatDangNhap) console.log('[N21] CANH BAO: dang tat dang nhap dashboard (N21_TAT_DANG_NHAP=1), chi dung de kiem thu')
const xacThuc = !tatDangNhap && biMat.dashboard && biMat.dashboard.pass_hash
    ? { user: biMat.dashboard.user, pass: biMat.dashboard.pass_hash }
    : undefined

module.exports = {
    flowFile: 'flows.json',
    flowFilePretty: true,
    uiPort: process.env.PORT || 1880,
    uiHost: '127.0.0.1',            // chỉ mở trên máy này

    // Phân quyền cơ bản: dashboard và ảnh chụp cần đăng nhập tài khoản giám thị
    httpNodeAuth: xacThuc,
    httpStaticAuth: xacThuc,
    httpStatic: [
        { path: thuMucAnh, root: '/anh/' },
        { path: tuDong.MAC_DINH.thuMucBaoCao, root: '/bao-cao/' }   // tải báo cáo CSV cuối ca (cũng cần đăng nhập)
    ],

    // Biến dùng chung cho các function node
    functionGlobalContext: {
        telegram: biMat.telegram || { token: '', chat_id: '' },
        thuMucAnh: thuMucAnh,
        tuDong: tuDong
    },
    functionExternalModules: false,

    logging: { console: { level: 'info', metrics: false, audit: false } },
    editorTheme: { projects: { enabled: false }, tours: false }
}
