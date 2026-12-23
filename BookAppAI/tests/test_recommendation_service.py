import asyncio
import logging

import httpx

from app import recommendation_service


def _fetch(monkeypatch, handler):
    client = httpx.AsyncClient
    monkeypatch.setattr(recommendation_service.httpx, "AsyncClient",
                        lambda: client(transport=httpx.MockTransport(handler)))
    return asyncio.run(recommendation_service.fetch_user_libraries())


def test_invalid_user_id_is_logged_without_the_libraries(monkeypatch, caplog, capsys):
    with caplog.at_level(logging.ERROR):
        assert _fetch(monkeypatch, lambda request: httpx.Response(200, json={"not-a-number": [987654]})) == {}
    assert "user_libraries_invalid error=ValueError" in caplog.text
    assert "987654" not in caplog.text
    assert capsys.readouterr().out == ""


def test_connection_failure_is_logged(monkeypatch, caplog):
    def refuse(request):
        raise httpx.ConnectError("refused", request=request)

    with caplog.at_level(logging.ERROR):
        assert _fetch(monkeypatch, refuse) == {}
    assert "user_libraries_request_failed" in caplog.text
    assert "error=ConnectError" in caplog.text
