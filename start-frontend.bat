@echo off
REM Double-click to start the frontend. First run installs packages (1-2 minutes).
cd /d "%~dp0frontend"

if not exist "node_modules" (
    echo Installing packages...
    call npm install || goto :error
)

echo Starting frontend on http://localhost:3000  (press Ctrl+C to stop)
call npm start
pause
exit /b

:error
echo.
echo npm install failed. Check that Node.js 20.19 or newer is installed: node -v
pause
