# Renders the test scene with Retina on the RTX card, on Windows.
# It needs: git, clang (LLVM) and the Microsoft C++ Build Tools. It needs no Vulkan SDK: the shaders are compiled already.
#   powershell -ExecutionPolicy Bypass -File run-retina.ps1 -Source \\wsl.localhost\<distro>\home\salvi\www\salvi\labs\3d-blood\render-test
param(
    [Parameter(Mandatory)][string]$Source,
    [string]$Work = "C:\retina-test"
)
$ErrorActionPreference = 'Stop'

New-Item -ItemType Directory -Force "$Work\tools\blood", "$Work\tools\oidn", "$Work\scene", "$Work\out" | Out-Null
robocopy "$Source\third_party\retina" "$Work\retina" /E /XD salida /NFL /NDL /NJH /NJS | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'copy of Retina failed' }
Copy-Item -Force "$Source\scene\*" "$Work\scene"
Copy-Item -Force "$Source\windows\downloads\*.zip" "$Work\tools"
tar -xf "$Work\tools\blood.zip" -C "$Work\tools\blood"
tar -xf "$Work\tools\oidn.zip" -C "$Work\tools\oidn" --strip-components 1

$blood = (Get-ChildItem "$Work\tools\blood" -Recurse -Filter blood.exe | Select-Object -First 1).FullName
$env:PATH = "$(Split-Path $blood);$Work\tools\oidn\bin;$env:PATH"
$env:BLOOD_TOOLCHAIN = 'local'
$clang = 'C:\Program Files\LLVM\bin\clang.exe'
if (Test-Path $clang) { $env:BLOOD_CC = $clang }

Set-Location "$Work\retina"
& $blood pkg fetch
if ($LASTEXITCODE) { throw 'blood pkg fetch failed' }
& $blood --color never build cortos.rendertest.main -o salida\rendertest.exe
if ($LASTEXITCODE) { throw 'build failed' }

# Job: frame x0 y0 width height samples seed exact out [denoise]
$jobs = @()
foreach ($spp in 16, 64, 128, 256, 512, 1024) { $jobs += "0 0 0 1920 1080 $spp 1 1 $Work\out\exact_$spp" }
$jobs += "0 0 0 1920 1080 4096 7 1 $Work\out\reference"
foreach ($spp in 16, 64, 128, 256) { $jobs += "0 0 0 1920 1080 $spp 1 1 $Work\out\clean_$spp denoise" }
foreach ($f in 0..9) { $jobs += "$f 0 0 1920 1080 128 $f 1 $Work\out\seq_$f denoise" }
$jobs | Set-Content -Encoding ascii "$Work\jobs.txt"

# Total GPU memory, twice per second.
$mem = Start-Process nvidia-smi -ArgumentList '--query-gpu=timestamp,memory.used', '--format=csv,noheader,nounits', '-lms', '500' `
    -RedirectStandardOutput "$Work\out\memory.csv" -PassThru -WindowStyle Hidden
try {
    & .\salida\rendertest.exe "$Work\scene" "$Work\jobs.txt" 2>&1 | Tee-Object "$Work\out\retina-gpu.log"
} finally {
    Stop-Process -Id $mem.Id -Force
}
New-Item -ItemType Directory -Force "$Source\work\windows" | Out-Null
Copy-Item -Force "$Work\out\*" "$Source\work\windows"
Write-Host "Done. Results are in $Source\work\windows"
