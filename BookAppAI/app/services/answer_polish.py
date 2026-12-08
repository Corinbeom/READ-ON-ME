"""Shape Galpi's ranked books for readers: grounded reasons only, written in the app's 해요체.

Lives outside the release fingerprint (see tests/test_release_fingerprint_sources.py), so the reranker
prompt and the stored reason receipts stay byte-identical; only what the reader sees changes.
"""
import re

_BASE = 0xAC00
_LAST = 0xD7A3
# Medial vowel indices in the Unicode Hangul syllable block.
_A, _AE, _EO, _E, _YEO, _O, _WA, _WAE, _OE, _U, _WO, _EU, _I = 0, 1, 4, 5, 6, 8, 9, 10, 11, 13, 14, 18, 20
_NIEUN, _MIEUM, _BIEUP, _SSANG_SIOS = 4, 16, 17, 20
_CONTRACT = {_A: _A, _AE: _AE, _EO: _EO, _E: _E, _YEO: _YEO, _O: _WA, _U: _WO, _I: _YEO, _OE: _WAE, _EU: _EO}
# Stems ending in ㅂ that keep it (입어요, 잡아요); other ㅂ stems in reasons are adjectives like 가볍다 → 가벼워요.
_REGULAR_BIEUP = set("입잡좁뽑씹업넓")
# ㅂ-irregular stems whose ㅂ turns into 오 rather than 우: 돕다 → 도와요, 곱다 → 고와요.
_BIEUP_TO_WA = set("돕곱")
# Sino-Korean nouns a terse reason leaves without 하다, e.g. "어두운 분위기 제공".
_HADA_NOUNS = {"조성", "제공", "몰입", "자극", "소개", "전달", "선사", "묘사", "탐구", "조명", "표현", "강조",
               "설명", "제시", "안내", "정리", "분석", "수록", "연결", "탐색", "성찰", "추천"}
# ㄹ-dropping stems: 산다 is 살다 (살아요), not 사다, so these get their ㄹ back before conjugating.
_RIEUL_STEMS = {"살", "만들", "알", "놀", "열", "이끌", "떠돌", "울", "풀", "걸", "흔들", "끌", "들", "팔", "말"}
_RIEUL = 8
_DESCRIPTIVE_SENTENCE = re.compile(r"[가-힣]다[.!]?$")
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def _parts(ch: str):
    code = ord(ch) - _BASE
    return code // 588, (code % 588) // 28, code % 28


def _join(lead: int, vowel: int, tail: int) -> str:
    return chr(_BASE + lead * 588 + vowel * 28 + tail)


def _hangul(ch: str) -> bool:
    return _BASE <= ord(ch) <= _LAST


def _copula(noun: str) -> str:
    last = noun[-1]
    return noun + ("이에요" if _hangul(last) and _parts(last)[2] else "예요")


def _polite(stem: str) -> str | None:
    """Verb or adjective stem + 아요/어요, or None when the stem is not one this can conjugate safely."""
    if not stem or not _hangul(stem[-1]):
        return None
    lead, vowel, tail = _parts(stem[-1])
    if stem[-1] == "하":
        return stem[:-1] + "해요"
    if tail == _SSANG_SIOS:
        return stem + "어요"
    if tail == _BIEUP and stem[-1] in _BIEUP_TO_WA:
        return stem[:-1] + _join(lead, vowel, 0) + "와요"
    if tail == _BIEUP and stem[-1] not in _REGULAR_BIEUP:
        return stem[:-1] + _join(lead, vowel, 0) + "워요"
    if tail:
        return stem + ("아요" if vowel in (_A, _O) else "어요")
    if vowel not in _CONTRACT:
        return None
    return stem[:-1] + _join(lead, _CONTRACT[vowel], 0) + "요"


