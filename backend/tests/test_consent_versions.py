"""The list of versions and the texts behind it. No database needed."""

import re
from pathlib import Path

from app import consent

ROOT = Path(__file__).resolve().parents[2]
LEGAL = ROOT / "docs" / "legal"
NOTICE_TS = ROOT / "frontend" / "src" / "app" / "pages" / "privacy" / "privacy-notice.ts"


def test_every_listed_version_has_its_text_in_docs_legal():
    missing = [v for v in consent.PRIVACY_VERSIONS
               if not (LEGAL / f"{consent.PRIVACY}-{v}.md").is_file()]

    assert missing == []


def test_no_placeholder_is_left_in_the_list():
    # The placeholder was the only name without a file. It was removed, so the rule is
    # now simply "every name has a file" (the test above), with no exception.
    assert not [v for v in consent.PRIVACY_VERSIONS if "placeholder" in v.lower()]
    assert not consent.is_known_privacy_version("placeholder-unapproved")


def test_the_list_has_no_duplicate_and_every_name_is_plain():
    versions = consent.PRIVACY_VERSIONS

    assert len(set(versions)) == len(versions) > 0
    assert all(re.fullmatch(r"[0-9a-z][0-9a-z-]{0,39}", v) for v in versions)


def test_every_notice_file_is_a_listed_version():
    # A file nobody can accept is a text that was written but never switched on.
    on_disk = {p.name[len("privacy-"):-len(".md")] for p in LEGAL.glob("privacy-*.md")}

    assert on_disk == set(consent.PRIVACY_VERSIONS)


def test_the_frontend_sends_a_version_the_api_knows():
    # PRIVACY_VERSION is the one constant the page sends. Read as text: no second copy.
    found = re.findall(r"export const PRIVACY_VERSION = '([^']+)'", NOTICE_TS.read_text("utf-8"))

    assert len(found) == 1
    assert consent.is_known_privacy_version(found[0])
