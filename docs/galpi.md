# 갈피 추천 동작과 코퍼스 관리

갈피는 Read On Me의 AI 사서예요. 이 문서는 갈피가 책을 고르는 방식, 점검 배포, 추천 목록(코퍼스)을 관리하는 명령을 모아 둔 운영 문서예요.

> 2026-11 작업 기록을 README에서 옮긴 문서예요. 세부 수치·동작은 코드가 기준이고, 다르면 코드를 따르고 이 문서를 고쳐 주세요.

## 현재 구성 (2026-12)

- **두 가지 고르기:** 서재의 ‘읽고 싶은 책’에서 고르는 *내 목록에서 고르기*(`MY_LIST`)와, 사람이 검수한 *추천 목록에서 고르기*(`CORPUS`). 검수 목록은 판본(`GALPI_REVIEWED_RELEASE`)으로 고정해 배포하며 절차는 [코퍼스 전환](../deploy/CORPUS_TRANSITION.md)에 있어요.
- **모델:** 임베딩은 Gemini. 재정렬은 `ANTHROPIC_API_KEY`가 있으면 Claude Sonnet 5.6이 먼저 맡고, 실패하면 Gemini가 이어받아요. Gemini 재정렬이 429·5xx·시간 초과로 실패하면 `GROQ_API_KEY`가 있을 때만 Groq으로 한 번 넘기고, 모두 실패하면 규칙 기반 대체 결과를 써요.
- **임베딩 제공자:** 로컬 기본값은 `EMBEDDING_PROVIDER=local`(SentenceTransformer), 운영은 `gemini`.
- **동시 처리:** Spring이 작업을 PostgreSQL(`ai_search_jobs`)에 저장하고 `ai.search.max-concurrent`(기본 2, 운영 1)만큼만 FastAPI로 넘겨요. 결과는 24시간 뒤 삭제돼요.

## 점검 배포


배포 시 이전 AI 워커와 실행 중인 백필 프로세스를 먼저 종료한 뒤 AI 서버와 Spring을 교체합니다. 기존 프로세스에 이미 전달된 요청에는 새 코드가 적용되지 않습니다. `GET /api/ai/availability`의 `data`가 `false`인지 확인합니다.


## 검색 동작

