@echo off
cd /d "%~dp0"

echo Starting Web Gamepad Stream server...
start "Game Stream Server" cmd /k "node server.js"

echo Starting Xbox Virtual Controller Bridge...
start "Xbox Controller Bridge" cmd /k ".\.venv\Scripts\python.exe bridge.py"

timeout /t 2 /nobreak >nul

if exist ".\cloudflared.exe" (
  echo Starting Cloudflare HTTPS Tunnel...
  start "Cloudflare Tunnel (Share HTTPS URL)" cmd /k ".\cloudflared.exe tunnel --url http://127.0.0.1:3456"
) else (
  where cloudflared >nul 2>&1
  if %errorlevel%==0 (
    echo Starting Cloudflare HTTPS Tunnel...
    start "Cloudflare Tunnel (Share HTTPS URL)" cmd /k "cloudflared tunnel --url http://127.0.0.1:3456"
  ) else (
    echo [Info] cloudflared not found. For an external HTTPS link, place cloudflared.exe here or run:
    echo        winget install Cloudflare.cloudflared
  )
)

echo Opening Host page in browser...
start "" "http://localhost:3456/host"
