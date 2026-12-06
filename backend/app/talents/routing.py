"""One header on every answer from a talent route: Cache-Control: no-store.

A profile can be unpublished at any moment, and a draft is private, so no
browser or proxy may keep an answer. A header set by a dependency would not
reach an error answer (401, 403, 422, 429), so this wraps the whole route and
adds it to those too.

The error answers keep exactly the shape the rest of the API gives them.
"""

import inspect

from fastapi import Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute
from starlette.exceptions import HTTPException

NO_STORE = "no-store"


class NoStoreRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def handler(request: Request) -> Response:
            try:
                response = await handle(request)
            except HTTPException as error:
                response = JSONResponse(
                    {"detail": error.detail}, status_code=error.status_code, headers=error.headers
                )
            except RequestValidationError as error:
                # The app's own handler, so the answer is the one it always gives
                # and never repeats what was sent.
                answer = request.app.exception_handlers[RequestValidationError](request, error)
                response = await answer if inspect.isawaitable(answer) else answer
            response.headers["Cache-Control"] = NO_STORE
            return response

        return handler
