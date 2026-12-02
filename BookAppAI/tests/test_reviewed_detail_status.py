from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import httpx
import pytest

from app import database
from app.corpus_policy import HOLD_REASON, CorpusPermissionError
from app.main import app
from app.routers import data_builder

RELEASE = "b" * 64
ISBN = "9788936434267"
HEADERS = {"X-Internal-Token": "fixture", "X-Reviewed-Release": RELEASE}


class FakeSession:
    execute = AsyncMock()

    @asynccontextmanager
    async def begin(self):
        yield


@pytest.fixture
def client(monkeypatch):
    async def session():
        yield FakeSession()

    monkeypatch.setitem(app.dependency_overrides, database.get_db, session)
    monkeypatch.setenv("INTERNAL_API_TOKEN", "fixture")
    monkeypatch.setenv("GALPI_REVIEWED_RELEASE", RELEASE)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@pytest.mark.asyncio
async def test_edition_outside_reviewed_corpus_is_not_found(monkeypatch, client):
    monkeypatch.setattr(data_builder, "verified_index", AsyncMock())
    monkeypatch.setattr(data_builder, "read_inputs", AsyncMock(side_effect=CorpusPermissionError(HOLD_REASON)))
    async with client:
        response = await client.get(f"/api/ai/reviewed-books/{ISBN}", headers=HEADERS)
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_unverified_release_still_reports_maintenance(monkeypatch, client):
    monkeypatch.setattr(data_builder, "verified_index", AsyncMock(side_effect=CorpusPermissionError(HOLD_REASON)))
    read_inputs = AsyncMock()
    monkeypatch.setattr(data_builder, "read_inputs", read_inputs)
    async with client:
        response = await client.get(f"/api/ai/reviewed-books/{ISBN}", headers=HEADERS)
    assert response.status_code == 503
    read_inputs.assert_not_awaited()


def test_search_modules_are_importable_before_the_first_search():
    import sys
    from app.services.reviewed_corpus import search_modules

    load_index, embedding_backend, analyzer, exclude = search_modules()
    assert callable(load_index) and callable(exclude) and isinstance(analyzer, type)
    assert {"app.services.intent_classifier", "app.services.reference_search"} <= set(sys.modules)
    assert embedding_backend is sys.modules["app.services.embedding_backend"]
