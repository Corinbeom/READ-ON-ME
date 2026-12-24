import logging
from time import perf_counter
from typing import Annotated, List

from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas import ContentRecommendRequest, PickFromListRequest
from app.security import require_internal_token
from app.services.answer_polish import for_readers
from app.services.list_pick import pick_from_list as pick_reviewed_list
from app.services.ranking_model_check import check_ranking_model
from app.services.reviewed_release import configured_release, verified_index

router = APIRouter()
MIN_LIST_BOOKS = 2


@router.post("/recommendations/content", response_model=List[str])
async def get_content_recommendations(request: ContentRecommendRequest):
    return []


@router.post("/api/ai/ranking-model-check", dependencies=[Depends(require_internal_token)])
async def ranking_model_check():
    return {"status": await check_ranking_model()}


@router.post("/api/ai/pick-from-list", dependencies=[Depends(require_internal_token)])
async def pick_from_list(
    request: PickFromListRequest, response: Response, release: str = Depends(configured_release),
    db: AsyncSession = Depends(get_db),
    x_reviewed_release: str | None = Header(default=None),
    x_request_id: Annotated[str | None, Header()] = None,
):
    if x_reviewed_release != release:
        raise HTTPException(status_code=503, detail="AI_SEARCH_MAINTENANCE")
    if not request.query:
        raise HTTPException(status_code=400, detail="Search query cannot be empty.")
    if len({book.isbn13 for book in request.books}) < MIN_LIST_BOOKS:
        raise HTTPException(status_code=400, detail="At least two books are required.")
    outcome = {"status": "NO_MATCH", "reason_code": "NONE"}
    timings = {}
    started = perf_counter()
    picks = []
    try:
        async with db.begin():
            await db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"))
            index = await verified_index(db, release)
            picks = await pick_reviewed_list(db, request.query, request.books, index, x_request_id, outcome, timings)
    finally:
        provider = picks[0].get("ranking_status") if picks else None
        trace_id = x_request_id if x_request_id and len(x_request_id) == 36 and all(
            c in "0123456789abcdefABCDEF-" for c in x_request_id
        ) else "-"
        logging.getLogger("uvicorn.error").info(
            "pick_from_list request_id=%s books_in=%d picked=%d ranker=%s rerank_ms=%.1f total_ms=%.1f",
            trace_id, len(request.books), len(picks), provider if provider in ("CLAUDE", "GEMINI", "GROQ") else "NONE",
            timings.get("rerank_ms", 0.0), (perf_counter() - started) * 1000,
        )
    response.headers["X-Search-Outcome"] = outcome.get("status", "NO_MATCH")
    response.headers["X-Search-Reason"] = outcome.get("reason_code", "NONE")
    response.headers["X-Search-Basis"] = "MY_LIST"
    return for_readers(picks)
