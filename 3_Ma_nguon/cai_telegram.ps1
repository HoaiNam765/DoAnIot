<#
  N21 - Cài Telegram Bot cho hệ thống: dán token BotFather một lần, script kiểm tra với Telegram
  rồi ghi token + chat_id vào NodeRED_N21\bi_mat.json (giữ nguyên phần mật khẩu Dashboard).
  Cách dùng: bấm đúp cai_telegram.bat. Trước đó mở bot trên Telegram, bấm Start và nhắn 1 tin.
  Token chỉ nằm trong bi_mat.json trên máy này (tệp này không nộp, không đẩy lên GitHub).
  Tham số để kiểm thử: -Token, -ChatId, -File <json khác>, -BoQuaKiemTra (không gọi Telegram), -KhongGuiThu.
#>
param([string]$Token = '', [string]$ChatId = '', [string]$File = '', [switch]$BoQuaKiemTra, [switch]$KhongGuiThu)
$ErrorActionPreference = 'Stop'
if (-not $File) { $File = Join-Path $PSScriptRoot 'NodeRED_N21\bi_mat.json' }
function Ghi($s, $mau = 'Gray') { Write-Host "[N21] $s" -ForegroundColor $mau }

$bm = if (Test-Path $File) { Get-Content $File -Raw -Encoding UTF8 | ConvertFrom-Json } else { New-Object psobject }
if ($bm.PSObject.Properties.Name -notcontains 'telegram') {
    $bm | Add-Member -NotePropertyName telegram -NotePropertyValue (New-Object psobject -Property @{ token = ''; chat_id = '' })
}
$tg = $bm.telegram

if (-not $Token) { Ghi 'Dan token BotFather gui (chuot phai de dan), roi bam Enter:' 'Cyan'; $Token = Read-Host }
$Token = $Token.Trim()
if ($Token -notmatch '^\d{5,}:[A-Za-z0-9_-]{30,}$') { Ghi 'Token khong dung dang <so>:<chuoi>. Chay lai va dan dung token.' 'Red'; exit 1 }

[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$api = "https://api.telegram.org/bot$Token"
if (-not $BoQuaKiemTra) {
    try { $me = Invoke-RestMethod "$api/getMe" -TimeoutSec 15 }
    catch { Ghi 'Telegram tu choi token (sai token?). Xem lai tin nhan cua BotFather.' 'Red'; exit 1 }
    Ghi "Token hop le: bot @$($me.result.username)" 'Green'
}

# chat_id: lấy theo tham số, hoặc giữ cái đang có, hoặc lấy từ tin nhắn gần nhất gửi cho bot
if (-not $ChatId) { $ChatId = [string]$tg.chat_id }
if (-not $ChatId -and -not $BoQuaKiemTra) {
    $cuoi = (Invoke-RestMethod "$api/getUpdates" -TimeoutSec 15).result | Where-Object { $_.message } | Select-Object -Last 1
    if ($cuoi) { $ChatId = [string]$cuoi.message.chat.id }
}
if (-not $ChatId) { Ghi 'Chua co chat_id: mo bot tren Telegram, bam Start, nhan 1 tin roi chay lai.' 'Yellow'; exit 1 }
Ghi "chat_id: $ChatId"

# Ghi lại bi_mat.json: UTF-8 không BOM (Node.js đọc được), giữ các phần khác
$tg | Add-Member -NotePropertyName token -NotePropertyValue $Token -Force
$tg | Add-Member -NotePropertyName chat_id -NotePropertyValue $ChatId -Force
[IO.File]::WriteAllText($File, ($bm | ConvertTo-Json -Depth 6), (New-Object Text.UTF8Encoding $false))
Ghi "Da ghi token va chat_id vao $File" 'Green'

if (-not $BoQuaKiemTra -and -not $KhongGuiThu) {
    $tra = Read-Host '[N21] Gui 1 tin thu toi Telegram de kiem tra? (c/k)'
    if ($tra -match '^[cCyY]') {
        $body = @{ chat_id = $ChatId; text = '[N21 Cong thi] Da ket noi Telegram cho he thong cong thi.' } | ConvertTo-Json
        Invoke-RestMethod "$api/sendMessage" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) | Out-Null
        Ghi 'Da gui tin thu, xem Telegram tren dien thoai.' 'Green'
    }
}
Ghi 'Chay lai he thong de Node-RED doc token moi: tat_he_thong.bat roi chay_he_thong.bat'
