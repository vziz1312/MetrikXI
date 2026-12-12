"""Two headers on every answer under /talents and /scout.

- Cache-Control: no-store. A profile can be unpublished at any moment, a draft
  is private, and a shared contact can be taken back, so no browser or proxy
  may keep an answer.
- X-Robots-Tag: noindex. Search engines must not list people.

This sits around the whole application and looks only at the address, so it
also covers the answers no route of ours writes: 404 and 405 for an address
that does not fit, the redirect for a trailing slash, 422, and "database
unavailable".
"""

from starlette.datastructures import MutableHeaders

PREFIXES = ("/talents", "/scout")
HEADERS = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex"}


def is_talent_path(scope):
    path = scope["path"].removeprefix(scope.get("root_path", ""))
    return any(path == prefix or path.startswith(prefix + "/") for prefix in PREFIXES)


class TalentHeaders:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not is_talent_path(scope):
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                for name, value in HEADERS.items():
                    headers[name] = value
            await send(message)

        await self.app(scope, receive, send_with_headers)
