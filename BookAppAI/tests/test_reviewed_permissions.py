from datetime import date
import os

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.corpus_policy import CorpusPermissionError, EMBEDDING_USES, MODEL_USES, permits
from app.services import llm_cooldown, reranker
from app.services.reviewed_corpus import derived, index_reviewed, rank_reviewed, record_field


@pytest.mark.parametrize("provider", ["KAKAO", " kakao ", "UNKNOWN", "UNVERIFIED", "", None])
def test_untrusted_identity_cannot_grant_model_rights(provider):
    assert not permits(provider, True, EMBEDDING_USES, MODEL_USES)


@pytest.mark.asyncio
async def test_field_permissions_versions_and_failover(monkeypatch):
    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    engine = create_async_engine(url)
    isbn = "9780306406157"
    requests = []
    client = httpx.AsyncClient

    def respond(request):
        requests.append(request.content.decode())
        if request.url.host == "api.groq.com":
            return httpx.Response(200, json={"choices": [{"message": {"content": '{"selections":[]}'}}]})
        return httpx.Response(503)

    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: client(transport=httpx.MockTransport(respond)))
    monkeypatch.setattr(reranker, "GEMINI_API_KEY", "fixture")
    monkeypatch.setenv("GROQ_API_KEY", "fixture")
    monkeypatch.setattr(llm_cooldown, "_blocked_until", 0)
    monkeypatch.setattr(reranker, "groq_cooldown", llm_cooldown.ProviderCooldown())
    try:
        async with AsyncSession(engine) as db:
            for provider, uses in (("KAKAO", []), ("TEST_EDITOR", sorted(EMBEDDING_USES))):
                await db.execute(text("""
                    INSERT INTO corpus_use_policy VALUES (:p,'test','fixture',current_date,:uses,true)
                """), {"p": provider, "uses": uses})

            async def record(field, value, provider="TEST_EDITOR"):
                return await record_field(db, isbn, field, value, provider, "test", "fixture", date.today())

            await record("contents", "처음 읽는 독자를 위한 이야기입니다.")
            await record("authors", "테스트 작가")
            await record("title", "FORBIDDEN_CANARY", "KAKAO")
            assert (await db.execute(text("SELECT value FROM corpus_field_versions WHERE provider='KAKAO' AND policy_version='test'"))).scalar_one() is None
            with pytest.raises(CorpusPermissionError):
                await index_reviewed(db, isbn)
            with pytest.raises(CorpusPermissionError):
                await rank_reviewed(db, "추천", [isbn])
            assert requests == []

            version = await record("title", "검증한 제목")
            assert await record("title", "검증한 제목") == version
            calls = []

            async def compute(fields):
                calls.append(fields["title"])
                return {"title": fields["title"]}

            for model in ("model1", "model1", "model2"):
                await derived(db, isbn, MODEL_USES, "tags", model, compute)
            assert calls == ["검증한 제목", "검증한 제목"]
            assert await record("title", "새 제목") != version
            await derived(db, isbn, MODEL_USES, "tags", "model2", compute)
            assert calls[-1] == "새 제목"

            outcome = {}
            assert await rank_reviewed(db, "추천", [isbn], outcome) == []
            assert outcome["status"] == "NO_MATCH"
            assert len(requests) == 2
            assert all("B1" in body and isbn not in body and "FORBIDDEN_CANARY" not in body for body in requests)
            await db.execute(text("UPDATE corpus_use_policy SET active=false WHERE provider='TEST_EDITOR' AND version='test'"))
            with pytest.raises(CorpusPermissionError):
                await derived(db, isbn, MODEL_USES, "tags", "model2", compute)
            assert len(requests) == 2
            await db.rollback()
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_reading_keywords_follow_current_policy_and_tag_version():
    from app.services.embedding_backend import GEMINI_EMBEDDING_MODEL
    from app.services.gemini_tagger import GEMINI_DEFAULT_MODEL
    from app.services.reading_keyword_picks import library_keywords
    from app.services.reviewed_release import _release_snapshot

    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    isbn = "9780306406157"
    engine = create_async_engine(url)
    try:
        async with AsyncSession(engine) as db:
            await db.execute(text("""
                INSERT INTO corpus_use_policy VALUES ('KEYWORD_TEST','test','fixture',current_date,:uses,true)
            """), {"uses": sorted(EMBEDDING_USES)})
            async def field(name, value):
                await record_field(db, isbn, name, value, "KEYWORD_TEST", "test", "fixture", date.today())

            for name, value in [("title", "은하"), ("authors", "저자"), ("contents", "우주 여행")]:
                await field(name, value)

            async def tags(_):
                return {"tags": ["우주"]}

            async def embedding(_):
                return [1]

            await derived(db, isbn, MODEL_USES, "tags", GEMINI_DEFAULT_MODEL, tags)
            await derived(db, isbn, EMBEDDING_USES, "embedding", GEMINI_EMBEDDING_MODEL, embedding)

            async def analyzed():
                _, books = await _release_snapshot(db)
                return library_keywords({isbn: entry[1]["tags"] for isbn, entry in books.items()}, [isbn], 10)["analyzed"]

            assert await analyzed() == 1
            await db.execute(text("UPDATE corpus_use_policy SET active=false WHERE provider='KEYWORD_TEST'"))
            assert await analyzed() == 0
            await db.execute(text("UPDATE corpus_use_policy SET active=true WHERE provider='KEYWORD_TEST'"))
            await field("contents", "새 판본 소개")
            assert await analyzed() == 0
            await db.rollback()
    finally:
        await engine.dispose()