def _strip_final(word: str, consonant: int) -> str | None:
    """`word` without the final consonant on its last syllable, or None if it does not end in it."""
    if not word or not _hangul(word[-1]):
        return None
    lead, vowel, tail = _parts(word[-1])
    return word[:-1] + _join(lead, vowel, 0) if tail == consonant else None


def _final_word(word: str) -> str:
    if word.endswith("요"):
        return word
    if word.endswith("입니다"):
        return _copula(word[:-3]) if len(word) > 3 else word
    if word.endswith("습니다"):
        return _polite(word[:-3]) or word
    if word.endswith("니다"):
        stem = _strip_final(word[:-2], _BIEUP)
        return (_polite(stem) if stem else None) or word
    if word.endswith("는다"):
        return _polite(word[:-2]) or word
    if word.endswith("하다") and len(word) > 2:
        return word[:-2] + "해요"
    if word.endswith("이다") and len(word) > 2:
        return _copula(word[:-2])
    if word.endswith("다") and len(word) > 1:
        before = word[:-1]
        stem = _strip_final(before, _NIEUN)
        if stem:
            lead, vowel, _ = _parts(stem[-1])
            rieul = stem[:-1] + _join(lead, vowel, _RIEUL)
            return _polite(rieul if rieul in _RIEUL_STEMS or rieul[-2:] in _RIEUL_STEMS else stem) or word
        if _hangul(before[-1]) and _parts(before[-1])[2]:
            return _polite(before) or word
        return word
    if word.endswith("함"):
        return word[:-1] + "해요"
    if word.endswith("됨"):
        return word[:-1] + "돼요"
    if word.endswith("음") and len(word) > 1:
        return _polite(word[:-1]) or _copula(word)
    if len(word) >= 3 and _hangul(word[-1]) and _parts(word[-1])[1] == _I:
        stem = _strip_final(word, _MIEUM)
        if stem:
            return _polite(stem) or word
    if word in _HADA_NOUNS:
        return word + "해요"
    if word[-1].isalnum():
        return _copula(word)
    return word


def _sentence(text: str) -> str:
    body = text.rstrip()
    mark = ""
    while body and body[-1] in ".!?…":
        mark = body[-1] if not mark else mark
        body = body[:-1].rstrip()
    if not body:
        return text
    head, _, last = body.rpartition(" ")
    last = _final_word(last)
    return (head + " " if head else "") + last + (mark if mark in "!?" and mark else ".")


def haeyo(reason: str) -> str:
    """Rewrite each sentence's ending in 해요체; anything this cannot conjugate safely is left as written."""
    if not reason or not reason.strip():
        return reason
    return " ".join(_sentence(part) for part in _SENTENCE_END.split(reason.strip()))


def _summary_quote(edition) -> str | None:
    """The tagger's quote from the book's own summary, used only when it appears there word for word."""
    if edition is None:
        return None
    quote = " ".join(str((edition.tags or {}).get("evidence_quote") or "").split())
    contents = " ".join(str(edition.fields.get("contents") or "").split())
    # Subtitles and library subject lines are not reasons; only a whole descriptive sentence is.
    if len(quote) < 15 or "주제어" in quote or not _DESCRIPTIVE_SENTENCE.search(quote) or quote not in contents:
        return None
    return quote


def for_readers(books: list[dict], index: dict | None = None) -> list[dict]:
    """Books the reader sees, each with a reason grounded in its summary.

    A book whose model reason failed the quote check keeps its place with the verified summary quote from
    the reviewed tags instead; one with neither is dropped while any other book has a reason.
    """
    shown = []
    for book in books:
        if book.get("reason"):
            shown.append({**book, "reason": haeyo(book["reason"])})
            continue
        quote = _summary_quote((index or {}).get(str(book.get("isbn"))))
        shown.append({**book, "reason": haeyo(quote), "reason_evidence": quote} if quote else book)
    if any(book.get("reason") for book in shown):
        return [book for book in shown if book.get("reason")]
    return shown