- 임베딩 제공자는 `EMBEDDING_PROVIDER=local`(기본값) 또는 `gemini`로 선택합니다. Gemini 모드는 로컬 SentenceTransformer를 메모리에 올리지 않으며, 서버 재시작 후 적용됩니다. 기존 코퍼스가 있는 DB에서는 [임베딩 전환 절차](environment-variables.md#gemini-임베딩-전환)를 먼저 완료해야 합니다.
- AI 검색은 한 Spring 인스턴스에서 실행 2건과 대기 10건으로 제한합니다. 대기열이 가득 차면 `503`과 `Retry-After: 5`를 반환합니다. 재시작 시 대기 작업은 재개하고 실행 중이던 작업은 실패로 표시합니다.
- 앱은 AI 검색 화면이 열려 있는 동안 작업 상태를 3초마다 확인하고, 화면을 다시 열면 저장된 작업 ID로 최근 24시간 작업을 복원합니다. 접수 요청의 `Idempotency-Key`를 재사용하면 중복 작업을 만들지 않습니다. 후보 비교는 기존 추천 이유와 책 소개의 근거를 보여주며 별도 AI 비교 호출은 하지 않습니다.
- AI 검색은 규칙 기반 의도 분석 뒤 벡터 30건과 키워드 20건을 합치고, 세부 장르를 명시한 경우 제목이 일치하는 후보를 최대 20건 더 확인합니다. 주제·장르의 근거를 제목과 책 소개에서 검증하고 장르 해설서·학습 자료·여러 권 묶음 세트를 제외하므로 결과가 5권보다 적을 수 있습니다. `GROQ_API_KEY`가 있으면 Gemini 재정렬의 429·5xx·타임아웃 시 Groq으로 한 번 전환하고, 두 모델 모두 실패하면 규칙 기반 결과를 사용합니다. Groq의 추천 이유도 기존 근거 검증을 통과한 경우에만 표시합니다. Gemini 임베딩 실패는 Groq 재정렬로 복구되지 않습니다. 이야기형 요청의 대체 결과는 서사 근거가 있는 후보를 사용하고, 명시한 세부 장르에서는 장르·소설 근거가 검증된 후보도 사용할 수 있습니다. 명시한 저자는 정확히 일치하는 책으로 제한합니다. 저자 작품과 비슷한 책 요청은 코퍼스의 해당 저자 작품을 기준으로 다른 저자의 책을 찾습니다. 이 요청의 대체 결과는 작가와 무관하게 기준 작품과 공통 주제 2개 이상 및 작품 근거가 확인된 책만 사용합니다. 기준 작품이 없으면 빈 결과를 반환합니다.
- 이야기·분위기를 원하는 질문에서는 책 소개에 드러난 실용서 신호를 확인해 명확한 가이드만 제외합니다. 형식이 불분명한 책은 후보에 남깁니다. 상위 후보 10권의 책 중심 소개를 Gemini에 전달하고 재정렬을 최대 1회 호출합니다. 추천 이유는 모델이 인용한 문구가 전달한 소개에 실제로 있는 경우에만 표시합니다. 모델이 적합한 후보가 없다고 판단하면 빈 결과를 반환합니다. 호출 또는 응답 검증이 실패하면 이야기형 요청은 서사 근거 또는 명시한 세부 장르의 검증된 근거가 있는 후보만, 다른 요청은 기존 순서의 후보를 최대 5권까지 이유 없이 반환하고 `ranking_status=FALLBACK`을 표시합니다. 일반 소설 요청에서는 학교용 선집을 단행본보다 뒤에 배치하며, 대체 결과에서는 학교용 선집을 제외합니다. 청소년 독자·선집·특정 선집 제목을 명시한 요청에는 포함할 수 있습니다. 앱은 대체 결과에 추천 이유가 없음을 안내하고 책 상세의 소개를 확인하도록 돕습니다. 검색 작업은 `MODEL`, `FALLBACK`, `NO_MATCH`, `DEGRADED_EMPTY`를 별도 저장합니다. 마지막 상태는 Gemini 장애 중 검증된 대체 결과도 없음을 뜻하며, 앱은 같은 조건 재시도를 안내합니다. 429 뒤에는 60초, 연속 503·시간 초과 두 번 뒤에는 30초간 Gemini 호출을 잠시 멈춥니다.
- 로컬 SentenceTransformer 추론은 단일 작업자로 직렬화합니다. Gemini 임베딩은 쿼리·문서 작업 유형과 별도 벡터 열을 사용하고, 실패 시 AI 검색은 `503`을 반환합니다. 코퍼스 수집은 PostgreSQL 작업 큐에서 한 번에 한 후보씩 처리합니다. 일반 일시 오류는 최대 3회, API 호출 제한은 긴 간격으로 계속 재시도하며 Gemini 쿨다운 중에는 새 작업을 처리하지 않습니다. 기존 `book_tagging_jobs` 재태깅 워커는 별도로 동작합니다. Spring 시작 시 코퍼스를 자동 수집하지 않으며, 사용자가 서재에 새 책을 저장하면 AI 수집 작업에 접수합니다. 수집 품질 검사 결과와 관계없이 서재 저장은 유지됩니다.
- `BookAppAI/evaluation/golden_queries.json`의 40개 질의는 의도 분석 회귀 테스트에 쓰입니다. `quality_cases.json`은 알려진 오추천 사례와 실용서·저자 유사성 대조 질의를 담습니다. 평가 스크립트는 금지 제목, 이야기형 질문의 실용서 혼입, 추천 이유 근거 여부를 기록합니다. `grounded_reason`이 `null`이면 추천 이유가 없고 `false`이면 이유가 있지만 근거를 확인하지 못한 것입니다. 실제 관련성 점수는 결과의 **각 책**에 있는 `human_relevance_1_to_5`에 직접 기록합니다. 결과 파일의 `contents_excerpt`와 추천 이유를 함께 보고 판단하세요.

## 코퍼스·도구 명령

- 데이터 빌드: `POST /api/books/fetch-and-filter`에 `{"keywords":["문학"]}` 전달 → `202`와 `run_id` 반환. 소량 검증에는 `{"keywords":["에세이"],"max_pages_per_term":1,"max_new_books":5}`를 사용합니다. 두 제한값은 선택 사항이며 각각 카카오 검색어(프록시 검색어 포함)별 최대 1–5페이지(기본 5), 새로 접수할 책 최대 1–20권(기본 제한 없음)입니다. 이 상한은 추천 품질을 보장하지 않으며 카카오 결과의 앞부분만 검사합니다. 진행 상태는 `GET /api/books/ingestion-runs/{run_id}`로 확인합니다. 동시에 다른 배치를 요청하면 `409`와 실행 중인 ID를 반환합니다. 배치의 `DONE`은 카카오 후보 탐색 종료를 뜻하며, 개별 책의 처리는 응답의 `candidate_counts`로 확인합니다. 같은 ISBN도 새 배치에서는 새 키워드 기준으로 재평가할 수 있습니다. 동일 배치 작업 또는 서재 작업에 더 긴 실제 소개가 다시 들어오면 `PENDING`/`RETRY` 페이로드를 갱신하거나 `HOLD`를 재접수합니다.
- 단일 도서 접수: `POST /api/books/embed-single` → `202`와 `job_id` 반환. `GET /api/books/ingestion-jobs/{job_id}`에서 `INDEXED`, `REJECTED`, `HOLD`, `FAILED` 등 최종 상태를 확인합니다. `202`는 코퍼스 반영 완료를 뜻하지 않습니다. 같은 ISBN이라도 카카오 배치와 사용자 서재의 검수 작업은 별도로 기록하며, 서재 도서에는 배치 검색어의 주제 유사도 필터를 적용하지 않습니다.
- 짧은 소개 보강: AI 워커에 `LIBRARY_BIGDATA_API_KEY`를 설정하면 `SHORT_DESCRIPTION` 후보만 도서관 정보나루에서 ISBN 상세 조회합니다. 응답 ISBN이 일치하고 실제 소개가 30자 이상일 때만 처리하며, 조회 실패나 소개 부족은 `HOLD`로 남깁니다. 기존 보류 작업은 `cd BookAppAI && python -m tools.enrich_hold --job-id <ID>`로 미리 보고, 같은 명령에 `--apply`를 붙여 한 건씩 재접수합니다. 재접수 후 `GET /api/books/ingestion-jobs/{id}`에서 최종 상태를 확인합니다.
- 한국소설 근거: 같은 정보나루 키가 있으면 새로 편입하는 이야기형 책의 ISBN 상세 KDC 번호를 별도로 저장합니다. `813` 계열은 한국소설 근거로, 다른 `8xx` 문학 번호는 반대 근거로 사용합니다. 조회 결과가 없을 때는 기존 태그·소개 판단을 유지합니다. 기존 코퍼스는 `cd BookAppAI && python -m tools.backfill_korean_fiction_kdc`로 대상을 확인하고 `--apply`로 ISBN별 분류번호를 채웁니다. 이 작업은 임베딩 API를 호출하지 않습니다.
- 기존 코퍼스 점검: `python -m tools.audit_corpus --limit 1000 --output /tmp/corpus-audit.jsonl`로 변경 없이 보고서를 생성합니다. 검토한 명확한 교재·세트·`977` 정기간행물만 `--apply-ids 12,34`처럼 한 번에 최대 20권씩 제외할 수 있습니다.
- AI 검색: `POST /api/ai/search` (`X-Internal-Token` 필요, 개발 환경에서는 로컬 요청 허용). 본문은 책 배열이며 `X-Search-Outcome`, `X-Search-Reason`, `X-Search-Basis` 헤더로 결과 상태를 전달합니다.
- DB 스키마: FastAPI 시작 시 Alembic이 마이그레이션을 적용합니다. 첫 실행에는 DB DDL 권한이 필요합니다.
- 재태깅 대상 미리 보기: `python -m tools.queue_retag --limit 20` (`--apply`를 붙이면 큐에 등록)
- 실패한 태깅 작업 재등록: API 키/오류를 해결하고 AI 서버를 재시작한 뒤 `python -m tools.queue_retag --retry-failed --limit 20`으로 확인하고 `--apply`를 붙입니다.
- 검색 품질 샘플: `python -m tools.evaluate_search --url http://127.0.0.1:8000 --limit 5` (결과는 `/tmp/readonme-search-evaluation.json`). 요청 사이 기본 간격은 6초이며 결과에 요청 ID와 응답 시간이 기록됩니다. 알려진 오추천 사례는 `--cases evaluation/quality_cases.json --limit 5`로 확인합니다.
- 관리자 ISBN 편입: AI 워커 환경에 `LIBRARY_BIGDATA_API_KEY`를 설정한 뒤 `python -m tools.curated_corpus discover --kdc 8 --start-date 2026-01-01 --end-date 2026-10-31 --pages 1 3 5`로 정보나루 인기대출 후보를 조회하거나, `--library-keyword 한국소설 --pages 1 3`으로 도서 검색 후보를 조회합니다. 출처 URL과 ISBN을 적은 수동 목록은 `--isbn-file /tmp/candidates.json`으로 검증할 수 있습니다. 검토 결과는 `/tmp/readonme-curated-candidates.json`에 저장됩니다. `python -m tools.curated_corpus queue --manifest /tmp/readonme-curated-candidates.json --isbns <ISBN>`으로 미리 보고, 같은 명령에 `--apply`를 붙여 선택한 책만 검수 큐에 접수합니다. 짧지만 책 중심인 정보나루 소개를 사용하려면 해당 ISBN을 `--naru-isbns <ISBN>`에 지정합니다. AI 분류가 유효하면 작업은 `REVIEW_PENDING`이 되며 아직 검색 코퍼스에 들어가지 않습니다. `python -m tools.curated_corpus review --job-id <ID>`로 출처·소개·제안 태그를 확인한 뒤 `--decision approve --apply`로 승인하거나 `--decision hold --note '보류 이유' --apply`로 보류합니다. 태그를 교정해 승인하려면 `--decision approve --keyword SF --tags SF,소설,과학소설 --note '교정 근거' --apply`처럼 키워드·태그·근거를 함께 지정합니다. 승인은 임베딩을 생성하고 `ACTIVE`로 편입합니다. `QUEUED`와 `REVIEW_PENDING`은 편입 완료가 아닙니다.
- 추천: `GET /recommendations/{userId}`

## 평가 기록

실험·평가 기록 목록은 [BookAppAI/evaluation/README.md](../BookAppAI/evaluation/README.md)에 있어요.
