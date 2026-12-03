# 계산기 실행 파일 빌드: 아이콘(icon.ico, icon.png) 생성 후 csc 로 컴파일
# 사용: powershell -ExecutionPolicy Bypass -File launcher\build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "C# 컴파일러를 찾을 수 없습니다: $csc" }

Add-Type -AssemblyName System.Drawing

function New-CalcIconPng([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $s = $size / 64.0
  function Box($color, $x, $y, $w, $h, $r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = [Math]::Max(1, $r * 2 * $s)
    $path.AddArc($x * $s, $y * $s, $d, $d, 180, 90)
    $path.AddArc(($x + $w) * $s - $d, $y * $s, $d, $d, 270, 90)
    $path.AddArc(($x + $w) * $s - $d, ($y + $h) * $s - $d, $d, $d, 0, 90)
    $path.AddArc($x * $s, ($y + $h) * $s - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    $brush = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($color))
    $g.FillPath($brush, $path)
  }
  Box '#2b2d31' 8 2 48 60 8          # 몸체
  Box '#c9d3b4' 13 8 38 14 3         # LCD
  Box '#e9b949' 13 27 10 5 2         # SHIFT
  Box '#ef5a5f' 25 27 10 5 2         # ALPHA
  foreach ($row in 0..2) { foreach ($col in 0..2) { Box '#e4e4e0' (13 + $col * 10) (36 + $row * 8) 8 6 2 } }
  Box '#3b6fd1' 43 36 8 6 2          # DEL
  Box '#3b6fd1' 43 44 8 6 2          # AC
  Box '#e4e4e0' 43 52 8 6 2
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  return ,$ms.ToArray()
}

# PNG 를 그대로 담는 ICO (Windows Vista 이상 지원)
$sizes = 16, 32, 48, 256
$pngs = $sizes | ForEach-Object { ,(New-CalcIconPng $_) }
$ico = New-Object System.IO.MemoryStream
$w = New-Object System.IO.BinaryWriter $ico
$w.Write([uint16]0); $w.Write([uint16]1); $w.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $dim = if ($sizes[$i] -ge 256) { 0 } else { $sizes[$i] }
  $w.Write([byte]$dim); $w.Write([byte]$dim); $w.Write([byte]0); $w.Write([byte]0)
  $w.Write([uint16]1); $w.Write([uint16]32)
  $w.Write([uint32]$pngs[$i].Length); $w.Write([uint32]$offset)
  $offset += $pngs[$i].Length
}
foreach ($p in $pngs) { $w.Write($p) }
$w.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $here 'icon.ico'), $ico.ToArray())
[System.IO.File]::WriteAllBytes((Join-Path $root 'icon.png'), $pngs[2])

$out = Join-Path $root 'fx-570ES 계산기.exe'
& $csc /nologo /target:winexe /optimize+ /codepage:65001 "/win32icon:$(Join-Path $here 'icon.ico')" "/out:$out" /r:System.Windows.Forms.dll (Join-Path $here 'FxCalc.cs')
if ($LASTEXITCODE -ne 0) { throw "컴파일 실패 ($LASTEXITCODE)" }
Write-Output "완료: $out"
