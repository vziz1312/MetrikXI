import logging

import psycopg
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.database import DatabaseNotConfigured
from app.problems import code_for
from app.routers import auth, recovery
from app.services.passwords import TooBusy
from app.talents import public as public_talents
from app.talents import reports as talent_reports
from app.talents import request_router as talent_requests
from app.talents import router as talents
from app.talents import shadow_pitch_router, shadow_router
from app.talents import twins as talent_twins
from app.talents.routing import TalentHeaders

logger = logging.getLogger("metrikxi")

app = FastAPI(title="MetrikXI API")
app.include_router(auth.router)
app.include_router(recovery.router)
app.include_router(talents.router)  # "/talents/me..." must come before the public routes
app.include_router(public_talents.router)
app.include_router(talent_reports.router)
app.include_router(talent_requests.router)
app.include_router(talent_requests.scout_router)
app.include_router(shadow_router.router)
app.include_router(shadow_pitch_router.router)
app.include_router(talent_twins.router)
app.add_middleware(TalentHeaders)


@app.exception_handler(RequestValidationError)
def invalid_request(request: Request, error: RequestValidationError):
    # FastAPI's own answer repeats the value that was sent, which could be a
    # password. Say where the problem is and what it is, never what was sent.
    problems = [
        {"loc": list(problem["loc"]), "msg": problem["msg"], "type": problem["type"],
         "code": code_for(problem["type"])}
        for problem in error.errors()
    ]
    return JSONResponse(status_code=422, content={"detail": problems})


@app.exception_handler(TooBusy)
def too_busy(request: Request, error: TooBusy):
    return JSONResponse(
        status_code=503, content={"detail": "The server is busy. Try again in a moment."},
        headers={"Retry-After": "5"},
    )


@app.exception_handler(psycopg.errors.ForeignKeyViolation)
def deleted_meanwhile(request: Request, error: psycopg.errors.ForeignKeyViolation):
    # Every foreign key points at an account or a profile, so this means one was
    # deleted while the request was writing about it. Nothing was saved. The
    # constraint's name is logged, never the values.
    logger.warning("A write met a deleted row: %s", error.diag.constraint_name)
    return JSONResponse(
        status_code=409, content={"detail": "That is no longer there. Reload the page."}
    )


@app.exception_handler(psycopg.OperationalError)
@app.exception_handler(DatabaseNotConfigured)
def database_unavailable(request: Request, error: Exception):
    # Details stay in the server log; the caller gets a plain message.
    logger.error("Database unavailable: %s", error)
    return JSONResponse(status_code=503, content={"detail": "Database unavailable"})


@app.get("/health")
def health():
    return {"status": "ok"}
