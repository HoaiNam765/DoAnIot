<#
  N21 - Giữ một thành phần luôn chạy: thoát hay lỗi thì tự chạy lại (chay_he_thong.ps1 gọi, mỗi thành phần một cửa sổ).
    -Loai NodeRED : node node_modules\node-red\red.js --userDir . --settings settings.js   (trong NodeRED_N21)
    -Loai Camera  : .venv\Scripts\python.exe camera_ao.py --camera <n> --khong-cua-so       (trong CameraAI_N21)
  Mỗi lần bắt đầu / dừng ghi vào nhat_ky_chay\giu_chay.log. Đóng cửa sổ hoặc chạy tat_he_thong.bat để tắt hẳn.
#>
param(
    [ValidateSet('NodeRED', 'Camera')][string]$Loai,
    [int]$Camera = 0,
    [string]$AnhThu = '',
    [switch]$CuaSoCamera
)
$goc = $PSScriptRoot
$nhatKy = Join-Path $goc 'nhat_ky_chay'
New-Item -ItemType Directory -Force $nhatKy | Out-Null
$log = Join-Path $nhatKy 'giu_chay.log'
$Host.UI.RawUI.WindowTitle = "N21 - $Loai (tu chay lai khi bi tat)"

if ($Loai -eq 'NodeRED') {
    $thuMuc = Join-Path $goc 'NodeRED_N21'
    $lenh = (Get-Command node).Source
    $ts = @('node_modules\node-red\red.js', '--userDir', '.', '--settings', 'settings.js')
} else {
    $thuMuc = Join-Path $goc 'CameraAI_N21'
    $lenh = Join-Path $thuMuc '.venv\Scripts\python.exe'
    $ts = @('camera_ao.py', '--camera', $Camera)
    if ($AnhThu) { $ts += @('--anh', $AnhThu) }
    if (-not $CuaSoCamera) { $ts += '--khong-cua-so' }
}

function Write-NhatKy($s) {
    Add-Content -Path $log -Value ("{0:yyyy-MM-dd HH:mm:ss} {1} {2}" -f (Get-Date), $Loai, $s) -Encoding UTF8
}

$lan = 0
while ($true) {
    $lan++
    $batDau = Get-Date
    Write-NhatKy "bat dau (lan $lan)"
    Write-Host ("[N21] {0:HH:mm:ss} Chay {1} (lan {2})" -f $batDau, $Loai, $lan) -ForegroundColor Green
    Push-Location $thuMuc
    try { & $lenh @ts } finally { Pop-Location }
    $ma = $LASTEXITCODE
    $giay = [int]((Get-Date) - $batDau).TotalSeconds
    $cho = if ($giay -lt 15) { 15 } else { 3 }       # vừa chạy đã thoát (lỗi cấu hình?) -> chờ lâu hơn
    Write-NhatKy "dung sau $giay s (ma $ma), chay lai sau $cho s"
    Write-Host "[N21] $Loai da dung (ma $ma) sau $giay s. Tu chay lai sau $cho s. Dong cua so nay de tat han." -ForegroundColor Yellow
    Start-Sleep -Seconds $cho
}
