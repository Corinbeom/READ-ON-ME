"""추천 1순위 모델(Claude)이 지금 답하는지 짧은 요청으로 확인한다."""

import asyncio
import logging
import os

import httpx

from app.services import reranker
from app.services.model_http import model_http_client

logger = logging.getLogger(__name__)
CHECK_MAX_TOKENS = 16


async def check_ranking_model() -> str:
    """Return OK, NOT_CONFIGURED, HTTP_<status>, TIMEOUT or REQUEST_ERROR."""
    key = os.getenv("ANTHROPIC_API_KEY")
    if not key:
        return "NOT_CONFIGURED"
    # 모델 목록 조회는 크레딧이 없어도 성공하므로 실제로 한 번 답하게 한다.
    payload = {
        "model": reranker.CLAUDE_RERANK_MODEL,
        "max_tokens": CHECK_MAX_TOKENS,
        "output_config": {"effort": "low"},
        "messages": [{"role": "user", "content": "ok"}],
    }
    try:
        async with asyncio.timeout(reranker.CLAUDE_RERANK_TIMEOUT):
            async with await model_http_client(reranker.CLAUDE_RERANK_TIMEOUT) as client:
                response = await client.post(reranker.CLAUDE_API_BASE, json=payload, headers={
                    "x-api-key": key, "anthropic-version": reranker.CLAUDE_API_VERSION,
                })
        status = "OK" if response.is_success else f"HTTP_{response.status_code}"
    except (TimeoutError, httpx.TimeoutException):
        status = "TIMEOUT"
    except httpx.RequestError:
        status = "REQUEST_ERROR"
    if status != "OK":
        logger.warning("Ranking model check failed provider=CLAUDE reason=%s", status)
    return status
