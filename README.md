# Read On Me

**읽고 싶은 책은 쌓였는데, 오늘 뭐 읽지?** 내 목록에서 한 권 골라 주는 AI 사서 갈피.

👉 **https://read-on-me-beta.pages.dev** (공개 베타, 모바일 웹)

<p>
  <img src="docs/images/home.png" alt="홈 화면: AI 사서 갈피와 오늘 읽을 책 골라 받기" width="260">
  <img src="docs/images/search.png" alt="책 검색 결과 화면" width="260">
</p>

## 할 수 있는 것

- **갈피에게 오늘 읽을 책 받기**: 오늘 상황을 말하면, 갈피가 서재의 ‘읽고 싶은 책’ 중 두 권을 골라 근거와 함께 비교해 줘요. 담아 둔 책이 없으면 사람이 검수한 추천 목록에서 골라요.
- **서재**: 읽을 책·읽는 중·완독으로 정리하고, 메모장에 적어 둔 책 목록을 붙여넣어 한 번에 담고, 리뷰를 남겨요.
- **동네 도서관**: 도서관 한 곳을 고르면 책마다 소장·대출 가능 여부를 보여주고, 대출 중인 책을 빌릴 수 있게 되면 알려줘요(브라우저 알림).
- **요즘 내가 읽는 세계**: 서재의 책에서 독서 키워드를 뽑아 공유 카드로 만들어요.

이메일 또는 카카오로 가입하고, 서재 탭 맨 아래에서 바로 탈퇴할 수 있어요. 개인정보 처리 내용은 [개인정보처리방침](https://read-on-me-beta.pages.dev/privacy)에 있어요.

## 구조

```mermaid
flowchart LR
  web["웹 앱<br/>Expo · Cloudflare Pages"] -->|HTTPS| api["API 서버<br/>Spring Boot · OCI 춘천"]
  api --> pg[("PostgreSQL<br/>+ pgvector")]
  api --> redis[("Redis")]
  api -->|갈피 작업| ai["AI 서버<br/>FastAPI"]
  ai --> pg
  ai --> llm["Gemini<br/>(실패 시 Groq)"]
  api --> kakao["카카오<br/>로그인 · 책 검색"]
  api --> naru["도서관 정보나루<br/>소장 · 대출"]
  api -.->|웹 푸시| web
```

| 경로 | 역할 | 기술 |
| --- | --- | --- |
| [`BookAppFront/`](BookAppFront) | 웹·모바일 앱 (Expo Router) | React Native 0.81, Expo 54, TypeScript, Redux Toolkit |
| [`BookAppBack/`](BookAppBack) | API: 인증, 서재, 리뷰, 알림(SSE·웹 푸시), 도서관 조회, 갈피 작업 큐, 운영 대시보드 | Spring Boot 3, Java 17, Flyway |
| [`BookAppAI/`](BookAppAI) | 갈피: 의도 분석, 임베딩 검색, 재정렬, 검수 코퍼스 관리 | FastAPI, Python 3.12, SQLAlchemy, Alembic, pgvector |
| [`deploy/`](deploy) | 운영 Compose, OCI 자동 반영 스크립트, 코퍼스 전환 | Docker Compose, Caddy, systemd |

갈피 요청은 Spring이 PostgreSQL에 작업으로 저장한 뒤 정해진 수만큼만 AI 서버로 넘기고, 앱은 작업 상태를 확인해 결과를 받아요. 자세한 동작은 [docs/galpi.md](docs/galpi.md)에 있어요.

## 로컬 실행

필요한 것: Docker, Node.js 20+. 서비스를 따로 돌릴 때는 Java 17, Python 3.12도 필요해요.

```bash
docker compose up --build
```

PostgreSQL(pgvector), Redis, Spring(8080), FastAPI(8000)가 함께 떠요. 포트는 모두 `127.0.0.1`에만 열려요. 환경 변수는 [docs/environment-variables.md](docs/environment-variables.md)를 보고 `.env`에 채워요. 카카오 검색·갈피·도서관 조회는 해당 키가 있어야 동작해요.

앱은 따로 실행해요.

```bash
cd BookAppFront
npm install
npx expo start   # w: 웹, i: iOS, a: Android
```

서비스를 하나씩 실행하려면:

```bash
cd BookAppBack && ./gradlew bootRun
```

```bash
cd BookAppAI && python -m venv .venv && source .venv/bin/activate \
  && pip install -r requirements-local.txt && uvicorn app.main:app --reload --port 8000
```

- 실제 기기에서 로컬 API를 쓰려면 `BookAppFront/.env.local`에 `EXPO_PUBLIC_API_HOST=<로컬 IP>`를 넣어요. Android 에뮬레이터는 `10.0.2.2`를 써요.
- 웹 정적 빌드는 `EXPO_PUBLIC_API_URL=https://<API 주소> npm run build:web`이에요. HTTPS 주소가 아니면 실패해요. 이 값은 공개되는 설정이라 비밀값을 넣지 않아요.

## 테스트

| 서비스 | 명령 |
| --- | --- |
| Spring | `cd BookAppBack && ./gradlew test` |
| FastAPI | `cd BookAppAI && pip install -r requirements-test.txt && python -m pytest -q` |
| 앱 | `cd BookAppFront && npm run lint && npm run typecheck && npm test` |

PR과 `main` 푸시마다 GitHub Actions가 위 검사를 모두 돌려요. 외부 API 키는 필요 없어요.

## 배포

`main`에 병합하면 검사를 통과한 결과물이 그대로 나가요.

1. 서버 이미지를 GHCR에 올리고, OCI 서버가 2분마다 새 버전을 확인해 Spring·AI를 교체해요.
2. 서버가 새 커밋을 알리면 웹을 Cloudflare Pages에 배포해요. 배포된 버전은 [`/release.json`](https://read-on-me-beta.pages.dev/release.json)에서 확인해요.

서버 준비, HTTPS, 복구, 백업은 [deploy/README.md](deploy/README.md), 자동 반영 구조는 [deploy/OCI_PULL_DEPLOY.md](deploy/OCI_PULL_DEPLOY.md), 갈피 추천 목록 교체는 [deploy/CORPUS_TRANSITION.md](deploy/CORPUS_TRANSITION.md)에 있어요.

> 운영 서버의 `compose.beta.yml`은 손으로 관리해요. 자동 배포는 이미지 태그만 바꾸므로 **백엔드에 새 환경 변수를 추가하면 서버 파일에도 직접 넣어야 해요.**

## 문서

| 문서 | 내용 |
| --- | --- |
| [docs/galpi.md](docs/galpi.md) | 갈피 검색 동작, 점검 배포, 코퍼스 관리 명령 |
| [BookAppAI/evaluation/](BookAppAI/evaluation/README.md) | 추천 품질·코퍼스 실험 기록 |
| [docs/environment-variables.md](docs/environment-variables.md) | 서비스별 환경 변수 |
| [docs/troubleshooting-validation.md](docs/troubleshooting-validation.md) | 문제 해결 기록 |
| [docs/performance-metrics.md](docs/performance-metrics.md) | 성능 측정 |
| [CLAUDE.md](CLAUDE.md) | 코드 작업 규칙 |

## 문의

readonme.help@gmail.com
