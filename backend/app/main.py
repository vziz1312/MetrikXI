import logging

import psycopg
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.database import DatabaseNotConfigured
from app.routers import players

logger = logging.getLogger("metrikxi")

app = FastAPI(title="MetrikXI API")
app.include_router(players.router)


@app.exception_handler(psycopg.OperationalError)
@app.exception_handler(DatabaseNotConfigured)
def database_unavailable(request: Request, error: Exception):
    # Details stay in the server log; the caller gets a plain message.
    logger.error("Database unavailable: %s", error)
    return JSONResponse(status_code=503, content={"detail": "Database unavailable"})


@app.get("/health")
def health():
    return {"status": "ok"}
