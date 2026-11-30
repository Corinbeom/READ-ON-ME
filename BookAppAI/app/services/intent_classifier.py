import re
import logging
from dataclasses import dataclass, field
from typing import Any, Callable, Coroutine, List, Optional

logger = logging.getLogger(__name__)


# Type alias for pluggable async LLM hooks. The callable receives the raw query
# and already parsed metadata, and returns a metadata dict to merge.
LLMCallback = Callable[[str, dict], Coroutine[Any, Any, dict]]


@dataclass
class IntentMetadata:
    """Structured representation of a user's natural-language query."""

    raw_query: str
    domain: Optional[str] = None
    genre: Optional[str] = None
    purpose: Optional[str] = None
    tone: Optional[str] = None
    query_type: str = "general"
    requested_form: str = "ANY"
    focus_author: Optional[str] = None
    reference_author: Optional[str] = None
    constraints: List[str] = field(default_factory=list)
    keywords: List[str] = field(default_factory=list)

    def merge(self, other: dict) -> None:
        """Merge data coming from an LLM callback into this metadata."""
        for key, value in other.items():
            if not hasattr(self, key):
                continue
            if isinstance(value, list):
                current = getattr(self, key) or []
                combined = list(dict.fromkeys([*current, *value]))
                setattr(self, key, combined)
            elif value:
                setattr(self, key, value)


AUTHOR_PATTERN = re.compile(r"([\w\s·가-힣]+?)\s*(?:작가)?\s*의\s*(?:책|작품|소설)")
REFERENCE_AUTHOR_PATTERN = re.compile(r"([가-힣A-Za-z·]+(?:\s+[가-힣A-Za-z·]+){0,2})\s*작가가\s*쓴\s*책")
AUTHOR_KEYWORDS = ["작가", "저자", "필명"]
AUTHOR_INVALID_TOKENS = {"분위기", "느낌", "감성", "무드", "주제", "테마", "내용", "비슷", "같은", "유사"}

DOMAIN_KEYWORDS = {
    "자기계발": "자기계발",
    "자기개발": "자기계발",
    "창업": "비즈니스",
    "스타트업": "비즈니스",
    "기업": "비즈니스",
    "비즈니스": "비즈니스",
    "재테크": "금융",
    "투자": "금융",
    "주식": "금융",
    "경제": "금융",
    "정치": "정치",
    "회고": "에세이",
    "심리": "심리",
    "철학": "철학",
}

GENRE_KEYWORDS = {
    "sf": "SF",
    "공상 과학": "SF",
    "판타지": "판타지",
    "로맨스": "로맨스",
    "스릴러": "스릴러",
    "추리": "미스터리",
    "에세이": "에세이",
    "논픽션": "논픽션",
    "소설": "소설",
    "정치 소설": "정치 소설",
    "디스토피아": "디스토피아",
    "dystopia": "디스토피아",
}

TONE_KEYWORDS = {
    "힐링": "힐링",
    "감성": "감성",
    "따뜻": "힐링",
    "잔잔": "힐링",
    "어두": "어두운",
    "암울": "어두운",
    "음울": "어두운",
    "몰입": "몰입감",
    "긴장": "스릴",
}

PURPOSE_KEYWORDS = {
    "입문": "입문",
    "초보": "입문",
    "기초": "입문",
    "심화": "심화",
    "전문": "전문",
    "실전": "실전",
    "준비": "대비",
}

QUERY_TYPE_KEYWORDS = {
    "author": AUTHOR_KEYWORDS,
    "similar": ["같은", "비슷한"],
    "mood": ["분위기", "느낌", "감성", "무드", "힐링"],
    "domain": ["관련", "분야", "도메인"],
}

PRACTICAL_FORM_TERMS = ("방법", "가이드", "실전", "입문", "기초", "배우", "공부", "대화법", "비법", "노하우")
STORY_FORM_TERMS = ("이야기", "스토리", "서사", "동화", "소설", "회고록", "실화")
# In a reader's discussion request, 이야기 describes an activity, not the book's form.
READER_DISCUSSION = re.compile(r"이야기(?:를)?\s*(?:하고|해\s*보고|나누고)\s*싶")
# A simile ("이야기처럼 읽을") or a story the reader writes down is not a request for fiction.
NOT_STORY_FORM = re.compile(
    r"이야기\s*(?:처럼|같이)|이야기(?:를)?\s*(?:같이\s*|함께\s*)?(?:책으로\s*|글로\s*)?(?:남기|쓰|써|기록)"
)
# "배우며 살아가는 이웃" describes someone else's life, not what the reader wants to learn.
NOT_PRACTICAL_FORM = re.compile(r"배우(?:며|면서)\s*(?:살|사는|지내|자라|성장)")
CONVERSATION_EXAMPLES = re.compile(r"(?<![가-힣])대화(?:의)?\s*(?:예시|사례)")

