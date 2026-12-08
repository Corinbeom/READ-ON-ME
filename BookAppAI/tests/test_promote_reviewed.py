from copy import deepcopy

import pytest

from app.corpus_policy import EMBEDDING_USES
from app.services.reviewed_corpus import digest
from tools.promote_reviewed import additions, changes, validate


def batch():
    isbn = "9780306406157"
    version = "1,2,3"
    return {
        "base": {"editions": {}}, "release": "new", "additions": {isbn: [version, "tags", "vector"]},
        "fields": [{"isbn": isbn, "id": i, "field": name, "provider": "SELF", "policy_version": "1",
                    "current": False, "value": name, "digest": digest(name)}
                   for i, name in enumerate(("authors", "contents", "title"), start=1)],
        "policies": [{"provider": "SELF", "version": "1", "active": True, "uses": list(EMBEDDING_USES)}],
        "artifacts": [{"isbn": isbn, "input_version": version, "kind": kind, "context_key": ""}
                      for kind in ("tags", "embedding")],
        "runs": [{"release": "new", "run_id": i, "first_match": 13, "any_match": 15, "controls": 2} for i in (1, 2)]
    }


def test_only_new_editions_can_be_promoted():
    assert additions({"a": [1]}, {"a": [1], "b": [2]}) == {"b": [2]}
    for target in ({}, {"a": [2]}):
        with pytest.raises(ValueError):
            additions({"a": [1]}, target)


@pytest.mark.parametrize("table,key,value", [
    ("fields", "id", 2), ("fields", "current", True), ("fields", "value", "changed"),
    ("artifacts", "input_version", "old"), ("policies", "active", False), ("runs", "first_match", 12),
])
def test_altered_bundle_is_rejected(table, key, value):
    bundle = batch()
    validate(bundle)
    changed = deepcopy(bundle)
    changed[table][0][key] = value
    with pytest.raises(ValueError):
        validate(changed)


def replacement():
    """A live edition (fields 1-3) whose summary is replaced by field 7."""
    isbn = "9780306406157"
    bundle = batch()
    bundle.update(
        base={"release": "old", "editions": {isbn: ["1,2,3", "tags", "vector"]}}, additions={},
        replacements={isbn: {"from": 2, "edition": ["1,7,3", "tags2", "vector2"]}},
        fields=[{"isbn": isbn, "id": 7, "field": "contents", "provider": "SELF", "policy_version": "1",
                 "current": False, "value": "새 소개", "digest": digest("새 소개")}],
        artifacts=[{"isbn": isbn, "input_version": "1,7,3", "kind": kind, "context_key": ""}
                   for kind in ("tags", "embedding")],
    )
    return bundle


def test_changes_allows_only_a_new_summary_for_live_editions():
    base = {"a": ["1,2,3", "t", "v"], "b": ["4,5,6", "t", "v"]}
    new, replaced = changes(base, {**base, "a": ["1,9,3", "t2", "v2"], "c": ["7,8,10", "t", "v"]})
    assert new == {"c": ["7,8,10", "t", "v"]}
    assert replaced == {"a": {"from": 2, "edition": ["1,9,3", "t2", "v2"]}}
    for target in ({"a": base["a"]}, {**base, "a": ["9,2,3", "t", "v"]}, {**base, "a": ["1,2,3", "t2", "v"]}):
        with pytest.raises(ValueError):
            changes(base, target)


@pytest.mark.parametrize("change", [
    lambda b: b["fields"][0].update(field="title"),
    lambda b: b["replacements"]["9780306406157"].update({"from": 3}),
    lambda b: b["replacements"]["9780306406157"]["edition"].__setitem__(0, "1,8,3"),
    lambda b: b["artifacts"].pop(),
    lambda b: b["base"]["editions"].clear(),
])
def test_altered_replacement_bundle_is_rejected(change):
    bundle = replacement()
    validate(bundle)
    changed = deepcopy(bundle)
    change(changed)
    with pytest.raises(ValueError):
        validate(changed)


@pytest.mark.asyncio
async def test_activate_and_rollback_swap_the_current_summary(monkeypatch):
    import os
    from sqlalchemy import text
    from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
    import tools.promote_reviewed as promote

    url = os.getenv("REVIEWED_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires a migrated disposable PostgreSQL database")
    engine = create_async_engine(url)
    isbn = "9780306406157"
    try:
        async with AsyncSession(engine) as db:
            await db.begin()
            await db.execute(text("""INSERT INTO corpus_use_policy (provider,version,evidence_ref,checked_on,uses,active)
                VALUES ('SELF','1','test',CURRENT_DATE,:uses,true) ON CONFLICT DO NOTHING"""), {"uses": sorted(EMBEDDING_USES)})
            ids = {}
            for name, current in (("authors", True), ("contents", True), ("title", True), ("contents_new", False)):
                field = name.split("_")[0]
                ids[name] = (await db.execute(text("""INSERT INTO corpus_field_versions
                    (isbn,field,provider,policy_version,source_ref,checked_on,digest,value,current)
                    VALUES (:isbn,:field,'SELF','1','test',CURRENT_DATE,:digest,:value,:current) RETURNING id"""),
                    {"isbn": isbn, "field": field, "digest": digest(name), "value": name, "current": current})).scalar_one()
            old = f"{ids['authors']},{ids['contents']},{ids['title']}"
            new = f"{ids['authors']},{ids['contents_new']},{ids['title']}"
            rows = await promote.rows(db, "SELECT * FROM corpus_field_versions WHERE id=:id", id=ids["contents_new"])
            bundle = {"base": {"release": "old", "editions": {isbn: [old, "t", "v"]}}, "release": "new", "additions": {},
                      "replacements": {isbn: {"from": ids["contents"], "edition": [new, "t", "v"]}}, "fields": rows}

            async def editions(session):
                current = (await session.execute(text("""SELECT string_agg(id::text, ',' ORDER BY field)
                    FROM corpus_field_versions WHERE isbn=:isbn AND current"""), {"isbn": isbn})).scalar_one()
                return {isbn: [current, "t", "v"]}

            async def inventory(session, release):
                return {"release": release, "editions": await editions(session)}

            monkeypatch.setattr(promote, "editions", editions)
            monkeypatch.setattr(promote, "inventory", inventory)
            monkeypatch.setattr(promote, "configured_release", lambda: "new")
            await promote.switch(db, bundle, True)
            assert await editions(db) == {isbn: [new, "t", "v"]}
            await promote.switch(db, bundle, True)
            await promote.switch(db, bundle, False)
            assert await editions(db) == {isbn: [old, "t", "v"]}
            await db.rollback()
    finally:
        await engine.dispose()
