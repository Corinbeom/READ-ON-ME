from contextlib import asynccontextmanager, nullcontext
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.services.audience import for_query, is_child_book, requests_child_books

PICTURE_BOOK = ("어느 일요일 아침, 별다른 이유 없이 토라진 가족들은 집을 나와 각자의 공간으로 가 버린다.\n\n"
                "출처: 국립어린이청소년도서관 사서추천도서, 2020-03 추천글 발췌. 추천 대상: 유아. https://www.data.go.kr/")
ADULT_NOVEL = ("인터뷰를 매개로 어머니의 생애를 드러내는 장편소설이다.\n\n"
               "출처: 국립중앙도서관 사서추천도서 보도자료, 2025.8 (공공누리 제1유형).")
TEEN_NOVEL = "빵집에서 벌어지는 이야기.\n\n출처: 국립어린이청소년도서관 사서추천도서, 2019-05 추천글 발췌. 추천 대상: 청소년."
OLD_CHILDREN_LIBRARY = "아빠가 창피한 찬우 이야기.\n\n출처: 국립어린이청소년도서관 사서추천도서, 2011-05 추천글 발췌."
LIBRARY_CHILD = "도서관 주제어: 출동, 고양이요원, 우정, 모험, 한국동화, 아동.  출처: 성남시 판교도서관 장서목록에 실린 서지 주제어."
LIBRARY_ADULT = "도서관 주제어: 자동화, 설정 관리, 배포.  출처: 성남시 판교도서관 장서목록에 실린 서지 주제어."


@pytest.mark.parametrize("contents, child", [
    (PICTURE_BOOK, True), (ADULT_NOVEL, False), (TEEN_NOVEL, False), (OLD_CHILDREN_LIBRARY, True),
    (LIBRARY_CHILD, True), (LIBRARY_ADULT, False), (None, False),
    ("…추천 대상: 초등저학년.", True), ("…추천 대상: 초등고학년.", True),
])
def test_child_books_are_recognised_from_their_source_line(contents, child):
    assert is_child_book(contents) is child


@pytest.mark.parametrize("query, child", [
    ("가족 이야기가 담긴 소설 추천해줄래", False),
    ("조지 오웰의 1984 같은 책을 추천해줘", False),
    ("퇴근길 30분, 가볍게 읽을 책", False),
    ("좋은 아이디어가 필요해", False),
    ("아이돌 에세이", False),
    ("딸기 농사 책", False),
    ("아이와 읽을 그림책", True),
    ("7살 아이에게 읽어줄 책", True),
    ("초등학생 아들 선물", True),
    ("중학생이 읽을 소설", True),
])
def test_only_queries_about_young_readers_ask_for_child_books(query, child):
    assert requests_child_books(query) is child


def _index():
    return {
        "picture": SimpleNamespace(fields={"contents": PICTURE_BOOK}),
        "novel": SimpleNamespace(fields={"contents": ADULT_NOVEL}),
        "teen": SimpleNamespace(fields={"contents": TEEN_NOVEL}),
    }


def test_adult_queries_drop_child_books_without_touching_the_cached_index():
    index = _index()
    assert set(for_query(index, "가족 이야기가 담긴 소설 추천해줄래")) == {"novel", "teen"}
    assert set(index) == {"picture", "novel", "teen"}
    assert for_query(index, "아이와 읽을 가족 그림책") is index


@pytest.mark.asyncio
async def test_search_route_hands_the_audience_filtered_index_to_reviewed_search(monkeypatch):
    from fastapi import Response
    from app.routers import data_builder
    from app.schemas import AiSearchRequest

    class Session:
        @asynccontextmanager
        async def begin(self):
            yield

        execute = AsyncMock()

    search = AsyncMock(return_value=[])
    monkeypatch.setattr(data_builder, "verified_index", AsyncMock(return_value=_index()))
    monkeypatch.setattr(data_builder, "search_reviewed", search)
    monkeypatch.setattr(data_builder, "measure_search_db", lambda db, timings: nullcontext())
    await data_builder.ai_search(AiSearchRequest(query="가족 이야기가 담긴 소설 추천해줄래"), Response(), "rev",
                                 Session(), "rev", None)
    assert set(search.await_args.kwargs["index"]) == {"novel", "teen"}
