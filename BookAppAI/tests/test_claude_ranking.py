import asyncio
import json

import httpx
import pytest

from app.services import llm_cooldown, reranker


pytestmark = pytest.mark.usefixtures("synthetic_model_inputs")

CLAUDE, GEMINI, GROQ = "api.anthropic.com", "generativelanguage.googleapis.com", "api.groq.com"
BOOK = {
    "isbn": "9780000000001", "title": "느린 마음", "authors": "홍길동",
    "contents": "작은 동네에서 서로를 돌보는 사람들의 이야기를 담은 장편소설입니다.",
}
SELECTION = {
    "isbn": BOOK["isbn"],
    "reason": "동네 사람들의 관계를 그린 이야기입니다.",
    "evidence_quote": "서로를 돌보는 사람들의 이야기를 담은 장편소설입니다.",
}


@pytest.fixture(autouse=True)
def providers(monkeypatch):
    monkeypatch.setattr(reranker, "GEMINI_API_KEY", "gemini-test-key")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "claude-test-key")
    monkeypatch.setenv("GROQ_API_KEY", "groq-test-key")
    monkeypatch.setattr(llm_cooldown, "_blocked_until", 0.0)
    monkeypatch.setattr(llm_cooldown, "_transient_failures", 0)
    monkeypatch.setattr(reranker, "groq_cooldown", llm_cooldown.ProviderCooldown())
    monkeypatch.setattr(reranker, "claude_cooldown", llm_cooldown.ProviderCooldown())


def claude_response(selections, stop_reason="end_turn"):
    text = json.dumps({"selections": selections}, ensure_ascii=False)
    return httpx.Response(200, json={
        "stop_reason": stop_reason,
        "content": [{"type": "thinking", "thinking": "", "signature": "x"}, {"type": "text", "text": text}],
        "usage": {"input_tokens": 3200, "output_tokens": 580},
    })


def gemini_response(selections):
    return httpx.Response(200, json={
        "candidates": [{"content": {"parts": [{"text": json.dumps(selections, ensure_ascii=False)}]}}],
    })


def serve(monkeypatch, **responses):
    """Answer each provider with a fixed response and record the order they were called in."""
    calls = []
    hosts = {CLAUDE: "claude", GEMINI: "gemini", GROQ: "groq"}

    async def respond(request):
        name = hosts[request.url.host]
        calls.append((name, request))
        answer = responses[name]
        return await answer(request) if callable(answer) else answer

    original = httpx.AsyncClient
    monkeypatch.setattr(httpx, "AsyncClient", lambda **kwargs: original(
        transport=httpx.MockTransport(respond), timeout=kwargs.get("timeout"),
    ))
    return calls


def names(calls):
    return [name for name, _ in calls]


@pytest.mark.asyncio
async def test_claude_answers_first_with_a_grounded_reason(monkeypatch, caplog):
    calls = serve(monkeypatch, claude=claude_response([SELECTION]))
    outcome, diagnostics = {}, {}
    result = await reranker.rerank_with_gemini("따뜻한 소설", [BOOK], outcome=outcome, diagnostics=diagnostics)
    assert names(calls) == ["claude"]
    request = calls[0][1]
    payload = json.loads(request.content)
    assert payload["model"] == "claude-sonnet-5-6"
    assert payload["output_config"]["effort"] == "low"
    assert request.headers["x-api-key"] == "claude-test-key"
    assert result[0]["ranking_status"] == "CLAUDE"
    assert result[0]["reason"] == SELECTION["reason"]
    assert result[0]["reason_evidence"] == SELECTION["evidence_quote"]
    assert outcome == {"status": "MODEL", "reason_code": "NONE"}
    assert diagnostics["claude_usage"] == {"input_tokens": 3200, "output_tokens": 580}
    assert "claude-test-key" not in caplog.text


@pytest.mark.asyncio
async def test_claude_no_match_is_final(monkeypatch):
    calls = serve(monkeypatch, claude=claude_response([]))
    outcome = {}
    assert await reranker.rerank_with_gemini("맞는 책 없음", [BOOK], outcome=outcome) == []
    assert names(calls) == ["claude"]
    assert outcome == {"status": "NO_MATCH", "reason_code": "MODEL_NO_MATCH"}


