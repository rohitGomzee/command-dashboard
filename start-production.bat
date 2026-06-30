@echo off
echo ============================================
echo  Unified Dashboard - Production Server
echo ============================================
echo.

cd /d "%~dp0"

echo [INFO] Starting production server...
echo [INFO] Working directory: %CD%
echo.

REM Check if node_modules exists
if not exist "node_modules\" (
    echo [ERROR] node_modules not found!
    echo [INFO] Running npm install...
    call npm install
    if errorlevel 1 (
        echo [ERROR] npm install failed!
        pause
        exit /b 1
    )
)

REM Check if .next exists (built)
if not exist ".next\" (
    echo [WARNING] Production build not found!
    echo [INFO] Running npm run build...
    call npm run build
    if errorlevel 1 (
        echo [ERROR] Build failed!
        pause
        exit /b 1
    )
)

echo [INFO] Starting server on port 3000...
echo [INFO] Dashboard will be available at http://localhost:3000
echo.
echo [TIP] Press Ctrl+C to stop the server
echo [TIP] Server logs will appear below
echo.

call npm start

pause
