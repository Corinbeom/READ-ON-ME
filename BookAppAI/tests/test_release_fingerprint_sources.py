"""갈피 릴리스 지문에 들어가는 소스 파일을 고정한다.

reviewed_release._fingerprint는 아래 파일의 바이트를 해시에 넣는다. 하나라도 바뀌면 운영의
GALPI_REVIEWED_RELEASE와 어긋나 AI가 점검 상태(503)로 뜨고 배포가 실패한다(2026-12-02, 2026-12-07 장애).
이 파일들을 바꿔야 한다면 새 검수 릴리스를 만들어 운영 .env 교체와 함께 배포하고(deploy/CORPUS_TRANSITION.md),
그때 아래 해시도 함께 갱신한다. 운영과 무관한 코드는 이 파일들 밖(예: services/list_pick.py)에 둔다.
"""
import hashlib
import inspect
from pathlib import Path

from app.services import reviewed_release

PINNED = {
    "corpus_policy.py": "0f59f34647cd913a6bbbaab3868374d00fc6254e10f36e1ae929f41ddc7cf43a",
    "services/reviewed_corpus.py": "252c17ea66f6a393c098b938efe3212cdcb216eef2a8468507aaf98c42116990",
    "services/reranker.py": "e79af6cf91a1be2a1c5b424dd88a829e6e9b1d5ae1aa82ddd6680d6ecd5ead0b",
    "services/intent_classifier.py": "98fe47f86deefe16526f90780ebf6639a2cdb89f9bf906bf2eaa85fa99f8873e",
    "services/reference_search.py": "381f7e8a6b0269f887492f184cac35aa3659a0af38d807546107d1dd281e5ff8",
    "services/reviewed_release.py": "2a76f36dec64572a9ef79bcd173e6c0214ee426d3c04ceab667ed6e6c7ffd6ed",
}
ROOT = Path(__file__).resolve().parents[1] / "app"


def test_the_pinned_list_matches_what_the_fingerprint_reads():
    source = inspect.getsource(reviewed_release._fingerprint)
    for path in PINNED:
        assert f'"{path}"' in source
    assert source.count('.py"') == len(PINNED)


def test_fingerprinted_sources_are_unchanged():
    changed = [path for path, expected in PINNED.items()
               if hashlib.sha256((ROOT / path).read_bytes()).hexdigest() != expected]
    assert not changed, (
        f"갈피 릴리스 지문 파일이 바뀌었습니다: {changed}. 그대로 배포하면 운영 갈피가 점검 상태가 됩니다. "
        "변경을 지문 밖 파일로 옮기거나, 새 검수 릴리스와 함께 배포하고 PINNED를 갱신하세요."
    )