CONSTRAINT_KEYWORDS = ["최근", "신간", "짧은", "두꺼운", "한국", "번역", "입문", "심화"]

ADDITIONAL_KEYWORD_MAP = {
    "디스토피아": "디스토피아",
    "디스토피아적": "디스토피아",
    "디스토피아적인": "디스토피아",
    "dystopia": "디스토피아",
}


class IntentAnalyzer:
    """
    Multi-layer intent detector. Uses lightweight heuristics now, but exposes
    a pluggable LLM callback for downstream upgrades.
    """

    def __init__(self, llm_callback: Optional[LLMCallback] = None):
        self.llm_callback = llm_callback

    async def analyze(self, query: str) -> IntentMetadata:
        normalized = query.strip()
        metadata = self._rule_based_parse(normalized)

        if self.llm_callback:
            try:
                llm_result = await self.llm_callback(query, metadata.__dict__)
                if isinstance(llm_result, dict):
                    metadata.merge(llm_result)
            except Exception as exc:  # pragma: no cover - defensive
                logger.warning("Intent analyzer LLM fallback error=%s", type(exc).__name__)

        return metadata

    def _rule_based_parse(self, query: str) -> IntentMetadata:
        lower = query.lower()
        domain = self._match_keyword(lower, DOMAIN_KEYWORDS)
        genre = self._match_keyword(lower, GENRE_KEYWORDS) or self._extract_custom_genre(lower)
        tone = self._match_keyword(lower, TONE_KEYWORDS)
        purpose = self._match_keyword(lower, PURPOSE_KEYWORDS)

        constraints = [kw for kw in CONSTRAINT_KEYWORDS if kw in query]
        focus_author = self._extract_author(query)
        is_similarity_request = any(token in query for token in ("유사", "비슷", "같은"))
        reference_match = REFERENCE_AUTHOR_PATTERN.search(query)
        reference_author = (reference_match.group(1).strip() if reference_match else focus_author) if is_similarity_request else None

        # similar/mood 키워드가 있으면 author보다 우선 (ex. "인간 실격이랑 비슷한 책")
        query_type = "general"
        if reference_author:
            query_type = "author_similar"
        elif any(token in query for token in QUERY_TYPE_KEYWORDS["similar"]):
            query_type = "similar"
        elif any(token in query for token in QUERY_TYPE_KEYWORDS["mood"]):
            query_type = "mood"
        elif focus_author:
            query_type = "author"

        form_query = NOT_STORY_FORM.sub("", READER_DISCUSSION.sub("", lower))
        practical_query = NOT_PRACTICAL_FORM.sub("", lower)
        if any(term in practical_query for term in PRACTICAL_FORM_TERMS):
            requested_form = "PRACTICAL"
        elif any(term in form_query for term in STORY_FORM_TERMS) or (
            query_type in {"mood", "author_similar"} and not genre
            and any(term in lower for term in QUERY_TYPE_KEYWORDS["mood"])
        ):
            requested_form = "STORY"
        elif CONVERSATION_EXAMPLES.search(lower):
            requested_form = "PRACTICAL"
        else:
            requested_form = "ANY"

        keywords = []
        if domain:
            keywords.append(domain)
        if genre:
            keywords.append(genre)
        if purpose:
            keywords.append(purpose)
        keywords = list(dict.fromkeys(keywords))

        additional_keywords = self._extract_additional_keywords(lower)
        for keyword in additional_keywords:
            if keyword not in keywords:
                keywords.append(keyword)

        return IntentMetadata(
            raw_query=query,
            domain=domain,
            genre=genre,
            tone=tone,
            purpose=purpose,
            query_type=query_type,
            requested_form=requested_form,
            focus_author=focus_author,
            reference_author=reference_author,
            constraints=constraints,
            keywords=keywords,
        )

    def _match_keyword(self, text: str, mapping: dict) -> Optional[str]:
        for needle in sorted(mapping.keys(), key=len, reverse=True):
            label = mapping[needle]
            if needle.lower() in text:
                return label
        return None

    def _extract_custom_genre(self, text: str) -> Optional[str]:
        # Capture patterns like "정치 소설", "역사 소설" 등
        if "소설" in text:
            before, _, _ = text.partition("소설")
            tokens = before.strip().split()
            if tokens:
                candidate = tokens[-1]
                if candidate and candidate not in {"관련", "같은"}:
                    return f"{candidate} 소설"
        return None

    def _extract_author(self, query: str) -> Optional[str]:
        match = AUTHOR_PATTERN.search(query)
        if match:
            candidate = match.group(1).strip()
            if any(token in candidate for token in AUTHOR_INVALID_TOKENS):
                return None
            return candidate
        return None

    def _extract_additional_keywords(self, text: str) -> List[str]:
        matches: List[str] = []
        for variant, canonical in ADDITIONAL_KEYWORD_MAP.items():
            if variant in text:
                matches.append(canonical)
        return matches
