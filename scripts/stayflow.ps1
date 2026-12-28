# Chạy StayFlow trên Windows, không cần Docker hay WSL. Bấm đúp StayFlow.cmd ở thư mục gốc là gọi vào đây.
#   StayFlow.cmd                      mở app (lần đầu tự build, tạo khóa, tạo database)
#   StayFlow.cmd cap-nhat             build lại sau khi lấy mã nguồn mới
#   StayFlow.cmd sao-luu              sao lưu ngay
#   StayFlow.cmd dat-lai <tên>        đặt lại mật khẩu cho một tài khoản
#   StayFlow.cmd chuyen <thư mục data của bản cũ>             chạy thử việc chuyển dữ liệu, không ghi gì
#   StayFlow.cmd chuyen <thư mục data của bản cũ> chay-that   chuyển thật
param([string]$Viec = '', [string]$Gia1 = '', [string]$Gia2 = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$root = Split-Path $PSScriptRoot -Parent
$be = Join-Path $root 'stayflow_be'
$fe = Join-Path $root 'stayflow_fe'

function Stop-Setup([string]$text) { Write-Host "`n$text`n" -ForegroundColor Red; exit 1 }

# Tìm chương trình: cài sẵn trên máy, hoặc giải nén vào thư mục tools của dự án hay stayflow-tools bên cạnh.
function Find-Program([string]$exe, [string[]]$places) {
  $found = Get-Command $exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($found) { return Split-Path $found.Source }
  foreach ($p in $places) {
    $hit = Get-ChildItem -Path $p -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
    if ($hit) { return $hit.DirectoryName }
  }
  return ''
}

function Update-App {
  $go = Find-Program 'go.exe' @("$root\tools\go*\bin\go.exe", "$root\..\stayflow-tools\go*\bin\go.exe", "$root\..\stayflow-tools\go*\go\bin\go.exe")
  $node = Find-Program 'node.exe' @("$env:ProgramFiles\nodejs\node.exe")
  if (-not $go) { Stop-Setup 'Chưa có Go. Tải bản Windows tại https://go.dev/dl, cài xong rồi mở lại StayFlow.' }
  if (-not $node) { Stop-Setup 'Chưa có Node.js. Tải bản 22 trở lên tại https://nodejs.org, cài xong rồi mở lại StayFlow.' }
  $env:PATH = "$go;$node;$env:PATH"
  $env:CGO_ENABLED = '0'
  Write-Host 'Đang build máy chủ...'
  Push-Location $be
  & go build -trimpath '-ldflags=-s -w' -o bin/ ./cmd/server ./cmd/tool
  $ok = $LASTEXITCODE -eq 0
  Pop-Location
  if (-not $ok) { Stop-Setup 'Build máy chủ bị lỗi. Nếu StayFlow đang mở ở cửa sổ khác thì đóng lại rồi thử lại.' }
  Write-Host 'Đang build giao diện...'
  Push-Location $fe
  $lock = Get-Item 'package-lock.json'
  if (-not (Test-Path 'node_modules\.package-lock.json') -or (Get-Item 'node_modules\.package-lock.json').LastWriteTime -lt $lock.LastWriteTime) { & npm.cmd ci --no-fund --no-audit }
  & npm.cmd run build --silent -- --logLevel warn
  $ok = $LASTEXITCODE -eq 0
  Pop-Location
  if (-not $ok) { Stop-Setup 'Build giao diện bị lỗi.' }
}

if ($Viec -eq 'cap-nhat') { Update-App; Write-Host "`nXong. Mở lại StayFlow để dùng bản mới."; exit 0 }
if (-not (Test-Path "$be\bin\tool.exe") -or -not (Test-Path "$be\bin\server.exe") -or -not (Test-Path "$fe\dist\index.html")) { Update-App }

$env:STAYFLOW_PG = Find-Program 'pg_ctl.exe' @("$root\tools\pgsql\bin\pg_ctl.exe", "$root\..\stayflow-tools\postgresql-17*\pgsql\bin\pg_ctl.exe", "$env:ProgramFiles\PostgreSQL\17\bin\pg_ctl.exe")
if (-not $env:STAYFLOW_PG) { Stop-Setup "Chưa có PostgreSQL 17. Tải file zip cho Windows tại https://www.enterprisedb.com/download-postgresql-binaries,`ngiải nén sao cho có $root\tools\pgsql\bin, rồi mở lại StayFlow." }

switch ($Viec) {
  '' { $lenh = @() }
  'sao-luu' { $lenh = @('backup') }
  'dat-lai' { $lenh = @('reset-password', $Gia1) }
  'chuyen' {
    if (-not $Gia1) { Stop-Setup 'Thiếu thư mục data của bản cũ.' }
    $lenh = @('import-old', (Resolve-Path $Gia1).Path) + $(if ($Gia2) { @($Gia2) } else { @() })
  }
  default { Get-Content $PSCommandPath -Encoding UTF8 -TotalCount 7 | ForEach-Object { $_ -replace '^# ?', '' }; exit 1 }
}
Set-Location $be
& "$be\bin\tool.exe" native @lenh
exit $LASTEXITCODE
