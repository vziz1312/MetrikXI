"""The versions of the documents a person accepts when they sign up.

The only list of them. The text of each version is kept in
docs/legal/<document>-<version>.md. A version the API does not know is refused.
"""

PRIVACY = "privacy"

# PLACEHOLDER: not a real notice. The real version name arrives with the notice
# text, once the owner has approved it. Add it here, and keep the old one for as
# long as accounts that accepted it exist.
PRIVACY_VERSIONS = ("placeholder-unapproved",)


def is_known_privacy_version(version):
    return version in PRIVACY_VERSIONS
