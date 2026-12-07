from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException, Response

from app.routers import recommendation
from app.schemas import ListBook, PickFromListRequest
from app.services import list_pick, reranker

REVIEWED = "9788936434120"
OTHER = "9788936433673"
THIRD = "9788954699914"
REVIEWED_FIELDS = {"title": "소년이 온다", "authors": "한강", "contents": "검수된 소개: 1980년 5월 광주를 다룬 소설"}


class Session:
    def __init__(self):
        self.execute = AsyncMock()

    @asynccontextmanager
    async def begin(self):
        yield


def books(*isbns):
    return [ListBook(isbn13=isbn, title=f"카카오 제목 {isbn[-3:]}", authors=["저자"]) for isbn in isbns]


def picked(candidate, status="GEMINI"):
    return {**candidate, "ranking_status": status, "reason": "근거가 확인된 이유", "reason_evidence": "소개 문구"}


@pytest.mark.asyncio
async def test_user_list_drops_isbns_outside_the_input_and_unreasoned_picks(monkeypatch):
    candidates = [{"isbn": "B1", "title": "가"}, {"isbn": "B2", "title": "나"}, {"isbn": "B3", "title": "다"}]
    ranked = [
        picked({"isbn": "B9", "title": "환각"}),
        {**candidates[1], "ranking_status": "GEMINI"},
        picked(candidates[2]),
        picked(candidates[0]),
    ]
    monkeypatch.setattr(list_pick.reranker, "_rank_candidates", AsyncMock(return_value=ranked))

    result = await list_pick.rank_user_list("조용한 밤", candidates)

    assert [book["isbn"] for book in result] == ["B3", "B1"]
    assert reranker._rank_candidates.await_args.kwargs["verified_fallback"] == []


@pytest.mark.asyncio
async def test_user_list_never_enters_the_verified_corpus_gate(monkeypatch):
    from app import corpus_policy

    monkeypatch.setattr(list_pick.reranker, "_rank_candidates", AsyncMock(return_value=[]))
    outcome = {"status": "MODEL"}
    assert await list_pick.rank_user_list("질문", [{"isbn": "B1"}], outcome=outcome) == []
    assert outcome == {"status": "NO_MATCH", "reason_code": "NO_GROUNDED_PICK"}
    with pytest.raises(corpus_policy.CorpusPermissionError):
        corpus_policy.require_verified_corpus()


@pytest.mark.asyncio
async def test_reviewed_editions_replace_kakao_fields_and_others_send_no_contents(monkeypatch):
    seen = {}

    async def rank(query, candidates, request_id=None, outcome=None):
        seen["candidates"] = candidates
        return [picked(candidates[0])]

    monkeypatch.setattr(list_pick, "read_input_batch", AsyncMock(return_value={REVIEWED: (REVIEWED_FIELDS, "v1")}))
    derived = AsyncMock(return_value={"reason": "기록된 이유", "evidence": "기록된 근거"})
    monkeypatch.setattr(list_pick, "derived", derived)
    monkeypatch.setattr(list_pick, "rank_user_list", rank)

    result = await list_pick.pick_from_list(Session(), "광주", books(REVIEWED, OTHER), {REVIEWED: object()})

    assert seen["candidates"] == [
        {"isbn": "B1", **REVIEWED_FIELDS},
        {"isbn": "B2", "title": f"카카오 제목 {OTHER[-3:]}", "authors": "저자", "contents": ""},
    ]
    assert result == [{"isbn": REVIEWED, **REVIEWED_FIELDS, "ranking_status": "GEMINI",
                       "reason": "기록된 이유", "reason_evidence": "기록된 근거"}]
    assert derived.await_args.args[1] == REVIEWED and derived.await_args.args[3] == "reason"


@pytest.mark.asyncio
async def test_fewer_than_two_distinct_books_is_rejected_before_the_database():
    db = Session()
    with pytest.raises(HTTPException) as error:
        await recommendation.pick_from_list(
            PickFromListRequest(query="질문", books=books(OTHER, OTHER)), Response(), "rev", db, "rev", None)
    assert error.value.status_code == 400
    db.execute.assert_not_awaited()


@pytest.mark.asyncio
async def test_endpoint_returns_search_shaped_items_from_the_list_only(monkeypatch):
    async def rank(query, candidates, requested_form="ANY", request_id=None, genre=None, outcome=None,
                   verified_fallback=None, diagnostics=None):
        outcome.update(status="MODEL", reason_code="NONE")
        return [picked({"isbn": "B404", "title": "없는 책"}), picked(candidates[0]), picked(candidates[2])]

    monkeypatch.setattr(recommendation, "verified_index", AsyncMock(return_value={REVIEWED: object()}))
    monkeypatch.setattr(list_pick, "read_input_batch", AsyncMock(return_value={REVIEWED: (REVIEWED_FIELDS, "v1")}))
    monkeypatch.setattr(list_pick, "derived",
                        AsyncMock(return_value={"reason": "근거가 확인된 이유", "evidence": "소개 문구"}))
    monkeypatch.setattr(list_pick.reranker, "_rank_candidates", rank)
    response = Response()

    result = await recommendation.pick_from_list(
        PickFromListRequest(query="광주", books=books(REVIEWED, OTHER, THIRD)), response, "rev", Session(), "rev", None)

    assert [book["isbn"] for book in result] == [REVIEWED, THIRD]
    assert all(book["reason"] and book["ranking_status"] == "GEMINI" for book in result)
    assert set(result[0]) == {"isbn", "title", "authors", "contents", "ranking_status", "reason", "reason_evidence"}
    assert response.headers["X-Search-Outcome"] == "MODEL"
    assert response.headers["X-Search-Basis"] == "MY_LIST"


@pytest.mark.asyncio
async def test_reviewed_books_go_first_so_they_fit_the_model_input(monkeypatch):
    seen = {}

    async def rank(query, candidates, request_id=None, outcome=None):
        seen["titles"] = [book["title"] for book in candidates]
        return []

    monkeypatch.setattr(list_pick, "read_input_batch", AsyncMock(return_value={REVIEWED: (REVIEWED_FIELDS, "v1")}))
    monkeypatch.setattr(list_pick, "rank_user_list", rank)

    await list_pick.pick_from_list(Session(), "광주", books(OTHER, THIRD, REVIEWED), {REVIEWED: object()})

    assert seen["titles"][0] == REVIEWED_FIELDS["title"]
