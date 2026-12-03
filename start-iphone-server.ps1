# 같은 Wi-Fi 의 아이폰 Safari 에서 계산기를 열 수 있도록 임시 로컬 서버 실행
# 사용: powershell -ExecutionPolicy Bypass -File start-iphone-server.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8570

$ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.PrefixOrigin -ne 'WellKnown' } |
  Select-Object -First 1 -ExpandProperty IPAddress)
if (-not $ip) { $ip = 'localhost' }

$node = if (Get-Command node -ErrorAction SilentlyContinue) { 'node' }
  elseif (Test-Path 'C:\nvm4w\nodejs\node.exe') { 'C:\nvm4w\nodejs\node.exe' }
  else { throw 'Node.js 를 찾을 수 없습니다.' }

$serverCode = @'
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = process.argv[2];
const port = Number(process.argv[3]);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
http.createServer((req, res) => {
  const rel = decodeURIComponent((req.url || '/').split('?')[0]);
  const safe = path.normalize(rel === '/' ? '/index.html' : rel).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(root, safe);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('Not Found'); return;
  }
  const ext = path.extname(file).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
}).listen(port, '0.0.0.0', () => {
  console.log('서버 실행 중 (종료: Ctrl+C)');
});
'@

Write-Host ""
Write-Host "아이폰 Safari 주소창에 아래 주소를 입력하세요 (같은 Wi-Fi):" -ForegroundColor Green
Write-Host "  http://${ip}:${port}/" -ForegroundColor Cyan
Write-Host "열린 뒤 [공유 버튼] -> [홈 화면에 추가] 를 누르면 앱처럼 실행됩니다." -ForegroundColor Yellow
Write-Host ""

& $node -e $serverCode $root $port
