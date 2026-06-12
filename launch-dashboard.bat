@echo off
echo Starting Unified Dashboard...
echo.

cd /d "C:\Users\Rohit\.openclaw\workspace\unified-dashboard"

REM Start the dashboard server
start "Unified Dashboard Server" npm run dev

REM Wait 5 seconds for server to initialize
timeout /t 5 /nobreak >nul

REM Open browser
start http://localhost:3003

echo.
echo Dashboard is starting...
echo Server: http://localhost:3003
echo.
echo Press any key to exit this window.
pause >nul
