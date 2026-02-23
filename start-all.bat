@echo off
echo Starting Healthcare Platform...
echo.

set ROOT=%~dp0

start "Auth :3001" cmd /k "cd /d "%ROOT%services\auth" && npm run dev"
timeout /t 6 /nobreak >nul

start "Healthcare :3002" cmd /k "cd /d "%ROOT%services\healthcare" && npm run dev"
timeout /t 4 /nobreak >nul

start "Approvals :3003" cmd /k "cd /d "%ROOT%services\approvals" && npm run dev"
timeout /t 3 /nobreak >nul

start "Notifications :3004" cmd /k "cd /d "%ROOT%services\notifications" && npm run dev"
timeout /t 3 /nobreak >nul

start "AI :8000" cmd /k "cd /d "%ROOT%services\ai" && python -m uvicorn src.main:app --reload --port 8000"
timeout /t 4 /nobreak >nul

start "Frontend :5173" cmd /k "cd /d "%ROOT%frontend" && npm run dev"
timeout /t 8 /nobreak >nul

start http://localhost:5173
echo All services started!