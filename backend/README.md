# MetrikXI backend

Minimal FastAPI app. No database yet.

You need [uv](https://docs.astral.sh/uv/). Run these in PowerShell, starting from the project root.

## Install

```powershell
cd backend
uv venv --python 3.14 .venv
uv pip install -r requirements.txt
```

## Run the server

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/health. Press Ctrl+C to stop.

## Run the tests

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
