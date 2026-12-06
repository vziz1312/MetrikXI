"""The answer every rule gives: a clean value, or a short error code.

An error code names the problem, never the value that caused it, so nothing a
person typed is ever sent back to them.
"""

from typing import Any, NamedTuple


class Checked(NamedTuple):
    value: Any  # the cleaned value; None if there is none, or if there is an error
    error: str | None  # a code such as "too_long", or None if the input was fine

    @property
    def ok(self):
        return self.error is None
