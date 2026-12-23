## READ-ON-ME 환경변수 가이드 (docker-compose 기준)

이 문서는 `docker-compose.yml`로 전체 스택(Postgres+pgvector, Redis, Spring Boot, FastAPI)을 실행하기 위해 필요한 환경변수를 정리합니다.

### 필수

- **KAKAO_API_KEY**: 카카오 도서 검색 API 키 (Spring/AI 모두 사용)
- **GEMINI_API_KEY**: Gemini 태깅/분류용 키 (AI 사용)
- **INTERNAL_API_TOKEN**: Spring ↔ AI 내부 통신용 토큰. Spring의 `/api/library/all`과 FastAPI의 검색·데이터 구축·독서 태그·협업 추천 API에 동일하게 설정합니다.

Gemini 태깅과 검색 재정렬의 기본 모델은 `gemini-3.5-flash-lite`입니다. 필요하면 AI 서비스의 `GEMINI_FAST_MODEL`, `GEMINI_DETAILED_MODEL`, `GEMINI_CLASSIFIER_MODEL`로 각각 변경할 수 있습니다. 모델을 바꾼 뒤에는 AI 서버를 재시작해야 합니다.

`ANTHROPIC_API_KEY`는 선택 설정입니다. 설정하면 추천 후보 재정렬을 Claude에 먼저 맡기고, 실패하면 Gemini, Groq 순서로 넘깁니다. 없으면 Gemini가 1순위입니다. 기본 모델은 `claude-sonnet-5-6`(`CLAUDE_RERANK_MODEL`)이고, 전체 대기 시간은 `CLAUDE_RERANK_TIMEOUT_SECONDS` 기본 10초입니다. 429는 1~5분, 연속된 5xx·시간 초과·잘못된 응답은 30초 쉬고, 키 만료나 크레딧 소진 같은 그 밖의 4xx는 한 시간 뒤 다시 시도합니다. Claude가 정상적으로 빈 결과를 반환하면 다른 모델로 넘기지 않습니다. 모델 이름과 `reranker.py`는 갈피 판본 지문에 들어가므로, 바꾸면 고정 질문 평가를 다시 통과한 새 판본과 함께 배포해야 합니다.

`GROQ_API_KEY`는 선택 설정입니다. 설정하면 Gemini 추천 후보 재정렬이 429, 5xx, 연결 오류 또는 타임아웃으로 실패하거나 재정렬 쿨다운 중일 때 Groq을 한 번 호출합니다. 기본 모델은 `openai/gpt-oss-120b`이며 `GROQ_RERANK_MODEL`로 변경할 수 있지만 엄격한 JSON 스키마 출력 지원 모델이어야 합니다. `GROQ_RERANK_TIMEOUT_SECONDS` 기본값은 8초입니다. Groq 응답에도 ISBN·도서 소개 인용 검증을 적용하며, Groq도 실패하면 기존 규칙 기반 결과를 반환합니다. 두 제공자의 쿨다운은 별도이고 Groq 429 응답의 `Retry-After`는 최대 5분까지 반영합니다. Groq 인증·요청 형식 오류는 서버 재시작 전까지 다시 호출하지 않습니다. 성공 호출의 입력·출력 토큰 수는 모델별로 로그에 남깁니다. Groq 키가 없으면 호출하지 않습니다. Gemini가 정상적으로 빈 결과를 반환하거나 잘못된 요청(400)을 반환한 경우에는 Groq으로 전환하지 않습니다. Gemini 임베딩 오류는 재정렬 전에 발생하므로 이 설정으로 복구되지 않습니다.

임베딩 제공자는 AI 서비스의 `EMBEDDING_PROVIDER`로 선택합니다. 기본값 `local`은 기존 SentenceTransformer와 `embedding` 열을 사용합니다. `gemini`는 `gemini-embedding-001`의 768차원 벡터를 `gemini_embedding` 열에 저장하고 검색합니다. `GEMINI_EMBEDDING_TIMEOUT_SECONDS`의 기본값은 5초입니다. Gemini 모드에서 임베딩 요청이 실패하면 검색은 `503`을 반환하고 도서 편입 작업은 기존 재시도 정책을 따릅니다. Docker 빌드 인자에도 같은 제공자를 전달하므로 Gemini 모드의 이미지에는 로컬 모델 패키지를 설치하지 않습니다. 제공자를 바꿀 때는 이미지를 다시 빌드해야 합니다.

AI 코퍼스 수집의 `CORPUS_SIMILARITY_THRESHOLD` 기본값은 `0.45`입니다. 카카오 키워드 후보가 주제 프롬프트와 이 값보다 낮은 유사도를 보이면 Gemini 분류 전에 제외합니다. 사용자 서재에서 추가한 책에는 이 키워드 필터를 적용하지 않습니다. 데이터 수집은 서버 시작 시 자동 실행되지 않으며 내부 토큰으로 보호된 `POST /api/books/fetch-and-filter`를 호출해야 합니다.

