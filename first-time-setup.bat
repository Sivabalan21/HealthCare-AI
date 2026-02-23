@echo off
setlocal enabledelayedexpansion
echo ================================================
echo   Healthcare Platform - First Time Setup
echo ================================================
echo.
echo BEFORE running this script, make sure you have:
echo   1. PostgreSQL running
echo   2. Run infra\scripts\setup-database.sql in pgAdmin
echo   3. Updated YOUR_PASSWORD_HERE in all .env files
echo.
echo Press any key to continue or Ctrl+C to cancel...
pause >nul

REM ── Check Node ──
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Node.js not found! Install from https://nodejs.org
    pause & exit /b 1
)
for /f "tokens=*" %%i in ('node -v') do set NODE_VER=%%i
echo Node.js: %NODE_VER%

REM ── Check Python ──
where python >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo ERROR: Python not found! Install from https://python.org
    pause & exit /b 1
)
for /f "tokens=*" %%i in ('python --version') do set PY_VER=%%i
echo Python: %PY_VER%

echo.
echo ── Step 1/5: Auth Service ──────────────────────
cd /d "%~dp0services\auth"
call npm install
if %ERRORLEVEL% NEQ 0 ( echo npm install failed & pause & exit /b 1 )
call npx prisma generate
call npx prisma migrate dev --name init
if %ERRORLEVEL% NEQ 0 ( echo Migration failed - check DATABASE_URL in .env & pause & exit /b 1 )
call node src/seed.js
echo Auth Service: OK

echo.
echo ── Step 2/5: Healthcare Service ────────────────
cd /d "%~dp0services\healthcare"
call npm install
if %ERRORLEVEL% NEQ 0 ( echo npm install failed & pause & exit /b 1 )
call npx prisma generate
call npx prisma migrate dev --name init
if %ERRORLEVEL% NEQ 0 ( echo Migration failed & pause & exit /b 1 )
call node src/seed.js
echo Healthcare Service: OK

echo.
echo ── Step 3/5: Approvals Service ─────────────────
cd /d "%~dp0services\approvals"
call npm install
call npx prisma generate
call npx prisma migrate dev --name init
if %ERRORLEVEL% NEQ 0 ( echo Migration failed & pause & exit /b 1 )
echo Approvals Service: OK

echo.
echo ── Step 4/5: Notifications Service ─────────────
cd /d "%~dp0services\notifications"
call npm install
call npx prisma generate
call npx prisma migrate dev --name init
if %ERRORLEVEL% NEQ 0 ( echo Migration failed & pause & exit /b 1 )
call node src/seed.js
echo Notifications Service: OK

echo.
echo ── Step 5/5: AI + Frontend ─────────────────────
cd /d "%~dp0services\ai"
call pip install -r requirements.txt
cd /d "%~dp0frontend"
call npm install
if %ERRORLEVEL% NEQ 0 ( echo npm install failed & pause & exit /b 1 )
echo Frontend: OK

echo.
echo ================================================
echo   SETUP COMPLETE! Now run start-all.bat
echo ================================================
pause
