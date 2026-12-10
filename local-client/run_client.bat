@echo off
setlocal
title SRH MakerLab - Bambu Studio Station Gateway

echo ======================================================================
echo   SRH Berlin University of Applied Sciences - MakerLab Gateway
echo   Lab PC client: approved models into Bambu Studio
echo ======================================================================
echo.

cd /d "%~dp0"

:: Check if Python is installed
where python >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Python was not found in PATH. Please install Python 3.11 or newer.
    pause
    exit /b 1
)
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] This client needs Python 3.11 or newer. Found:
    python --version
    pause
    exit /b 1
)

:: A second server would share the port and the old one would keep answering
:: (only a listening socket shows 0.0.0.0:0, in every Windows language)
netstat -ano -p tcp | findstr /C:"127.0.0.1:5175" | findstr /C:"0.0.0.0:0" >nul
if %ERRORLEVEL% EQU 0 (
    echo [ERROR] The station is already running. Close the minimized
    echo         "SRH MakerLab Gateway Server" window, then start again.
    pause
    exit /b 1
)

:: Start local backend server in a separate background window
echo [1/3] Starting Local Station Gateway Server on port 5175...
start "SRH MakerLab Gateway Server" /min python server.py %*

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
echo - Students log in with their 3D-printing account.
echo - Downloaded models are deleted on logout.
echo.
echo Close this window or the app window when finished.
echo ======================================================================
