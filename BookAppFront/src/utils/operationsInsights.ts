export type GrowthCohort = { weekStart: string; signups: number; activated: number; returned: number; complete: boolean };
export type GrowthSource = { ref: string; signups: number; activated: number };
export type Growth = { cohorts: GrowthCohort[]; sources: GrowthSource[] };

export type QualityDay = { date: string; completed: number; withResults: number; noMatch: number; errors: number; p95Ms: number | null };
export type QualitySource = { source: string; completed: number; withResults: number; fallback: number; noMatch: number; errors: number };
export type GalpiQuality = {
  days: QualityDay[];
  sources: QualitySource[];
  reasons: { reason: string; count: number }[];
  misses: { createdAt: string; source: string; query: string; reason: string | null }[];
};

export type Attention = {
  newFeedback: number;
  oldestNewFeedbackAt: string | null;
  naruCallsToday: number | null;
  naruDailyLimit: number;
  waitingWatches: number;
  libraryAlertsLastWeek: number;
  libraryAlertsOpenedLastWeek: number;
  pushUsers: number;
};

export type RecentRecommendation = { completedJobs: number; errors: number; p95TotalMs: number | null };

export type AttentionLevel = 'critical' | 'warning';
export type AttentionItem = { key: string; level: AttentionLevel; title: string; detail: string };

// Thresholds from founder/marketing.md §6 and the operating limits of the free stack.
export const THRESHOLDS = {
  activationRate: 0.4,
  returnRate: 0.2,
  minCohortSignups: 5,
  errorRateWarning: 0.05,
  errorRateCritical: 0.15,
  minJobsForRate: 10,
  p95WarningMs: 20000,
  naruWarning: 0.8,
  naruCritical: 0.95,
  feedbackWaitDays: 2,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export function rate(part: number, whole: number): number | null {
  return whole > 0 ? part / whole : null;
}

export function percent(part: number, whole: number): string {
  const value = rate(part, whole);
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}

export function barWidth(value: number, max: number): `${number}%` {
  if (max <= 0 || value <= 0) return '0%';
  return `${Math.max(2, Math.round((value / max) * 100))}%`;
}

export function latestCompleteCohort(cohorts: GrowthCohort[]): GrowthCohort | null {
  for (let i = cohorts.length - 1; i >= 0; i--) if (cohorts[i].complete) return cohorts[i];
  return null;
}

export function refLabel(ref: string): string {
  return ref === 'direct' ? '경로 없음' : ref;
}

const REASON_LABELS: Record<string, string> = {
  MY_LIST_TOO_SMALL: '내 목록이 두 권 미만',
  MY_LIST_NO_MATCH: '내 목록에 맞는 책 없음',
  MY_LIST_PARTIAL: '내 목록 한 권 + 새 책 한 권',
  NO_CANDIDATES: '후보 없음',
  NO_ELIGIBLE_CANDIDATES: '조건에 맞는 후보 없음',
  NO_VERIFIED_CANDIDATES: '검수된 후보 없음',
  NO_GROUNDED_PICK: '근거 있는 선택 실패',
  NO_REFERENCE: '기준 책을 찾지 못함',
  LOW_TOPIC_SIMILARITY: '주제 유사도 낮음',
  MODEL_NO_MATCH: '모델이 고르지 못함',
  NO_MATCH: '결과 없음',
};

export function reasonLabel(code: string): string {
  const label = REASON_LABELS[code];
  return label ? `${label} (${code})` : code;
}

export function sourceLabel(source: string): string {
  return source === 'MY_LIST' ? '내 목록에서 고르기' : source === 'CORPUS' ? '검수 목록에서 고르기' : source;
}

export function weekLabel(weekStart: string): string {
  const [, month, day] = weekStart.split('-').map(Number);
  return `${month}/${day} 주`;
}

export function attentionItems(
  input: { recommendation?: RecentRecommendation | null; attention?: Attention | null; growth?: Growth | null },
  now: Date,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const rec = input.recommendation;
  if (rec && rec.completedJobs >= THRESHOLDS.minJobsForRate) {
    const errors = rate(rec.errors, rec.completedJobs) ?? 0;
    if (errors >= THRESHOLDS.errorRateWarning) {
      items.push({
        key: 'galpi-errors',
        level: errors >= THRESHOLDS.errorRateCritical ? 'critical' : 'warning',
        title: `갈피 오류율 ${percent(rec.errors, rec.completedJobs)}`,
        detail: `최근 24시간 완료 ${rec.completedJobs}건 중 오류 ${rec.errors}건`,
      });
    }
  }
  if (rec?.p95TotalMs != null && rec.p95TotalMs >= THRESHOLDS.p95WarningMs) {
    items.push({ key: 'galpi-latency', level: 'warning', title: `갈피 응답 P95 ${(rec.p95TotalMs / 1000).toFixed(1)}초`,
      detail: `기준 ${THRESHOLDS.p95WarningMs / 1000}초를 넘었어요` });
  }
  const att = input.attention;
  if (att?.naruCallsToday != null && att.naruDailyLimit > 0) {
    const used = att.naruCallsToday / att.naruDailyLimit;
    if (used >= THRESHOLDS.naruWarning) {
      items.push({
        key: 'naru-quota',
        level: used >= THRESHOLDS.naruCritical ? 'critical' : 'warning',
        title: `도서관 API 오늘 ${percent(att.naruCallsToday, att.naruDailyLimit)} 사용`,
        detail: `${att.naruCallsToday.toLocaleString('ko-KR')} / ${att.naruDailyLimit.toLocaleString('ko-KR')}회 · 다 쓰면 소장·대출 표시가 멈춰요`,
      });
    }
  } else if (att && att.naruCallsToday == null) {
    items.push({ key: 'naru-unknown', level: 'warning', title: '도서관 API 사용량을 읽지 못했어요', detail: 'Redis 연결을 확인해주세요' });
  }
  if (att && att.newFeedback > 0 && att.oldestNewFeedbackAt) {
    const days = Math.floor((now.getTime() - new Date(att.oldestNewFeedbackAt).getTime()) / DAY_MS);
    if (days >= THRESHOLDS.feedbackWaitDays) {
      items.push({ key: 'feedback-wait', level: 'warning', title: `확인 안 한 의견 ${att.newFeedback}건`,
        detail: `가장 오래된 의견이 ${days}일째 기다리고 있어요` });
    }
  }
  const cohort = input.growth ? latestCompleteCohort(input.growth.cohorts) : null;
  if (cohort && cohort.signups >= THRESHOLDS.minCohortSignups) {
    if ((rate(cohort.activated, cohort.signups) ?? 0) < THRESHOLDS.activationRate) {
      items.push({ key: 'activation', level: 'warning', title: `활성화율 ${percent(cohort.activated, cohort.signups)}`,
        detail: `${weekLabel(cohort.weekStart)} 가입 ${cohort.signups}명 · 기준 ${THRESHOLDS.activationRate * 100}% 미만이면 첫 화면·붙여넣기 흐름부터` });
    }
    if ((rate(cohort.returned, cohort.signups) ?? 0) < THRESHOLDS.returnRate) {
      items.push({ key: 'return', level: 'warning', title: `7일 재방문율 ${percent(cohort.returned, cohort.signups)}`,
        detail: `${weekLabel(cohort.weekStart)} 가입 ${cohort.signups}명 · 다시 열 이유(대출 알림 등)를 앞당길 때` });
    }
  }
  return items.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1));
}
