from types import SimpleNamespace

import pytest

from app.services import embedding_backend, reviewed_corpus

BOOK_TYPES = {"novel": "STORY", "science": "NONFICTION", "guide": "PRACTICAL"}


async def _searched_books(monkeypatch, query):
    index = {isbn: SimpleNamespace(tags={"book_type": kind}, fields={"title": isbn, "authors": "저자", "contents": ""})
             for isbn, kind in BOOK_TYPES.items()}

    async def embed(*_args):
        return [0.0]

    async def rank_by_embedding(_db, editions, _vector):
        return [isbn for isbn, _ in editions]

    async def rank(_db, _query, isbns, *_args, **_kwargs):
        return isbns

    monkeypatch.setattr(embedding_backend, "_embed", embed)
    monkeypatch.setattr(reviewed_corpus, "_rank_by_embedding", rank_by_embedding)
    monkeypatch.setattr(reviewed_corpus, "rank_reviewed", rank)
    return set(await reviewed_corpus.search_reviewed(None, query, index=index))


@pytest.mark.asyncio
@pytest.mark.parametrize(("query", "expected"), [
    ("블랙홀이랑 시간이 느리게 가는 이야기가 궁금해", {"novel", "science", "guide"}),
    # 창업자의 회고록은 STORY로 분류되므로 분야가 비즈니스여도 빠지면 안 된다.
    ("스타트업 이야기가 궁금해", {"novel", "science", "guide"}),
    ("스타트업을 다룬 책", {"science", "guide"}),
    ("블랙홀이 나오는 소설", {"novel"}),
])
async def test_the_word_story_does_not_limit_the_book_type(monkeypatch, query, expected):
    assert await _searched_books(monkeypatch, query) == expected
