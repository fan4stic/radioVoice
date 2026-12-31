@echo off
cd /d "%~dp0"
echo ==================================================
echo   RadioVoice - Reserve Server Launcher
echo ==================================================
where git >nul 2>nul
if %errorlevel%==0 (
  echo [1/3] Checking GitHub for updates...
  git pull --ff-only
) else (
  echo [!] Git not found - skipping auto-update.
)
if not exist ".venv\Scripts\python.exe" (
  echo [2/3] First launch: creating Python venv and installing packages...
  python -m venv .venv
  if errorlevel 1 (
    echo [ERROR] Python 3.10+ not found! Install Python with Add to PATH.
    pause
    exit /b 1
  )
  ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
  ".\.venv\Scripts\python.exe" -m pip install -r requirements.txt
)
if not exist ".env" (
  echo.
  echo [ERROR] File .env not found!
  echo Put the .env file from Max next to start_friend_server.bat.
  echo.
  pause
  exit /b 1
)
echo [3/3] Starting RadioVoice server on http://127.0.0.1:8000 ...
echo Keep this window open while on call (and run CloudPub!).
echo.
".\.venv\Scripts\python.exe" -m server.main
echo.
echo Server stopped.
pause
