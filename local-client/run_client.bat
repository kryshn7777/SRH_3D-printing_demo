@echo off
setlocal
title SRH MakerLab - Bambu Studio Station Gateway

echo ======================================================================
echo   SRH Berlin University of Applied Sciences - MakerLab Gateway
echo   Secondary Software: Bambu Studio Kiosk ^& CAD Access Client
echo ======================================================================
echo.

cd /d "%~dp0"

:: Check if Python is installed
where python >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Python was not found in PATH. Please install Python 3.
    pause
    exit /b 1
)

:: Start local backend server in a separate background window
echo [1/3] Starting Local Station Gateway Server on port 5175...
start "SRH MakerLab Gateway Server" /min python server.py

:: Wait 1.5 seconds for the server socket to initialize
timeout /t 2 /nobreak >nul

:: Launch Desktop Client in Native App Mode
echo [2/3] Launching Station GUI Desktop Window...

if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" (
    start "" "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" --app=http://127.0.0.1:5175 --window-size=1280,840
    goto launched
)

if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" (
    start "" "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://127.0.0.1:5175 --window-size=1280,840
    goto launched
)

:: Fallback standard browser
start http://127.0.0.1:5175

:launched
echo [3/3] Client Running!
echo.
echo - Workstation: MakerLab Station 01
echo - Target Model: EV hood final.stl
echo - Bambu Studio: C:\Program Files\Bambu Studio\bambu-studio.exe
echo.
echo Close this window or the app window when finished.
echo ======================================================================
