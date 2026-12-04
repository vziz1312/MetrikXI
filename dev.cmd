@echo off
rem Starts the database, then the frontend (new window), then the API (this window).
rem Needs Docker Desktop running, and "npm install" done once in frontend.
cd /d "%~dp0backend"
docker compose up -d --wait
if errorlevel 1 (
  echo.
  echo Could not start the database. Is Docker Desktop running?
  pause
  exit /b 1
)
start "MetrikXI frontend" /d "%~dp0frontend" cmd /k npm start
.venv\Scripts\python.exe -m uvicorn app.main:app --reload
