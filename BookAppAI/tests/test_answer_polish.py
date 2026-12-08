from contextlib import asynccontextmanager, nullcontext
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from app.services.answer_polish import for_readers, haeyo
from app.services.requested_form import for_query, requests_essays


# Reasons Galpi returned on production for the 2026-12-08 comparison queries.
@pytest.mark.parametrize("reason, expected", [
    ("짧은 소설들을 한 편씩 읽을 수 있어 퇴근길에 적합합니다.", "짧은 소설들을 한 편씩 읽을 수 있어 퇴근길에 적합해요."),
    ("한국 단편소설집으로 한 편씩 가볍게 읽을 수 있습니다.", "한국 단편소설집으로 한 편씩 가볍게 읽을 수 있어요."),
    ("서른 살 직장인이 번아웃을 겪고 베를린으로 가서 쓴 에세이입니다.", "서른 살 직장인이 번아웃을 겪고 베를린으로 가서 쓴 에세이예요."),
    ("성별이 고정되지 않은 외계 행성을 그린 SF 소설입니다.", "성별이 고정되지 않은 외계 행성을 그린 SF 소설이에요."),
    ("로봇 기수와 인간·말이 만나는 독특한 SF 세계를 보여줍니다.", "로봇 기수와 인간·말이 만나는 독특한 SF 세계를 보여줘요."),
    ("고전 추리로 비오는 밤 긴장감 조성", "고전 추리로 비오는 밤 긴장감 조성해요."),
    ("추리·미스터리 분위기로 밤에 어울림", "추리·미스터리 분위기로 밤에 어울려요."),
    ("실전 비법으로 주식투자 입문자를 위한 실용 가이드", "실전 비법으로 주식투자 입문자를 위한 실용 가이드예요."),
    ("처음 읽기에 부담이 없음", "처음 읽기에 부담이 없어요."),
    ("이 책은 가볍습니다. 일상을 담았습니다.", "이 책은 가벼워요. 일상을 담았어요."),
    ("주인공이 서울에서 산다", "주인공이 서울에서 살아요."),
    ("결말이 따뜻하다", "결말이 따뜻해요."),
    ("작년과 똑같이 쓰고 만다.", "작년과 똑같이 쓰고 말아요."),
    ("관계를 섬세하게 그린다", "관계를 섬세하게 그려요."),
    ("기묘한 설정이 가볍게 시작돼요.", "기묘한 설정이 가볍게 시작돼요."),
    ("시간 제한 추리와 긴박함이 비오는 밤에 몰입을 돕습니다.", "시간 제한 추리와 긴박함이 비오는 밤에 몰입을 도와요."),
    ("문장이 곱다", "문장이 고와요."),
    ("이야기가 가볍습니다.", "이야기가 가벼워요."),
])
def test_reasons_end_in_the_apps_haeyo_style(reason, expected):
    assert haeyo(reason) == expected


def _tagged(quote, contents):
    return SimpleNamespace(fields={"contents": contents}, tags={"evidence_quote": quote})


def test_books_whose_reason_failed_grounding_show_their_verified_summary_quote():
    books = [{"isbn": "a", "reason": "단편집입니다."}, {"isbn": "b"}, {"isbn": "c"}]
    index = {
        "b": _tagged("서른 살 직장인은 번아웃을 겪고 베를린으로 간다.", "서른 살 직장인은 번아웃을 겪고   베를린으로 간다. 사진도 담았다."),
        "c": _tagged("책 소개에 없는 문장을 지어낸 인용이다.", "전혀 다른 소개."),
    }
    books.append({"isbn": "d"})
    index["d"] = _tagged("도서관 주제어: 기도, 인도요리, 에세이", "도서관 주제어: 기도, 인도요리, 에세이")
    assert for_readers(books, index) == [
        {"isbn": "a", "reason": "단편집이에요."},
        {"isbn": "b", "reason": "서른 살 직장인은 번아웃을 겪고 베를린으로 가요.",
         "reason_evidence": "서른 살 직장인은 번아웃을 겪고 베를린으로 간다."},
    ]
    assert books[0]["reason"] == "단편집입니다."


def test_answers_with_no_reason_anywhere_are_kept_whole():
    books = [{"isbn": "a", "ranking_status": "FALLBACK"}, {"isbn": "b", "ranking_status": "FALLBACK"}]
    assert for_readers(books) == books


def _edition(title, keyword, tags):
    return SimpleNamespace(fields={"title": title}, tags={"primary_keyword": keyword, "tags": tags})


def _index():
    return {
        "essay": _edition("더는 태울 수 없어서", "에세이", ["번아웃", "에세이", "회고록"]),
        "novel": _edition("Welcome to the Hyunam-dong Bookshop", "한국 소설", ["번아웃", "소설"]),
        "titled_novel": _edition("단역배우 김순효 씨 : 이수정 장편소설", "가족", ["가족"]),
        "mystery": _edition("핼러윈 파티", "추리", ["미스터리"]),
        "nonfiction": _edition("일의 기쁨과 슬픔", "직장", ["일", "번아웃"]),
    }


@pytest.mark.parametrize("query, essays", [
    ("번아웃이 왔을 때 위로가 되는 에세이 추천해줘", True), ("짧은 산문집", True), ("수필 읽고 싶어", True),
    ("에세이 같은 소설", False), ("가족 이야기가 담긴 소설 추천해줄래", False),
])
def test_only_essay_requests_narrow_the_form(query, essays):
    assert requests_essays(query) is essays


def test_essay_requests_drop_novels_without_touching_the_cached_index():
    index = _index()
    assert set(for_query(index, "번아웃 에세이 추천해줘")) == {"essay", "nonfiction"}
    assert len(index) == 5
    assert for_query(index, "번아웃 소설 추천해줘") is index


@pytest.mark.asyncio
async def test_search_route_scopes_essays_and_polishes_reasons(monkeypatch):
    from fastapi import Response
    from app.routers import data_builder
    from app.schemas import AiSearchRequest

    class Session:
        @asynccontextmanager
        async def begin(self):
            yield

        execute = AsyncMock()

    search = AsyncMock(return_value=[{"isbn": "essay", "reason": "베를린에서 쓴 에세이입니다."}, {"isbn": "nonfiction"}])
    # "nonfiction" has no tagger quote in this index, so it cannot be shown with a grounded reason.
    monkeypatch.setattr(data_builder, "verified_index", AsyncMock(return_value=_index()))
    monkeypatch.setattr(data_builder, "search_reviewed", search)
    monkeypatch.setattr(data_builder, "measure_search_db", lambda db, timings: nullcontext())
    result = await data_builder.ai_search(AiSearchRequest(query="번아웃 에세이 추천해줘"), Response(), "rev",
                                          Session(), "rev", None)
    assert set(search.await_args.kwargs["index"]) == {"essay", "nonfiction"}
    assert result == [{"isbn": "essay", "reason": "베를린에서 쓴 에세이예요."}]
