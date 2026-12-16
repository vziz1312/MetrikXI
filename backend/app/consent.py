"""The versions of the documents a person accepts when they sign up.

The only list of them. The text of each version is kept in
docs/legal/<document>-<version>.md. A version the API does not know is refused.
"""

PRIVACY = "privacy"

# Each name is a file: docs/legal/privacy-<name>.md (a test checks it). The frontend
# sends the same name, its PRIVACY_VERSION (a test checks that too). A changed notice
# is a new name added here: keep the old one for as long as accounts that accepted it
# exist, and never edit the file of a version that was live.
PRIVACY_VERSIONS = ("2026-12-16",)


def is_known_privacy_version(version):
    return version in PRIVACY_VERSIONS