선택 설정인 `LIBRARY_BIGDATA_API_KEY`가 있으면 정보나루의 ISBN 일치 도서 상세에서 짧은 소개를 보강하고, 새 이야기형 책의 KDC 분류번호를 저장합니다. 기존 코퍼스는 `cd BookAppAI && python -m tools.backfill_korean_fiction_kdc`로 미리 보고 `--apply`로 보강합니다. 재조회가 필요한 누락 건은 `--retry-missing`을 사용합니다. KDC `813` 계열은 한국소설 근거로, 다른 `8xx` 문학 번호는 비한국소설 근거로 쓰며, KDC가 없으면 기존 태그·소개 근거를 유지합니다. 조회 실패는 도서 편입을 막지 않습니다.

Spring의 내 도서관 소장·대출 조회(`GET /api/library-availability/{isbn13}`)와 도서관 목록(`GET /api/libraries`)도 `LIBRARY_BIGDATA_API_KEY`로 정보나루를 호출합니다. 선택 설정인 `LIBRARY_API_DAILY_LIMIT`(기본 `25000`)은 Redis 카운터 `lib:calls:{yyyyMMdd}`로 세는 하루 호출 상한입니다. 서버 IP를 정보나루에 등록해야 실제 한도가 30,000건이고, 등록하지 않으면 500건이므로 이 값을 그보다 낮춰야 합니다. 상한에 닿으면 그날 남은 조회는 "확인할 수 없어요"로 답합니다. 같은 날 같은 도서관·ISBN 결과는 다음 날 08:00(KST)까지 캐시합니다.

책 상세의 소개·쪽수·목차·별점은 선택 설정인 `YES24_API_KEY`가 있을 때 Spring이 예스24 Open API로 조회합니다(`GET /api/books/{isbn13}/yes24`). 비어 있거나 조회에 실패하면 이 정보만 숨기고 책 상세는 그대로 보여 줍니다. 갈피 추천 카드의 쪽수와, 비교·체험 화면의 목차도 같은 조회를 씁니다. 약관에 따라 결과는 DB에 저장하지 않고 Redis에 하루만 두며, 화면에 예스24 출처와 상품 링크를 함께 표시합니다. 같은 키로 홈의 소설/시/희곡 베스트셀러 10권도 조회하며(`GET /api/books/bestsellers`), 최신 목록 하나만 하루 동안 두고 실패하면 5분 뒤에 다시 시도합니다. 대기 시간(`yes24.api.timeout`, 3초)과 보관 기간(`yes24.cache-ttl`)은 `application.properties`에서 바꿉니다. 키 발급은 계정당 하나이고 기본 한도는 하루 20,000회, 초당 10회입니다.

'대출 가능하면 알려줘'는 매일 08:00(KST)에 서재 책 중 감시 중인 책(사용자당 최대 20권)을 정보나루로 다시 확인하고, 대출 중 → 대출 가능으로 바뀐 책만 알림함에 기록한 뒤 웹 푸시를 보냅니다. 이 조회도 위 하루 상한을 함께 씁니다. `LIBRARY_WATCH_ENABLED`(기본 `true`)를 `false`로 두면 스케줄러가 돌지 않습니다. 확인 시각은 `LIBRARY_WATCH_CRON`(기본 `0 0 8 * * *`, KST)으로 바꿀 수 있지만 운영에서는 기본값을 씁니다. 알림은 같은 책에 하루 한 번만 보냅니다. 웹 푸시는 `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`(예: `mailto:운영자 주소`)가 모두 있어야 켜지고, 비어 있으면 경고만 남기고 알림함 기록만 합니다. 키는 `npx web-push generate-vapid-keys`로 한 번 만들어 서버 `.env`에만 두고 커밋하지 않습니다. 키를 바꾸면 기존 브라우저 구독이 모두 무효가 됩니다.

운영 대시보드의 '오늘 확인할 것'과 같은 규칙으로 매일 09:00(KST)에 점검해, 확인할 항목이 있는 날에만 `OPERATIONS_ADMIN_USER_IDS`의 운영자에게 웹 푸시를 한 통 보냅니다(같은 날 두 번 보내지 않음). 운영자는 대시보드 '운영 현황' 탭에서 이 기기를 알림에 등록하고 테스트 알림을 받아볼 수 있습니다. `OPERATIONS_ALERT_PUSH_ENABLED`(기본 `true`)를 `false`로 두면 보내지 않습니다. 위 VAPID 키가 없으면 푸시 자체가 꺼집니다.

`GEMINI_CLASSIFIER_MIN_INTERVAL_SECONDS` 기본값은 `6`입니다. 같은 AI 프로세스의 도서 분류 요청 사이에 최소 간격을 두어 호출량을 낮춥니다. 여러 AI 프로세스가 동시에 실행되는 경우 이 간격은 프로세스마다 적용됩니다.

### 권장(운영/보안)

