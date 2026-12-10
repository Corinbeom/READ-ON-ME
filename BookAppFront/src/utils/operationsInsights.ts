export type GrowthCohort = { weekStart: string; signups: number; activated: number; returned: number; complete: boolean };
export type GrowthSource = { ref: string; signups: number; activated: number };
export type Growth = { cohorts: GrowthCohort[]; sources: GrowthSource[] };

export type QualityDay = { date: string; completed: number; withResults: number; noMatch: number; errors: number; p95Ms: number | null };
export type QualitySource = { source: string; completed: number; withResults: number; fallback: number; noMatch: number; errors: number };
export type GuestTrialDay = { date: string; borrowable: number; pick: number };
/** newSignups: 가입한 지 하루 안에 체험 목록을 옮긴 계정, existingMembers: 원래 있던 계정으로 옮긴 계정 */
export type GuestTrialInsights = { days: GuestTrialDay[]; newSignups: number; existingMembers: number };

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

export type AttentionLevel = 'critical' | 'warning';
export type AttentionItem = { key: string; level: AttentionLevel; title: string; detail: string };

// Display copy of the server thresholds (OperationsAlerts.java), which alone decide what lands in "오늘 확인할 것".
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
const seoulDate = (value: Date) => new Date(value.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);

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

/** Seoul calendar days since the member was last seen; the server records at most one visit a day. */
export function lastSeenLabel(lastSeenAt: string | null, now: Date): string {
  if (!lastSeenAt) return '접속 기록 없음';
  const days = Math.round((Date.parse(seoulDate(now)) - Date.parse(seoulDate(new Date(lastSeenAt)))) / DAY_MS);
  if (days <= 0) return '오늘 접속';
  if (days === 1) return '어제 접속';
  return `${days}일 전 접속`;
}

const OUTCOME_LABELS: Record<string, string> = {
  success: '추천 성공', fallback: '대체 추천', no_match: '결과 없음', error: '오류', pending: '진행 중',
};

export function outcomeLabel(outcome: string): string {
  return OUTCOME_LABELS[outcome] ?? outcome;
}

export function shelfStatusLabel(status: string): string {
  return status === 'TO_READ' ? '읽을 책' : status === 'READING' ? '읽는 중' : status === 'COMPLETED' ? '완독' : status;
}
