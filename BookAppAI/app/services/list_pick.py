"""#57 내 '읽고 싶은 책'에서 고르기.

reranker.py와 reviewed_corpus.py는 갈피 릴리스 지문(reviewed_release._fingerprint)에 바이트 그대로 들어가므로,
이 기능은 그 두 파일을 고치지 않고 여기서 기존 함수만 불러 쓴다.
"""
import json
from time import perf_counter
from typing import Any, Dict, List

from sqlalchemy import text

from app.corpus_policy import MODEL_USES
from app.services import reranker
from app.services.reviewed_corpus import derived, digest, read_input_batch

USER_LIST_PICKS = 2


async def rank_user_list(
    query: str, candidates: List[Dict[str, Any]], request_id: str | None = None, outcome: dict | None = None,
) -> List[Dict[str, Any]]:
    # 사용자가 서재에 직접 담은 실존 책이고, 검수 밖 책은 제목·저자만 받으므로 검수 코퍼스 정책을 거치지 않는다.
    listed = {str(book.get("isbn")) for book in candidates if book.get("isbn")}
    ranked = await reranker._rank_candidates(query, candidates, request_id=request_id, outcome=outcome,
                                             verified_fallback=[])
    # 근거가 확인된 이유가 없는 책과 입력에 없는 ISBN은 내보내지 않는다.
    picked = [book for book in ranked if str(book.get("isbn")) in listed and book.get("reason")]
    if not picked and outcome is not None and outcome.get("status") == "MODEL":
        outcome.update(status="NO_MATCH", reason_code="NO_GROUNDED_PICK")
    return picked[:USER_LIST_PICKS]


async def pick_from_list(db, query, books, index, request_id=None, outcome=None, timings=None):
    """Pick from the user's own list; only editions in the verified index contribute reviewed contents."""
    listed = {}
    for book in books:
        listed.setdefault(book.isbn13, book)
    reviewed = sorted(isbn for isbn in listed if isbn in index)
    for isbn in reviewed:
        await db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"), {"key": isbn})
    allowed = await read_input_batch(db, reviewed, MODEL_USES) if reviewed else {}
    # 모델 입력은 RERANK_CANDIDATE_LIMIT권뿐이라, 이유를 받을 수 있는 검수된 책을 서재 순서대로 앞에 둔다.
    ordered = [isbn for isbn in listed if isbn in allowed] + [isbn for isbn in listed if isbn not in allowed]
    refs = {f"B{i}": isbn for i, isbn in enumerate(ordered, 1)}
    candidates = []
    for ref, isbn in refs.items():
        if isbn in allowed:
            candidates.append({"isbn": ref, **allowed[isbn][0]})
        else:
            book = listed[isbn]
            candidates.append({"isbn": ref, "title": book.title, "authors": ", ".join(book.authors), "contents": ""})
    model_start = perf_counter()
    try:
        results = await rank_user_list(query, candidates, request_id, outcome)
    finally:
        if timings is not None:
            timings["rerank_ms"] = (perf_counter() - model_start) * 1000
    versions = {isbn: allowed[isbn][1] for isbn in allowed}
    context = digest(json.dumps([query, list(refs.values()), versions], sort_keys=True))
    picks = []
    for row in results:
        isbn = refs[row["isbn"]]
        book = {**row, "isbn": isbn}
        if isbn in allowed:
            model = reranker.GROQ_RERANK_MODEL if book.get("ranking_status") == "GROQ" else reranker.RERANK_MODEL
            async def reason(_fields, book=book):
                return {"reason": book["reason"], "evidence": book["reason_evidence"]}
            receipt = await derived(db, isbn, MODEL_USES, "reason", model, reason, context)
            book.update(reason=receipt["reason"], reason_evidence=receipt["evidence"])
        picks.append(book)
    return picks