- **JWT_SECRET**: JWT 서명 키 (기본값은 예시이므로 반드시 변경 권장)
- **JWT_EXPIRED**: JWT 만료(ms)
- **JWT_REFRESH_DAYS**: 갱신 토큰 수명(일). 기본값 `30`. 접근 토큰이 만료되면 앱이 이 토큰으로 새 접근 토큰을 받아 로그인을 유지합니다.
- **CORS_URL**: 허용할 Origin (예: `http://localhost:8081`)

### DB/Redis (기본값 제공됨)

docker-compose 기본값으로도 실행되지만, 필요 시 오버라이드할 수 있습니다.

- **POSTGRES_DB** (default: `readonme`)
- **POSTGRES_USER** (default: `readonme`)
- **POSTGRES_PASSWORD** (default: `readonme`)
- **SPRING_DB_URL** (default: `jdbc:postgresql://postgres:5432/readonme`)
- **AI_DATABASE_URL** (default: `postgresql+asyncpg://readonme:readonme@postgres:5432/readonme`)
- **REDIS_URL** (default: `redis://redis:6379`)

### 서비스 간 통신

- **AI_BASE_URL** (default: `http://ai:8000`) - Spring → FastAPI
- **SPRING_BOOT_URL** (default: `http://backend:8080`) - FastAPI → Spring

### 실행

프로젝트 루트에서:

```bash
docker compose up --build
```

Spring: `http://localhost:8080`  
FastAPI: `http://localhost:8000` (Docker 호스트에서는 `127.0.0.1`에만 바인딩)

### DB 마이그레이션과 재태깅

FastAPI 시작 시 Alembic이 `book_corpus`, `book_tagging_jobs`, `corpus_ingestion_jobs` 스키마를 확인합니다. 기존 코퍼스는 `LEGACY`로 유지되어 검색되며 새 책만 새 검수 절차를 거칩니다. 새 DB에는 `vector` 확장을 생성할 권한이 필요합니다. 코퍼스 수집의 일반 일시 오류는 최대 3회 재시도하며, 호출 제한은 최대 6시간 간격으로 계속 재시도합니다. 인증 오류는 즉시 실패합니다. 기존 재태깅 작업은 별도 큐에 남습니다. 재태깅 인증 오류를 해결한 뒤에는 AI 서버를 재시작하고 `BookAppAI`에서 `python -m tools.queue_retag --retry-failed --limit 20`으로 미리 보고 `--apply`로 다시 등록하세요.

### Gemini 임베딩 전환

기존 코퍼스는 두 제공자의 벡터 공간을 섞지 않도록 별도 열을 채운 뒤 전환합니다. 기존 `embedding` 열은 유지됩니다.

1. AI 서비스에 `GEMINI_API_KEY`를 설정한 상태에서 `cd BookAppAI && alembic upgrade head`로 `gemini_embedding` 열을 추가합니다. 이 단계에서는 `EMBEDDING_PROVIDER=local`을 유지합니다.
2. `python -m tools.backfill_gemini_embeddings`로 대상·누락 건수를 확인하고, `python -m tools.backfill_gemini_embeddings --apply`로 `ACTIVE`/`LEGACY` 책을 채웁니다. 도구는 최대 8권씩 묶어 호출하고 책마다 저장하므로 호출 제한·네트워크 오류가 나면 같은 명령으로 이어서 실행할 수 있습니다. `--limit`, `--batch-size`, `--pace`로 한 번의 작업량과 호출 간격을 조정할 수 있습니다.
3. 다시 보고 명령을 실행해 `missing=0`을 확인한 뒤 `EMBEDDING_PROVIDER=gemini`로 AI 서버를 재시작합니다. 누락된 검색 가능 책이 있으면 서버가 시작을 거부합니다. 신규 도서는 선택한 제공자의 열에만 벡터가 저장됩니다.

기존 로컬 벡터는 전환 후에도 보존됩니다. 다만 Gemini 전환 이후 들어온 새 책에는 로컬 벡터가 없으므로, 로컬 모드로 되돌리려면 그 책의 로컬 벡터를 별도로 채워야 합니다.

### 주의: pgvector 확장(vector 타입) 초기화

AI 워커는 `VECTOR` 타입을 사용하므로 Postgres에 `pgvector` 확장이 활성화되어 있어야 합니다.

- 이 레포는 `docker/postgres/init/01-enable-pgvector.sql`을 통해 **새로 생성되는 DB**에서 자동으로 `CREATE EXTENSION vector;`를 수행합니다.
- 이미 `readonme_pgdata` 볼륨이 생성된 상태라면 초기화 스크립트가 다시 실행되지 않을 수 있으니, 아래 중 하나를 선택하세요.
  - **(권장, 데이터 삭제됨)**: `docker compose down -v` 후 `docker compose up --build`
  - **(데이터 유지)**: Postgres에 접속해 `CREATE EXTENSION vector;`를 1회 실행


