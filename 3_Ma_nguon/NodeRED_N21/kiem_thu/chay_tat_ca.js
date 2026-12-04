// Chạy toàn bộ kiểm thử tự động bằng một lệnh: npm test (trong thư mục NodeRED_N21).
//   1. Node.js : mọi file kiem_thu/*.test.js (luật ca, thẻ + mặt, Telegram, trạng thái cổng, tự động vận hành)
//   2. Python  : CameraAI_N21/test_*.py (nhận diện, đăng ký khuôn mặt, webcam tự hồi phục)
//   3. Python  : kiem_thu/test_*.py (công cụ đo thời gian)
// Python lấy từ CameraAI_N21/.venv nếu có, không thì dùng python trong PATH.
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const GOC = path.resolve(__dirname, '..')
const CAMERA = path.resolve(GOC, '..', 'CameraAI_N21')
const venv = path.join(CAMERA, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const python = fs.existsSync(venv) ? venv : 'python'
const testJs = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join('kiem_thu', f))

const buoc = [
    ['Node.js (' + testJs.length + ' tệp)', process.execPath, ['--test', ...testJs], GOC],
    ['Python: camera AI', python, ['-m', 'unittest', 'discover', '-p', 'test_*.py'], CAMERA],
    ['Python: công cụ đo', python, ['-m', 'unittest', 'discover', '-p', 'test_*.py'], __dirname],
]
const loi = []
for (const [ten, lenh, thamSo, thuMuc] of buoc) {
    console.log(`\n===== ${ten} =====`)
    const r = spawnSync(lenh, thamSo, { cwd: thuMuc, stdio: 'inherit' })
    if (r.status !== 0) loi.push(ten + (r.error ? ' (' + r.error.message + ')' : ''))
}
console.log(loi.length ? `\nKET QUA: co loi o ${loi.join(', ')}` : '\nKET QUA: tat ca kiem thu deu dat')
process.exit(loi.length ? 1 : 0)
