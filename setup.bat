@echo off
cd /d "%~dp0"

where node >nul 2>&1
if not %errorlevel%==0 (
  echo [ERROR] Node.js is not installed. Install it from https://nodejs.org/ and run setup.bat again.
  pause
  exit /b 1
)

where python >nul 2>&1
if not %errorlevel%==0 (
  echo [ERROR] Python 3 is not installed. Install it from https://www.python.org/ (check "Add python.exe to PATH") and run setup.bat again.
  pause
  exit /b 1
)

echo [1/3] Checking ViGEmBus driver...
powershell -NoProfile -Command "if (-not (Get-PnpDevice | Where-Object { $_.FriendlyName -match 'ViGEm|Nefarius Virtual Gamepad' })) { winget install ViGEm.ViGEmBus --accept-package-agreements --accept-source-agreements }"

echo [2/3] Installing Node.js dependencies...
call npm install

echo [3/3] Setting up Python virtual environment...
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install websockets
powershell -NoProfile -Command "$meta = Invoke-RestMethod -Uri 'https://pypi.org/pypi/vgamepad/0.2.0/json'; $url = ($meta.urls | Where-Object { $_.packagetype -eq 'sdist' }).url; Invoke-WebRequest -Uri $url -OutFile '.venv\vgamepad.tar.gz'; tar -xzf '.venv\vgamepad.tar.gz' -C '.venv\Lib\site-packages' --strip-components=1 'vgamepad-0.2.0/vgamepad'; Remove-Item '.venv\vgamepad.tar.gz' -Force"

echo.
echo Setup complete! Double-click start-stream.bat to launch.
pause
