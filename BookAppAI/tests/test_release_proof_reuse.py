import os
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app import database
from app.main import app
from app.routers import data_builder
from app.services import reviewed_release

RELEASE = "a" * 64
ISBN = "9780306406157"


@pytest.mark.asyncio
async def test_public_book_routes_reuse_one_release_proof(monkeypatch):
    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    engine = create_async_engine(url)
    edition = SimpleNamespace(fields={"title": "정원", "authors": "작가", "contents": "식물을 기르는 이야기"},
                              tags={"book_type": "NONFICTION", "primary_keyword": "정원", "tags": ["정원"]})
    proof = AsyncMock(return_value={ISBN: edition})

    async def session():
        async with AsyncSession(engine) as db:
            yield db

    monkeypatch.setattr(reviewed_release, "require_index", proof)
    monkeypatch.setattr(reviewed_release, "_verified_index", None)
    monkeypatch.setattr(database, "async_session", async_sessionmaker(engine, expire_on_commit=False))
    monkeypatch.setattr(data_builder, "read_inputs", AsyncMock(return_value=(edition.fields, "1,2,3")))
    monkeypatch.setitem(app.dependency_overrides, database.get_db, session)
    monkeypatch.setenv("INTERNAL_API_TOKEN", "fixture")
    monkeypatch.setenv("GALPI_REVIEWED_RELEASE", RELEASE)
    headers = {"X-Internal-Token": "fixture", "X-Reviewed-Release": RELEASE}
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            for _ in range(2):
                assert (await client.get("/api/books/daily-choices", headers=headers)).status_code == 200
                picks = await client.post("/api/books/reading-keyword-picks", json={"keywords": ["정원"]},
                                          headers=headers)
                assert picks.status_code == 200
                # The fixture edition has no stored embedding, so detail stops after the shared proof.
                assert (await client.get(f"/api/ai/reviewed-books/{ISBN}", headers=headers)).status_code == 404
        assert proof.await_count == 1
    finally:
        await engine.dispose()
