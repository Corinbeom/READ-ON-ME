import json
import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
import pytest_asyncio
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.corpus_policy import CorpusPermissionError
from app.services import reviewed_release
from app.services.embedding_backend import GEMINI_EMBEDDING_MODEL
from app.services.reviewed_corpus import _mean_embedding, _rank_by_embedding
from tools.promote_reviewed import ARTIFACT_COLUMNS, insert_exact, validate


@pytest_asyncio.fixture
async def engine():
    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    engine = create_async_engine(url)
    try:
        yield engine
    finally:
        await engine.dispose()


async def store(db, isbn, result, kind="embedding"):
    await db.execute(text("""
        INSERT INTO corpus_derived_artifacts (isbn,input_version,kind,model_version,result)
        VALUES (:isbn,'v',:kind,:model,CAST(:result AS jsonb))
    """), {"isbn": isbn, "kind": kind, "model": GEMINI_EMBEDDING_MODEL, "result": json.dumps(result)})


def edition(isbn):
    return isbn, SimpleNamespace(version="v", fields={"authors": isbn})


@pytest.mark.asyncio
async def test_pgvector_column_mirrors_only_wellformed_embeddings(engine):
    async with AsyncSession(engine) as db, db.begin():
        await store(db, "vector-test-a", [0.6, 0.8])
        await store(db, "vector-test-empty", [])
        await store(db, "vector-test-tags", {"book_type": "STORY"}, kind="tags")
        stored = dict((await db.execute(text("""
            SELECT isbn, embedding::text FROM corpus_derived_artifacts WHERE isbn LIKE 'vector-test-%'
        """))).all())
        assert stored == {"vector-test-a": "[0.6,0.8]", "vector-test-empty": None, "vector-test-tags": None}
        await db.rollback()


@pytest.mark.asyncio
async def test_pgvector_rank_matches_inner_product_order_with_isbn_ties(engine):
    vectors = {"vector-test-d": [1.0, 0.0], "vector-test-b": [0.0, 1.0],
               "vector-test-c": [0.5, 0.5], "vector-test-a": [0.5, 0.5]}
    query = [0.2, 0.9]
    async with AsyncSession(engine) as db, db.begin():
        for isbn, vector in vectors.items():
            await store(db, isbn, vector)
        editions = [edition(isbn) for isbn in sorted(vectors)]
        # The previous Python ranking: a stable descending sort over ISBN-ordered editions.
        expected = sorted(sorted(vectors), key=lambda i: sum(a * b for a, b in zip(query, vectors[i])), reverse=True)
        assert await _rank_by_embedding(db, editions, json.dumps(query)) == expected
        assert await _rank_by_embedding(db, [], json.dumps(query)) == []
        assert json.loads(await _mean_embedding(db, editions[2:])) == [0.75, 0.25]
        with pytest.raises(CorpusPermissionError):
            await _rank_by_embedding(db, [*editions, edition("vector-test-missing")], json.dumps(query))
        await db.rollback()


@pytest.mark.asyncio
async def test_verified_index_is_reused_until_a_proof_input_changes(engine, monkeypatch):
    proof = AsyncMock(return_value={"isbn": "verified"})
    monkeypatch.setattr(reviewed_release, "require_index", proof)
    monkeypatch.setattr(reviewed_release, "_verified_index", None)

    async def verified(db, release="a" * 64):
        await db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"))
        return await reviewed_release.verified_index(db, release)

    async with AsyncSession(engine) as db, db.begin():
        assert await verified(db) == {"isbn": "verified"}
    async with AsyncSession(engine) as db, db.begin():
        assert await verified(db) == {"isbn": "verified"}
    assert proof.await_count == 1

    async with AsyncSession(engine) as db, db.begin():
        await verified(db, "b" * 64)
    assert proof.await_count == 2

    async with AsyncSession(engine) as db, db.begin():
        await db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"))
        await db.execute(text("""
            INSERT INTO corpus_use_policy VALUES ('VECTOR_TEST','test','fixture',current_date,ARRAY['store'],true)
        """))
        await reviewed_release.verified_index(db, "b" * 64)
        assert proof.await_count == 3
        await db.rollback()


@pytest.mark.asyncio
async def test_staged_artifacts_skip_the_generated_vector(engine):
    source = """SELECT isbn,input_version,kind,model_version,context_key,CAST(result_json AS jsonb)
         FROM jsonb_to_recordset(CAST(:records AS jsonb)) AS x(isbn text,input_version text,
         kind text,model_version text,context_key text,result_json text)"""
    record = {"isbn": "vector-test-stage", "input_version": "v", "kind": "embedding",
              "model_version": GEMINI_EMBEDDING_MODEL, "context_key": "", "result_json": "[0.0, 1.0]"}
    async with AsyncSession(engine) as db, db.begin():
        for _ in range(2):
            await insert_exact(db, "corpus_derived_artifacts", source, [record], "isbn", columns=ARTIFACT_COLUMNS)
        assert await db.scalar(text(
            "SELECT embedding::text FROM corpus_derived_artifacts WHERE isbn='vector-test-stage'")) == "[0,1]"
        with pytest.raises(ValueError):
            await insert_exact(db, "corpus_derived_artifacts", source, [{**record, "result_json": "[1.0, 0.0]"}],
                               "isbn", columns=ARTIFACT_COLUMNS)
        await db.rollback()


def runs_only(**changes):
    runs = [{"release": "new", "run_id": i, "first_match": 13, "any_match": 15, "controls": 2} for i in (1, 2)]
    bundle = {"base": {"release": "old", "editions": {"9780306406157": ["1,2,3", "t", "v"]}}, "release": "new",
              "additions": {}, "fields": [], "policies": [], "artifacts": [], "runs": runs}
    return {**bundle, **changes}


def test_runs_only_bundle_needs_a_new_release_and_no_staged_rows():
    validate(runs_only())
    for changes in ({"release": "old"}, {"fields": [{"isbn": "9780306406157"}]},
                    {"artifacts": [{"isbn": "9780306406157"}]}):
        with pytest.raises(ValueError):
            validate(runs_only(**changes))
