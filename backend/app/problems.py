"""The short `code` every 422 item carries, so a page can react without reading the sentence."""

INVALID_VALUE = "invalid_value"

# Pydantic's own error types, grouped into a few codes a page can act on.
_BY_TYPE = {
    "extra_forbidden": "unknown_field",
    "missing": "required",
    "json_invalid": "invalid_json",
    "model_attributes_type": "invalid_body",
    "dict_type": "invalid_body",
    "model_type": "invalid_body",
}


def code_for(error_type: str) -> str:
    """A code for a pydantic error type. Never built from what was sent."""
    return _BY_TYPE.get(error_type, INVALID_VALUE)
