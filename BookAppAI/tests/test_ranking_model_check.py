import json

import httpx
import pytest

from app.main import app
from app.services import llm_cooldown, reranker
from app.services.ranking_model_check import check_ranking_model


def serve(monkeypatch, answer):
    calls = []

    async def respond(request):
        calls.append(request)
        if isinstance(answer, Exception):
            raise answer
        return answer

    original = httpx.AsyncClient
    monkeypatch.setenv("ANTHROPIC_API_KEY", "claude-test-key")
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: original(
        transport=httpx.MockTransport(respond), timeout=kwargs.get("timeout"),
    ))
    return calls


@pytest.mark.asyncio
@pytest.mark.parametrize("answer, status", [
    (httpx.Response(200, json={"stop_reason": "max_tokens", "content": []}), "OK"),
    (httpx.Response(401), "HTTP_401"),
    (httpx.Response(400), "HTTP_400"),
    (httpx.Response(529), "HTTP_529"),
    (httpx.ReadTimeout("slow"), "TIMEOUT"),
    (httpx.ConnectError("down"), "REQUEST_ERROR"),
])
async def test_the_check_reports_what_claude_answered(monkeypatch, caplog, answer, status):
    cooldown = llm_cooldown.ProviderCooldown()
    monkeypatch.setattr(reranker, "claude_cooldown", cooldown)
    calls = serve(monkeypatch, answer)
    assert await check_ranking_model() == status
    assert len(calls) == 1
    assert json.loads(calls[0].content)["model"] == reranker.CLAUDE_RERANK_MODEL
    assert cooldown.available() and cooldown.transient_failures == 0
    assert "claude-test-key" not in caplog.text


@pytest.mark.asyncio
async def test_a_missing_key_is_reported_without_a_call(monkeypatch):
    calls = serve(monkeypatch, httpx.Response(200))
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    assert await check_ranking_model() == "NOT_CONFIGURED"
    assert calls == []


@pytest.mark.asyncio
async def test_the_endpoint_needs_the_internal_token(monkeypatch):
    monkeypatch.setenv("INTERNAL_API_TOKEN", "internal-test")
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
        assert (await client.post("/api/ai/ranking-model-check")).status_code in (401, 403)
        answer = await client.post("/api/ai/ranking-model-check", headers={"X-Internal-Token": "internal-test"})
    assert answer.status_code == 200
    assert answer.json() == {"status": "NOT_CONFIGURED"}
