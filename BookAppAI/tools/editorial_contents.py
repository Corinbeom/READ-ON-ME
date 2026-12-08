"""Replace subject-only library contents with Read On Me's own reviewed summaries.

The summaries were written from facts checked on public bookstore and publisher pages (the URLs are kept
in the data file) and never copy their wording. The library subject line stays, because the audience
filter reads it.
"""

import asyncio
from datetime import date
import json
from pathlib import Path
import sys

from sqlalchemy import text

from app import database
from app.services.reviewed_corpus import digest, record_field

ROOT = Path(__file__).resolve().parents[1]
SUMMARIES = ROOT / "evaluation/reviewed/subject-only-summaries.json"
PROVIDER = "READ_ON_ME_EDITORIAL"
VERSION = "2026-11-20"
SOURCE_LINE = "출처: 책 소개는 Read On Me가 서점·출판사 공개 정보로 사실을 확인해 새로 쓴 글. 도서관 주제어는 성남시 판교도서관 장서목록."


def contents(book) -> str:
    return f"{book['summary']}\n도서관 주제어: {book['subjects']}\n\n{SOURCE_LINE}"


async def apply(db, books, path=SUMMARIES):
    """Record each summary whose book still has the subject-only text it was written to replace."""
    current = dict((await db.execute(text("""
        SELECT isbn, digest FROM corpus_field_versions WHERE field = 'contents' AND current AND isbn = ANY(:isbns)
    """), {"isbns": [book["isbn"] for book in books]})).all())
    replaced, skipped = [], []
    for book in books:
        value = contents(book)
        if current.get(book["isbn"]) == digest(value):
            continue
        if current.get(book["isbn"]) != book["replaces_digest"]:
            skipped.append(book["isbn"])
            continue
        await record_field(db, book["isbn"], "contents", value, PROVIDER, VERSION,
                           f"repo:BookAppAI/evaluation/reviewed/{path.name}#{book['isbn']}",
                           date.fromisoformat(book["checked_on"]))
        replaced.append(book["isbn"])
    return replaced, skipped


async def main():
    database.init_db()
    try:
        async with database.async_session() as db, db.begin():
            replaced, skipped = await apply(db, json.loads(SUMMARIES.read_text()))
        sys.stdout.write(json.dumps({"replaced": len(replaced), "skipped": skipped}) + "\n")
    finally:
        await database.engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
