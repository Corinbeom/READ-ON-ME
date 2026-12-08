# 갈피 평가 기록

갈피 추천 품질·코퍼스 작업의 실험 기록 목록이에요. 운영 동작 설명은 [docs/galpi.md](../../docs/galpi.md)에 있어요.

## 2026-11-11 ~ 11-12 기록

- 로컬 `LEGACY` 코퍼스의 1차 제외 내역과 복구 기준은 [검증 기록](legacy_corpus_cleanup_2026-11-11.md)에 있습니다. 다른 DB에는 자동 적용되지 않습니다.
- 소량 배치의 실제 편입·검색 노출·한계는 [코퍼스 파일럿 기록](corpus_pilot_2026-11-11.md)에 있습니다.
- 실제 `HOLD` 재처리와 정보나루 자동 보강 결과는 [보류 도서 검증 기록](corpus_hold_enrichment_2026-11-11.md)에 있습니다.
- 기존 코퍼스가 검색 결과에 노출되는 방식과 로컬 `LEGACY` 3권 제외 근거는 [추천 노출 점검](legacy_search_audit_2026-11-11.md)에 있습니다.
- 기존 코퍼스의 유효하지 않은 ISBN은 `cd BookAppAI && python -m tools.repair_legacy_isbn --ids <로컬 ID 목록>`으로 먼저 검증하고, 결과를 확인한 뒤에만 `--apply`로 교정합니다. 로컬 13권의 출처 대조와 복구 매핑은 [ISBN 교정 기록](legacy_isbn_repair_2026-11-11.md)에 있습니다.
- SF 검색의 빈 대체 결과와 일반 소설 요청의 학교용 선집 우선 노출은 [추천 결과 품질 기록](search_result_quality_2026-11-11.md)에 재현·검증했습니다.
- 12개 대표 질의의 추천 품질 기준선과 사람 평가 절차는 [평가 기록](search_quality_review_2026-11-11.md)에 있습니다.
- 12개 질의의 최신 재평가와 일반 입문 검색의 학교 교육과정 도서, 장르별 대체 결과 점검은 [추천 품질 점검](recommendation_quality_audit_2026-11-11.md)에 있습니다.
- 일반 입문 검색에서 전문 교육용 책을 Gemini 후보와 대체 결과에서 제외한 검증은 [검색 품질 기록](fallback_quality_validation_2026-11-11.md)에 있습니다.
- 결과 상태를 함께 수집한 최신 12개 질의 재점검과 다른 작가 유사 검색 결과는 [추천 품질 재점검](search_quality_recheck_2026-11-12.md)에 있습니다.
- 추천 이유 누락의 재현 원인과 `LEGACY` 코퍼스 의존도는 [추천 품질 심층 점검](recommendation_depth_audit_2026-11-12.md)에 있습니다.
- 검색·필터·Gemini 입력·최종 선택의 `ACTIVE`/`LEGACY` 비율과 이유 누락 원인은 [단계별 검색 점검](search_stage_audit_2026-11-12.md)에 있습니다.
- 출처가 확인된 ISBN을 관리자 검토 후 소량 편입한 결과와 실제 검색 노출 한계는 [ISBN 편입 파일럿](curated_corpus_pilot_2026-11-12.md)에 있습니다.
- AI 분류 이후 승인 전 대기·보류·태그 교정의 실기동 검증은 [관리자 검토 게이트 기록](curated_review_gate_2026-11-12.md)에 있습니다.
- 검토 승인한 장르 도서가 검색 후보에 들어오도록 한 조정과 실제 추천 결과는 [승인 도서 검색 검증](reviewed_genre_retrieval_2026-11-12.md)에 있습니다.
- 기존 임베딩과 Gemini API를 같은 179권·10개 질의에서 비교한 결과는 [Gemini 임베딩 파일럿](gemini_embedding_pilot_2026-11-12.md)에, 달라진 후보 60건의 수동 판정은 [후속 적합도 평가](gemini_embedding_relevance_review_2026-11-12.md)에 있습니다. 파일럿 이후 Gemini 전용 벡터 열과 전환 절차를 구현했으며, 실제 제공자는 `EMBEDDING_PROVIDER` 설정으로 선택합니다.
- Gemini 장애 시 Groq 재정렬 예비 경로의 실제 응답·근거·토큰·지연 비교는 [Groq 재정렬 파일럿](groq_reranker_pilot_2026-11-12.md)에 있습니다.
- 후보의 장르·형식·한국소설 조건을 보완한 뒤 같은 표본으로 다시 비교한 결과와 남은 국적 메타데이터 문제는 [후보 선별 및 임베딩 A/B 평가](search_candidate_constraints_ab_2026-11-12.md)에 있습니다.

## 이후 작업 폴더

| 폴더 | 내용 |
| --- | --- |
| [`reviewed/`](reviewed/) | 갈피 검색 확장 · 격리 환경 검증 (11-23) |
| [`acquisition-20261123/`](acquisition-20261123/) | 추천도서 100권 확보 실험 |
| [`reader-gaps-20261124/`](reader-gaps-20261124/) | 답을 찾지 못했던 여섯 가지 독서 질문 |
| [`search-latency/`](search-latency/) | 검색 응답 시간 개선 기록 (11-25) |
| [`adult-batch-20261126/`](adult-batch-20261126/) | 성인 사서추천 35권 추가 후 검색 평가 |
| [`librarian-pilot-20261126/`](librarian-pilot-20261126/) | 어린이·청소년 사서추천 16권 검색 실험 |
| [`librarian-inventory-20261126/`](librarian-inventory-20261126/) | 기존 사서추천 자료에서 추가할 수 있는 판본 |
| [`reader-choice-20261126/`](reader-choice-20261126/) | 번아웃·첫 월급 질문에 고를 수 있는 책 |
| [`home-discovery/`](home-discovery/) | 홈 추천 검증 (11-27) |
| [`reader-diversity-20261128/`](reader-diversity-20261128/) | 도서 다양성 검증, 1,029권 배포 후보 |
| [`topic-gaps-20261130/`](topic-gaps-20261130/) | 공백 주제 2차 수집과 검색 단계 점검 |

## 고정 질의

- `golden_queries.json`: 의도 분석 회귀 테스트 질의
- `quality_cases.json`: 알려진 오추천 사례와 대조 질의
- `representative_queries.json`, `corpus_admission_cases.json`: 대표 질의와 편입 판정 사례
