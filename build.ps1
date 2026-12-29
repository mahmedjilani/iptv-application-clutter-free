# Builds dist\IPTVPlayer.exe. Needs Python 3.12 or later on Windows.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
python -m pip install --quiet pyinstaller==6.22.3
python -m PyInstaller --noconfirm --clean --onefile --windowed --name IPTVPlayer --icon web/icon.ico --add-data "web;web" --add-data "licenses;licenses" --hidden-import installer server.py
if ($LASTEXITCODE) { exit $LASTEXITCODE }
