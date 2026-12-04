<#
  N21 - Chạy cả hệ thống bằng một lệnh (04/12/2026).
  Đặt cùng thư mục với NodeRED_N21, CameraAI_N21, Wokwi_N21_VSCode. Cách dùng:
    chay_he_thong.bat                    bấm đúp: chạy Node-RED + Camera AI, mở Dashboard và VS Code (Wokwi)
    .\chay_he_thong.ps1 -Camera 1        dùng webcam số 1
    .\chay_he_thong.ps1 -KhongCamera     chỉ chạy Node-RED
    .\chay_he_thong.ps1 -CuaSoCamera     hiện cửa sổ xem trước của camera
    .\chay_he_thong.ps1 -AnhThu anh.jpg  camera AI dùng ảnh tĩnh thay webcam (thử khi không có webcam)
    .\chay_he_thong.ps1 -Tat             tắt hết (hoặc bấm đúp tat_he_thong.bat)
  Node-RED và Camera AI chạy trong hai cửa sổ riêng; bị tắt hay lỗi thì tự chạy lại sau vài giây (giu_chay.ps1).
  Lần đầu chạy, script tự cài thư viện Node-RED (npm install) và môi trường Python của camera.
  Wokwi vẫn bấm F1 -> Wokwi: Start Simulator trong VS Code (bản miễn phí không chạy được từ dòng lệnh).
#>
param(
    [int]$Camera = 0,
    [switch]$KhongCamera,
    [string]$AnhThu = '',
    [switch]$CuaSoCamera,
    [switch]$KhongMoTrinhDuyet,
    [switch]$KhongMoVSCode,
    [ValidateSet('Normal', 'Minimized')][string]$KieuCuaSo = 'Normal',
    [switch]$Tat
)
$ErrorActionPreference = 'Stop'
$goc = $PSScriptRoot
$nr = Join-Path $goc 'NodeRED_N21'
$cam = Join-Path $goc 'CameraAI_N21'
$wk = Join-Path $goc 'Wokwi_N21_VSCode'
$dangChay = Join-Path $goc '.dang_chay'      # PID cửa sổ giữ chạy của từng thành phần
$giu = Join-Path $goc 'giu_chay.ps1'

function Ghi($s, $mau = 'Gray') { Write-Host "[N21] $s" -ForegroundColor $mau }

# PID cửa sổ giữ chạy của một thành phần, nếu nó còn sống
function Get-PidDangChay($ten) {
    $f = Join-Path $dangChay "$ten.pid"
    if (-not (Test-Path $f)) { return $null }
    $id = [int](Get-Content $f -Raw)
    if (Get-Process -Id $id -ErrorAction SilentlyContinue) { return $id }
    Remove-Item $f -Force
    return $null
}

function Stop-HeThong {
    foreach ($ten in 'NodeRED', 'Camera') {
        $id = Get-PidDangChay $ten
        if ($id) {
            & taskkill.exe /PID $id /T /F | Out-Null       # tắt cửa sổ giữ chạy và chương trình con của nó
            Remove-Item (Join-Path $dangChay "$ten.pid") -Force -ErrorAction SilentlyContinue
            Ghi "Da tat $ten (PID $id)" 'Yellow'
        } else {
            Ghi "$ten khong chay"
        }
    }
}

if ($Tat) { Stop-HeThong; return }

# ---------- Kiểm tra, cài lần đầu ----------
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Ghi 'Chua cai Node.js (ban 22 tro len): https://nodejs.org' 'Red'; exit 1 }
if (-not (Test-Path (Join-Path $nr 'node_modules\node-red\red.js'))) {
    Ghi 'Lan dau chay: cai thu vien Node-RED (npm install)...' 'Cyan'
    Push-Location $nr
    try { & npm.cmd install } finally { Pop-Location }
}
if (-not $KhongCamera -and -not (Test-Path (Join-Path $cam '.venv\Scripts\python.exe'))) {
    Ghi 'Lan dau chay: tao moi truong Python cho Camera AI (python -m venv + pip install)...' 'Cyan'
    Push-Location $cam
    try { & python -m venv .venv; & .\.venv\Scripts\pip.exe install -r requirements.txt } finally { Pop-Location }
}
New-Item -ItemType Directory -Force $dangChay | Out-Null

function Start-ThanhPhan($ten, $thamSo) {
    if (Get-PidDangChay $ten) { Ghi "$ten dang chay roi, bo qua" 'Yellow'; return }
    $ds = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$giu`"", '-Loai', $ten) + $thamSo
    $p = Start-Process powershell.exe -ArgumentList $ds -WindowStyle $KieuCuaSo -PassThru
    Set-Content -Path (Join-Path $dangChay "$ten.pid") -Value $p.Id
    Ghi "Da mo cua so $ten (PID $($p.Id)), tu chay lai neu bi tat" 'Green'
}

# ---------- Node-RED (bỏ qua nếu cổng 1880 đã có chương trình khác) ----------
$ban = Get-NetTCPConnection -LocalPort 1880 -State Listen -ErrorAction SilentlyContinue
if ($ban -and -not (Get-PidDangChay 'NodeRED')) {
    Ghi 'Cong 1880 dang bi chiem (Node-RED chay o noi khac?). Bo qua Node-RED.' 'Yellow'
} else {
    Start-ThanhPhan 'NodeRED' @()
}

# ---------- Camera AI ----------
if (-not $KhongCamera) {
    $ts = @('-Camera', $Camera)
    if ($AnhThu) { $ts += @('-AnhThu', "`"$((Resolve-Path $AnhThu).Path)`"") }
    if ($CuaSoCamera) { $ts += '-CuaSoCamera' }
    Start-ThanhPhan 'Camera' $ts
}

# ---------- Chờ Node-RED rồi mở Dashboard ----------
Ghi 'Cho Node-RED san sang (toi da 90 s)...'
$san = $false
for ($i = 0; $i -lt 90 -and -not $san; $i++) {
    try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 'http://127.0.0.1:1880/' | Out-Null; $san = $true }
    catch { Start-Sleep -Seconds 1 }
}
if ($san) {
    Ghi 'Node-RED san sang: http://127.0.0.1:1880/dashboard' 'Green'
    if (-not $KhongMoTrinhDuyet) { Start-Process 'http://127.0.0.1:1880/dashboard' }
} else {
    Ghi 'Node-RED chua tra loi sau 90 s, xem cua so Node-RED' 'Red'
}

# ---------- Wokwi: mở VS Code ở thư mục mô phỏng ----------
if (-not $KhongMoVSCode) {
    $code = (Get-Command code -ErrorAction SilentlyContinue).Source
    if ($code) { & $code $wk; Ghi 'Da mo VS Code: bam F1 -> Wokwi: Start Simulator' 'Cyan' }
    else { Ghi "Mo VS Code o thu muc $wk roi bam F1 -> Wokwi: Start Simulator" 'Cyan' }
}
Ghi 'Tat he thong: bam dup tat_he_thong.bat (hoac .\chay_he_thong.ps1 -Tat)'
