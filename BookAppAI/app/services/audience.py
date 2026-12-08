"""Keep children's books out of Galpi answers unless the reader asks for them.

Lives outside the release fingerprint (see tests/test_release_fingerprint_sources.py): the search caller
narrows the verified index before `search_reviewed` runs, so reviewed_corpus.py stays byte-identical.
"""
import re

# Source lines written by the corpus tools, e.g. "추천 대상: 유아." or "도서관 주제어: …, 한국동화, 아동."
_CHILD_LABEL = re.compile(r"추천 대상:\s*(?:유아|초등저학년|초등고학년)")
_LIBRARY_SUBJECTS = re.compile(r"도서관 주제어:([^\n]*)")
_CHILD_SUBJECT = re.compile(r"(?:^|[\s,])(?:아동|아동문학|유아|어린이|그림책|동화|한국동화|창작동화|영미동화|일본동화|판타지동화|가족동화)(?=[\s,.]|$)")
_CHILDREN_LIBRARY = "국립어린이청소년도서관"

# "아이" alone also starts 아이디어, 아이폰 and 아이돌, so it needs a particle or plural after it.
_CHILD_REQUEST = re.compile(
    r"아이(?:들|와|랑|가|에게|한테|를|의|는|도|하고|용)|아기|애들|우리 애|어린이|유아|아동|초등|그림책|동화"
    r"|자녀|아들(?:이|에게|과|와|한테|을|\s|$)|딸(?:이|에게|과|와|아이|한테|을|\s|$)|조카|손주|손자|손녀"
    r"|\d+\s*(?:살|세)(?:\s|$|짜리|인|이|아이)|청소년|중학생|고등학생|10대"
)


def is_child_book(contents: str | None) -> bool:
    text = contents or ""
    if _CHILD_LABEL.search(text):
        return True
    if _CHILDREN_LIBRARY in text and "추천 대상:" not in text:
        # Older children's library entries carry no audience line; that library only recommends to minors.
        return True
    subjects = _LIBRARY_SUBJECTS.search(text)
    return bool(subjects and _CHILD_SUBJECT.search(subjects.group(1)))


def requests_child_books(query: str) -> bool:
    return bool(_CHILD_REQUEST.search(query or ""))


def for_query(index: dict, query: str) -> dict:
    """The verified index a reader of this query should see; the cached index itself is never changed."""
    if requests_child_books(query):
        return index
    return {isbn: edition for isbn, edition in index.items() if not is_child_book(edition.fields.get("contents"))}
