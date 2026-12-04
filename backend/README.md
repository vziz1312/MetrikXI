# MetrikXI backend

Minimal FastAPI app and a local PostgreSQL database. The app does not use the database yet.

You need [uv](https://docs.astral.sh/uv/). Run these in PowerShell, starting from the project root.

## Install

```powershell
cd backend
uv venv --python 3.14 .venv
uv pip install -r requirements.txt -r requirements-import.txt
```

## Database

You need Docker Desktop, running. From `backend`, once:

```powershell
Copy-Item .env.example .env
notepad .env
```

Set your own password in `.env` before the first start. Never commit that file.

Start the database, create the tables and list them:

```powershell
docker compose up -d --wait
docker compose exec db psql -U metrikxi -d metrikxi -v ON_ERROR_STOP=1 -f /schema/schema.sql
docker compose exec db psql -U metrikxi -d metrikxi -c "\dt"
```

Stop it (the data is kept):

```powershell
docker compose stop
```

It listens on `127.0.0.1:5433`.

## Import the Pro database

Needs the database running and the dataset at `data/transfermarkt-datasets.duckdb` in the project root (see `docs/data-notes.md`). From `backend`:

```powershell
.\.venv\Scripts\python.exe -m importer.import_data
```

It creates any missing tables and is safe to run again. Ages are checked against today's date.

## Run the server

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload
```

Open http://127.0.0.1:8000/health. Press Ctrl+C to stop.

## Run the tests

The importer tests need the database running. They use invented data and only the `metrikxi_test` database, which they reset.

From `backend`:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
