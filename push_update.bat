@echo off
cd /d "%~dp0"
echo ==================================================
echo   RadioVoice - Push update to GitHub
echo ==================================================
git status -s
echo.
set "MSG=Update RadioVoice"
set /p "MSG=Commit message (or press Enter): "
git add -A
git commit -m "%MSG%"
git push origin main
echo.
if errorlevel 1 (
  echo [ERROR] Push failed. Check GitHub login or internet.
) else (
  echo [OK] Updated on GitHub! Friends will get it on next start.
)
pause
