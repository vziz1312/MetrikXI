@echo off
cd /d "%~dp0backend"
docker compose start
.venv\Scripts\python.exe -m uvicorn app.main:app --reload