@pytest.mark.parametrize(("query", "winners"), [
    ("한국 소설 중 문학상을 받은 작품을 골라줘", {"9788936433598"}),
    ("맨부커 인터내셔널상 수상작", {"9788936433598"}),
    ("달빛운하유리문학상 수상작", set()),
    ("노벨문학상을 받은 작품", set()),
    ("상실을 받아들이는 소설", None),
    ("일상을 받아들이는 이야기", None),
])
def test_only_verified_works_qualify_for_award_queries(query, winners):
    from app.services.reviewed_corpus import award_candidates

    assert award_candidates(query) == winners


@pytest.mark.asyncio
async def test_batched_index_uses_only_current_verified_editions():
    from app.services.embedding_backend import GEMINI_EMBEDDING_MODEL
    from app.services.gemini_tagger import GEMINI_DEFAULT_MODEL
    from app.services.reviewed_release import fingerprint, load_index

    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    good, blocked = "9780306406157", "9780451524935"
    engine = create_async_engine(url)
    try:
        async with AsyncSession(engine) as db:
            async def tags(_):
                return {"book_type": "PRACTICAL"}

            async def vector(_):
                return [0.0, 1.0]

            for isbn, provider in [(good, "BATCH_A"), (blocked, "BATCH_B")]:
                await db.execute(text("""
                    INSERT INTO corpus_use_policy VALUES (:p,'test','fixture',current_date,:uses,true)
                """), {"p": provider, "uses": sorted(EMBEDDING_USES)})
                for field in ("authors", "title", "contents"):
                    await record_field(db, isbn, field, "fixture", provider, "test", "fixture", date.today())
                await derived(db, isbn, MODEL_USES, "tags", GEMINI_DEFAULT_MODEL, tags)
                await derived(db, isbn, EMBEDDING_USES, "embedding", GEMINI_EMBEDDING_MODEL, vector)

            await db.execute(text("UPDATE corpus_use_policy SET active=false WHERE provider='BATCH_B'"))
            index = await load_index(db, with_vectors=True)
            assert index[good].vector == [0.0, 1.0]
            assert blocked not in index
            assert (await load_index(db, with_vectors=False))[good].vector is None

            await db.execute(text("UPDATE corpus_use_policy SET active=true WHERE provider='BATCH_B'"))
            await db.execute(text("UPDATE corpus_field_versions SET value='tampered' WHERE isbn=:i AND field='title'"),
                             {"i": blocked})
            assert blocked not in await load_index(db, with_vectors=True)

            await db.execute(text("DELETE FROM corpus_derived_artifacts WHERE isbn=:i AND kind='tags'"), {"i": good})
            with pytest.raises(CorpusPermissionError):
                await fingerprint(db)
            await db.rollback()
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_search_timing_records_blocked_release_without_query(monkeypatch, caplog):
    from contextlib import asynccontextmanager
    from unittest.mock import AsyncMock
    from fastapi import Response
    from app.routers import data_builder
    from app.schemas import AiSearchRequest

    class Session:
        @asynccontextmanager
        async def begin(self):
            yield

        execute = AsyncMock()

    denied = AsyncMock(side_effect=CorpusPermissionError("AI_SEARCH_MAINTENANCE"))
    search = AsyncMock()
    monkeypatch.setattr(data_builder, "verified_index", denied)
    monkeypatch.setattr(data_builder, "search_reviewed", search)
    job = "6c92ebee-5776-47a2-9799-2ad274ce95e7"
    with caplog.at_level("INFO", logger="uvicorn.error"), pytest.raises(CorpusPermissionError):
        await data_builder.ai_search(AiSearchRequest(query="private query"), Response(), "rev", Session(), "rev", job)
    search.assert_not_awaited()
    assert "request_id=" + job in caplog.text
    assert "outcome=ERROR" in caplog.text and "rerank_ms=0.0" in caplog.text
    assert "private query" not in caplog.text


@pytest.mark.asyncio
async def test_search_db_timing_distinguishes_input_and_receipt_and_detaches_on_error():
    from app.services.search_timing import measure_search_db

    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a disposable PostgreSQL database")
    engine = create_async_engine(url)
    timings = {"input_db_ms": 0.0, "evidence_db_ms": 0.0, "evidence_insert_ms": 0.0}
    try:
        async with AsyncSession(engine) as db:
            await db.execute(text("CREATE TEMP TABLE timing_receipt (id integer) ON COMMIT DROP"))
            with pytest.raises(RuntimeError, match="stop"):
                with measure_search_db(db, timings):
                    assert await db.scalar(text("SELECT 1")) == 1
                    assert timings["input_db_ms"] > 0 and timings["evidence_db_ms"] == 0
                    before_rank = timings["input_db_ms"]
                    timings["rerank_ms"] = 0.0  # Even a zero-duration rank marks the receipt phase.
                    assert await db.scalar(text("SELECT 2")) == 2
                    assert timings["evidence_insert_ms"] == 0
                    await db.execute(text("INSERT INTO timing_receipt VALUES (1)"))
                    raise RuntimeError("stop")
            assert timings["input_db_ms"] == before_rank
            assert 0 < timings["evidence_insert_ms"] < timings["evidence_db_ms"]
            assert timings["candidate_ms"] >= 0
            snapshot = timings.copy()
            await db.scalar(text("SELECT 3"))
            assert timings == snapshot
    finally:
        await engine.dispose()
