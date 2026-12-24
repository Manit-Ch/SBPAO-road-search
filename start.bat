@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8080

echo ========================================================
echo  ระบบค้นหาสายทาง อบจ.สระบุรี (เปิดใช้งานทั้ง PC และมือถือ)
echo ========================================================
echo.
echo  เปิดบนเครื่องนี้ (PC):  http://localhost:%PORT%
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
    for /f "tokens=* delims= " %%b in ("%%a") do (
        echo  เปิดบนมือถือ (Wi-Fi เดียวกัน):  http://%%b:%PORT%
    )
)
echo.
echo  กด Ctrl+C เพื่อปิดเซิร์ฟเวอร์
echo ========================================================
echo.

start "" http://localhost:%PORT%
python -m http.server %PORT% --bind 0.0.0.0
