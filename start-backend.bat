@echo off
REM Double-click to start the backend. First run installs everything (a few minutes).
cd /d "%~dp0backend"

if not exist "venv\Scripts\python.exe" (
    echo [1/3] Creating Python virtual environment...
    python -m venv venv || goto :error
    echo [2/3] Installing packages - this takes a few minutes the first time...
    venv\Scripts\python.exe -m pip install --upgrade pip
    venv\Scripts\python.exe -m pip install -r requirements.txt || goto :error
    venv\Scripts\python.exe -m pip install dlib-bin || goto :error
    venv\Scripts\python.exe -m pip install face_recognition --no-deps || goto :error
)

echo [3/3] Starting backend on http://localhost:8000  (press Ctrl+C to stop)
venv\Scripts\python.exe -m uvicorn app.main:app --reload
pause
exit /b

:error
echo.
echo Setup failed. Scroll up to see the first red error, then delete the "backend\venv" folder and try again.
pause
