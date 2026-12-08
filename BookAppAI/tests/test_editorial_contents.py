import json
import os
import re

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from app.services.reviewed_corpus import digest
from tools.editorial_contents import PROVIDER, SUMMARIES, VERSION, apply, contents

BOOKS = json.loads(SUMMARIES.read_text())


def test_every_summary_is_a_short_reviewed_text_with_its_sources():
    assert len({book["isbn"] for book in BOOKS}) == len(BOOKS)
    for book in BOOKS:
        assert 70 <= len(book["summary"]) <= 220, book["isbn"]
        assert not book["summary"].startswith("이 책은"), book["isbn"]
        assert book["sources"] and all(url.startswith("https://") for url in book["sources"]), book["isbn"]
        assert re.fullmatch(r"[0-9a-f]{64}", book["replaces_digest"]), book["isbn"]


def test_contents_keep_the_library_subject_line_the_audience_filter_reads():
    from app.services.audience import _LIBRARY_SUBJECTS
    value = contents({"summary": "첫 문장이다. 둘째 문장이다.", "subjects": "형제, 판타지동화, 아동"})
    assert value.startswith("첫 문장이다. 둘째 문장이다.\n")
    assert _LIBRARY_SUBJECTS.search(value).group(1).strip() == "형제, 판타지동화, 아동"


@pytest.mark.asyncio
async def test_only_books_still_holding_the_replaced_text_change():
    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    engine = create_async_engine(url)
    old, newer = "부제\n도서관 주제어: 형제, 아동", "이미 다른 소개로 바뀌었다."
    books = [{"isbn": isbn, "summary": "형과 동생이 다투고 화해하는 이야기를 그린 동화다. " * 2, "subjects": "형제, 아동",
              "replaces_digest": digest(old), "sources": ["https://example.com"], "checked_on": "2026-12-08"}
             for isbn in ("9780306406157", "9780131103627")]
    try:
        async with AsyncSession(engine) as db:
            await db.begin()
            await db.execute(text("""INSERT INTO corpus_use_policy (provider,version,evidence_ref,checked_on,uses,active)
                VALUES (:p,:v,'test',CURRENT_DATE,'{store}',true) ON CONFLICT DO NOTHING"""), {"p": PROVIDER, "v": VERSION})
            for book, value in zip(books, (old, newer)):
                await db.execute(text("""INSERT INTO corpus_field_versions
                    (isbn,field,provider,policy_version,source_ref,checked_on,digest,value)
                    VALUES (:isbn,'contents',:p,:v,'test','2026-12-01',:d,:value)"""),
                    {"isbn": book["isbn"], "p": PROVIDER, "v": VERSION, "d": digest(value), "value": value})
            assert await apply(db, books) == (["9780306406157"], ["9780131103627"])
            assert await apply(db, books) == ([], ["9780131103627"])
            stored = (await db.execute(text("""SELECT value FROM corpus_field_versions
                WHERE isbn = '9780306406157' AND field = 'contents' AND current"""))).scalar_one()
            assert stored == contents(books[0])
            await db.rollback()
    finally:
        await engine.dispose()
