# Generates icons/icon{16,32,48,128}.png
# Usage (PowerShell): ./tools/make-icons.ps1            -> writes to ./icons
#                     ./tools/make-icons.ps1 -OutDir X  -> writes to X
param([string]$OutDir = (Join-Path $PSScriptRoot "..\icons"))
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force $OutDir | Out-Null

function New-RoundRect([single]$x, [single]$y, [single]$w, [single]$h, [single]$r) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}
function Pt([single]$x, [single]$y) { New-Object System.Drawing.PointF $x, $y }
function Brush([int]$r, [int]$g, [int]$b) { New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb($r, $g, $b)) }

foreach ($size in 16, 32, 48, 128) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.Clear([System.Drawing.Color]::Transparent)
  $g.ScaleTransform($size / 128, $size / 128)   # draw in 128x128 coordinates

  $slate = Brush 0x47 0x55 0x69
  $blue = Brush 0x25 0x63 0xeb
  $blueDark = Brush 0x1e 0x40 0xaf
  $white = Brush 0xff 0xff 0xff
  $amber = [System.Drawing.Color]::FromArgb(0xf5, 0x9e, 0x0b)

  # source monitor (left, slate)
  $g.FillPath($slate, (New-RoundRect 4 54 50 36 6))
  $g.FillRectangle($slate, 24, 90, 10, 8)
  $g.FillPath($slate, (New-RoundRect 15 96 28 6 3))

  # target monitor (right, blue, play mark)
  $g.FillPath($blue, (New-RoundRect 58 42 66 50 7))
  $g.FillRectangle($blueDark, 85, 92, 12, 9)
  $g.FillPath($blueDark, (New-RoundRect 71 99 40 7 3.5))
  $g.FillPolygon($white, [System.Drawing.PointF[]]@((Pt 82 54), (Pt 82 80), (Pt 104 67)))

  # arrow from source to target (amber arc)
  $pen = New-Object System.Drawing.Pen $amber, 10
  $pen.StartCap = 'Round'
  $g.DrawBezier($pen, (Pt 26 46), (Pt 30 14), (Pt 70 6), (Pt 88 22))
  $g.FillPolygon((New-Object System.Drawing.SolidBrush $amber),
    [System.Drawing.PointF[]]@((Pt 76 30), (Pt 104 38), (Pt 98 10)))

  $g.Dispose()
  $bmp.Save((Join-Path $OutDir "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}
