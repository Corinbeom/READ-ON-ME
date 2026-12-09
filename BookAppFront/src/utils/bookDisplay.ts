// 도서관 정보나루 원문("소년이 온다 :한강 장편소설 ", "지은이: 한강")을 화면용으로 다듬는다.
const SUBTITLE_SEPARATOR = /\s+:\s*|\s*:\s+/;
const ROLE_PREFIX = /^(지은이|저자|지음|글|원작|엮은이|옮긴이)\s*:\s*/;

export function displayBookTitle(raw: string | null | undefined): string {
  const title = (raw ?? '').replace(/[\s/]+$/, '').trim();
  const [main] = title.split(SUBTITLE_SEPARATOR);
  return main.trim() || title;
}

export function displayAuthors(raw: string | string[] | null | undefined): string {
  const parts = Array.isArray(raw) ? raw : (raw ?? '').split(/[;,]/);
  return parts
    .map(part => part.trim().replace(ROLE_PREFIX, '').trim())
    .filter(Boolean)
    .join(', ');
}

// Spring이 LocalDate를 [2026, 12, 7] 배열로 직렬화하는 경우와 "2026-12-07" 문자열 모두 받는다.
export function displayRankingDate(value: unknown): string {
  const parts = Array.isArray(value) ? value.map(Number)
    : typeof value === 'string' ? value.split(/[-.\s]/).filter(Boolean).map(Number) : [];
  const [, month, day] = parts;
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${month}월 ${day}일`;
}

export function displayEdition(book: { publisher?: string | null; datetime?: string | null }): string {
  const year = /^(\d{4})/.exec(book.datetime ?? '')?.[1];
  return [book.publisher?.trim(), year && `${year}년`].filter(Boolean).join(' · ');
}
