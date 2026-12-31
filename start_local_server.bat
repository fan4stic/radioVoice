@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Запуск VoiceHub на http://localhost:8000 ...
echo Не закрывайте это окно, пока идёт созвон.
".\.venv\Scripts\python.exe" -m server.main
pause
