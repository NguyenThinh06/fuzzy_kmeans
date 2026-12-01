$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

$Python = Join-Path $Root ".venv\Scripts\python.exe"
if (-not (Test-Path $Python)) {
    $Python = "python"
}

Write-Host "[1/3] Building frontend production bundle..."
Push-Location (Join-Path $Root "frontend")
npm run build
Pop-Location

Write-Host "[2/3] Checking PyInstaller..."
& $Python -m PyInstaller --version 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Error "PyInstaller is not installed. Run: $Python -m pip install pyinstaller"
}

Write-Host "[3/3] Packaging FuzzyKMeansStudio.exe..."
& $Python -m PyInstaller --noconfirm --clean (Join-Path $Root "fuzzy_kmeans.spec")

Write-Host "Done! Executable created at: $(Join-Path $Root 'dist\FuzzyKMeansStudio.exe')"