@pytest.mark.asyncio
@pytest.mark.parametrize("claude, code", [
    (httpx.Response(529), "HTTP_529"),
    (httpx.Response(429), "HTTP_429"),
    (httpx.Response(400), "HTTP_400"),
    (claude_response([], stop_reason="refusal"), "INVALID_RESPONSE"),
    (claude_response([SELECTION], stop_reason="max_tokens"), "INVALID_RESPONSE"),
    (httpx.Response(200, json={"stop_reason": "end_turn", "content": []}), "INVALID_RESPONSE"),
])
async def test_gemini_takes_over_when_claude_fails(monkeypatch, claude, code):
    calls = serve(monkeypatch, claude=claude, gemini=gemini_response([SELECTION]))
    outcome = {}
    result = await reranker.rerank_with_gemini("소설 추천", [BOOK], outcome=outcome)
    assert names(calls) == ["claude", "gemini"]
    assert result[0]["ranking_status"] == "GEMINI"
    assert outcome == {"status": "MODEL", "reason_code": f"GEMINI_AFTER_{code}"}
    assert len(outcome["reason_code"]) <= 40  # ai_search_jobs.result_reason


@pytest.mark.asyncio
async def test_slow_claude_is_cut_off_by_total_time(monkeypatch):
    async def never(_request):
        await asyncio.sleep(30)

    monkeypatch.setattr(reranker, "CLAUDE_RERANK_TIMEOUT", 0.05)
    calls = serve(monkeypatch, claude=never, gemini=gemini_response([SELECTION]))
    outcome = {}
    await reranker.rerank_with_gemini("소설 추천", [BOOK], outcome=outcome)
    assert names(calls) == ["claude", "gemini"]
    assert outcome["reason_code"] == "GEMINI_AFTER_TIMEOUT"


@pytest.mark.asyncio
async def test_all_three_failing_keeps_the_rule_based_order(monkeypatch):
    calls = serve(monkeypatch, claude=httpx.Response(529), gemini=httpx.Response(503), groq=httpx.Response(503))
    result = await reranker.rerank_with_gemini("소설 추천", [BOOK])
    assert names(calls) == ["claude", "gemini", "groq"]
    assert result[0]["ranking_status"] == "FALLBACK"


@pytest.mark.asyncio
async def test_spent_credit_rests_claude_for_an_hour_then_tries_again(monkeypatch):
    now = [1000.0]
    monkeypatch.setattr(llm_cooldown.time, "monotonic", lambda: now[0])
    monkeypatch.setattr(reranker, "claude_cooldown", llm_cooldown.ProviderCooldown())
    calls = serve(monkeypatch, claude=httpx.Response(400), gemini=gemini_response([SELECTION]))
    await reranker.rerank_with_gemini("소설 추천", [BOOK])
    outcome = {}
    await reranker.rerank_with_gemini("소설 추천", [BOOK], outcome=outcome)
    assert names(calls) == ["claude", "gemini", "gemini"]
    assert outcome["reason_code"] == "GEMINI_AFTER_COOLDOWN"
    now[0] += reranker.CLAUDE_REJECTED_PAUSE
    await reranker.rerank_with_gemini("소설 추천", [BOOK])
    assert names(calls)[3:] == ["claude", "gemini"]


@pytest.mark.asyncio
async def test_without_a_claude_key_gemini_stays_first(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY")
    calls = serve(monkeypatch, gemini=gemini_response([SELECTION]))
    outcome = {}
    await reranker.rerank_with_gemini("소설 추천", [BOOK], outcome=outcome)
    assert names(calls) == ["gemini"]
    assert outcome == {"status": "MODEL", "reason_code": "NONE"}


def test_reason_receipts_name_the_model_that_wrote_them():
    assert reranker.ranking_model("CLAUDE") == reranker.CLAUDE_RERANK_MODEL
    assert reranker.ranking_model("GROQ") == reranker.GROQ_RERANK_MODEL
    assert reranker.ranking_model("GEMINI") == reranker.RERANK_MODEL
