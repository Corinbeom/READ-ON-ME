"""Keep novels out of Galpi answers when the reader asks for essays.

Lives outside the release fingerprint (see tests/test_release_fingerprint_sources.py): the search caller
narrows the verified index before `search_reviewed` runs. The tagger has no ESSAY book_type (memoirs and
essays are tagged STORY like novels), so the reviewed labels in primary_keyword and tags decide.
"""
import re

_ESSAY_REQUEST = re.compile(r"에세이|산문|수필")
_FICTION_REQUEST = re.compile(r"소설|동화|그림책")
_ESSAY_LABEL = re.compile(r"에세이|산문|수필")
_FICTION_LABEL = re.compile(r"소설|동화|그림책|판타지|미스터리|추리|스릴러|로맨스|희곡|SF", re.IGNORECASE)


def requests_essays(query: str) -> bool:
    text = query or ""
    return bool(_ESSAY_REQUEST.search(text)) and not _FICTION_REQUEST.search(text)


def is_fiction(edition) -> bool:
    tags = edition.tags or {}
    labels = " ".join([str(tags.get("primary_keyword") or ""), *map(str, tags.get("tags") or [])])
    if _ESSAY_LABEL.search(labels):
        return False
    return bool(_FICTION_LABEL.search(labels) or "소설" in str(edition.fields.get("title") or ""))


def for_query(index: dict, query: str) -> dict:
    """The verified index a reader of this query should see; the cached index itself is never changed."""
    if not requests_essays(query):
        return index
    return {isbn: edition for isbn, edition in index.items() if not is_fiction(edition)}
