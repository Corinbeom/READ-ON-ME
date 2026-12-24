import pytest

from app.services.book_classifier import BookClassifier
from app.services.gemini_tagger import GeminiTagger
from app.services.intent_classifier import IntentAnalyzer, IntentMetadata
from app.services.keyword_expander import KeywordExpander
from app.services.prompt_templates import PromptTemplateBuilder


@pytest.mark.asyncio
@pytest.mark.parametrize(("query", "form"), [
    ("아이가 화가 나서 울 때 서로 말이 안 통해요. 실제 부모와 아이의 대화 예시가 많은 책 있을까요?", "PRACTICAL"),
    ("직장에서 쓸 수 있는 대화의 사례를 담은 책을 찾습니다.", "PRACTICAL"),
    ("부모와 아이의 대화 장면이 많은 책", "ANY"),
    ("아이와 산수화를 보면서 이야기하고 싶어요", "ANY"),
    ("친구와 함께 그림책을 읽고 이야기를 나누고 싶어요", "ANY"),
    ("실화를 읽고 독서 모임에서 이야기해 보고 싶어요", "STORY"),
    ("서점 주인의 이야기를 읽고 모임에서 이야기하고 싶어요", "ANY"),
    ("가족의 대화 예시를 독서 모임에서 나눌 수 있는 소설", "STORY"),
    ("매일 쓰는 우리말의 유래를 이야기처럼 읽을 수 있는 책이 있을까요?", "ANY"),
    ("아버지가 살아온 이야기를 같이 책으로 남기고 싶어요. 처음으로 자기 삶을 글로 쓰는 데 도움이 될 책 있나요?", "ANY"),
    ("새로운 나라에서 언어를 배우며 살아가는 이웃의 이야기가 궁금해요.", "ANY"),
    ("월급을 받기 시작한 사회초년생이 예산과 저축을 배우기 좋은 책", "PRACTICAL"),
    ("상실을 겪은 뒤 일상을 회복해 가는 이야기가 읽고 싶어", "ANY"),
    ("도시에 사는 동물이 환경에 맞춰 달라지는 이야기를 읽고 싶어요.", "ANY"),
    ("블랙홀이랑 시간이 느리게 가는 이야기가 궁금해", "ANY"),
    ("판타지 소설 중에서 청소년 주인공이 성장하는 이야기를 추천해줘", "STORY"),
])
async def test_conversation_examples_and_narrative_requests(query, form):
    assert (await IntentAnalyzer().analyze(query)).requested_form == form


@pytest.mark.asyncio
async def test_intent_analyzer_detects_domain_and_purpose():
    analyzer = IntentAnalyzer()
    intent = await analyzer.analyze("창업 관련 입문 책 추천해줘")

    assert intent.domain == "비즈니스"
    assert intent.purpose == "입문"
    assert intent.query_type == "general"


@pytest.mark.asyncio
async def test_intent_analyzer_detects_author_queries():
    analyzer = IntentAnalyzer()
    intent = await analyzer.analyze("김영하 작가의 책을 더 추천해줘")

    assert intent.query_type == "author"
    assert intent.focus_author == "김영하"


@pytest.mark.asyncio
async def test_keyword_expander_returns_synonyms():
    analyzer = IntentAnalyzer()
    intent = await analyzer.analyze("창업 입문서가 필요해")
    expander = KeywordExpander()

    keywords = await expander.expand(intent)

    assert "비즈니스" in keywords
    assert "스타트업" in keywords  # synonym from mapping


@pytest.mark.asyncio
async def test_self_help_request_keeps_domain_keywords_for_hybrid_search():
    intent = await IntentAnalyzer().analyze("동기부여를 얻을 수 있는 자기계발책을 추천해줘")
    keywords = await KeywordExpander().expand(intent)

    assert intent.domain == "자기계발"
    assert "자기계발" in keywords
    assert "동기부여" in keywords


@pytest.mark.asyncio
async def test_healing_novel_keeps_novel_genre_in_embedding_prompt():
    query = "힐링되는 소설을 추천해줘"
    intent = await IntentAnalyzer().analyze(query)
    prompt = PromptTemplateBuilder().build(intent, query)

    assert intent.domain is None
    assert intent.genre == "소설"
    assert intent.tone == "힐링"
    assert intent.query_type == "mood"
    assert "장르: 소설" in prompt
    assert "에세이" not in prompt


@pytest.mark.asyncio
async def test_keyword_expansion_keeps_priority_and_order():
    intent = IntentMetadata(raw_query="힐링되는 소설", genre="소설", tone="힐링")
    expander = KeywordExpander()

    first = await expander.expand(intent)
    second = await expander.expand(intent)

    assert first == second
    assert first[:5] == ["소설", "novel", "fiction", "힐링", "잔잔한"]


@pytest.mark.asyncio
async def test_intent_analyzer_detects_custom_genre():
    analyzer = IntentAnalyzer()
    intent = await analyzer.analyze("정치 소설 관련 책을 추천해줘")

    assert intent.genre == "정치 소설"
    assert "정치 소설" in intent.keywords


@pytest.mark.asyncio
async def test_mood_query_does_not_trigger_author_intent():
    analyzer = IntentAnalyzer()
    intent = await analyzer.analyze("어두운 분위기의 책을 추천해줘")

    assert intent.query_type == "mood"
    assert intent.focus_author is None
    assert intent.tone == "어두운"
    assert "어두운 분위기" in PromptTemplateBuilder().build(intent, intent.raw_query)


def test_prompt_builder_domain_template_includes_constraints():
    builder = PromptTemplateBuilder()
    intent = IntentMetadata(
        raw_query="창업 입문자를 위한 책",
        domain="비즈니스",
        purpose="입문",
        constraints=["최근", "한국"],
    )

    prompt = builder.build(intent, intent.raw_query)

    assert "비즈니스" in prompt
    assert "입문" in prompt
    assert "제약: 최근, 한국" in prompt
    assert "창업 입문자를 위한 책" in prompt


def test_domain_prompt_keeps_motivation_request():
    query = "동기부여를 얻을 수 있는 자기계발책을 추천해줘"
    intent = IntentMetadata(raw_query=query, domain="자기계발")
    assert query in PromptTemplateBuilder().build(intent, query)


def test_exact_author_prompt_does_not_request_other_authors():
    intent = IntentMetadata(raw_query="김영하 작가의 소설", query_type="author", focus_author="김영하")
    prompt = PromptTemplateBuilder().build(intent, intent.raw_query)
    assert "직접 집필" in prompt
    assert "다른 작가의 책은 제외" in prompt


@pytest.mark.asyncio
async def test_book_classifier_returns_primary_keyword_and_tags():
    # 테스트에서는 외부 LLM(Gemini) 호출을 막아 재현성을 확보합니다.
    classifier = BookClassifier(llm_tagger=GeminiTagger(api_key=""))

    result = await classifier.classify(
        title="유난한 도전",
        contents="토스의 창업과 스타트업 여정을 다룬 이야기",
        authors="토스팀",
    )

    assert isinstance(result.primary_keyword, str) and result.primary_keyword
    assert isinstance(result.tags, list) and result.tags
    assert isinstance(result.used_llm, bool)
