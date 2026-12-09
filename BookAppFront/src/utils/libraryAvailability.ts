export type LibraryInfo = { libCode: string; libName: string; address: string };
export type LibraryDetail = {
  libCode: string; libName: string; tel: string | null; homepage: string | null; operatingTime: string | null; closed: string | null;
};
export type LibraryAvailability = {
  libName: string;
  hasBook: boolean | null;
  loanAvailable: boolean | null;
  asOf: string;
  status: 'OK' | 'UNKNOWN' | 'QUOTA_EXHAUSTED';
};

/** 도서관 정보나루 시·도 코드 */
export const libraryRegions = [
  { code: '11', name: '서울' }, { code: '31', name: '경기' }, { code: '23', name: '인천' },
  { code: '21', name: '부산' }, { code: '22', name: '대구' }, { code: '24', name: '광주' },
  { code: '25', name: '대전' }, { code: '26', name: '울산' }, { code: '29', name: '세종' },
  { code: '32', name: '강원' }, { code: '33', name: '충북' }, { code: '34', name: '충남' },
  { code: '35', name: '전북' }, { code: '36', name: '전남' }, { code: '37', name: '경북' },
  { code: '38', name: '경남' }, { code: '39', name: '제주' },
] as const;

export const naruAttribution = '도서관 정보나루 제공';

const allDistricts = '전체';

/** 시·군·구 코드표 대신 주소의 두 번째 낱말(예: "서울특별시 종로구 …" → 종로구)로 묶는다. */
export function districtOf(address: string): string {
  const token = address.trim().split(/\s+/)[1] ?? '';
  return /[시군구]$/.test(token) ? token : '기타';
}

export function libraryDistricts(libraries: LibraryInfo[]): string[] {
  const names = [...new Set(libraries.map(library => districtOf(library.address)))]
    .sort((a, b) => (a === '기타' ? 1 : b === '기타' ? -1 : a.localeCompare(b, 'ko')));
  return names.length > 1 ? [allDistricts, ...names] : names;
}

export function filterLibraries(libraries: LibraryInfo[], district: string | null, query: string): LibraryInfo[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return libraries
    .filter(library => !district || district === allDistricts || districtOf(library.address) === district)
    .filter(library => words.every(word => `${library.libName} ${library.address}`.toLowerCase().includes(word)))
    .sort((a, b) => a.libName.localeCompare(b.libName, 'ko'));
}

/** "2026-12-06" → "12월 6일 기준" */
export function asOfLabel(asOf: string): string {
  const [, month, day] = asOf.split('-').map(Number);
  return month && day ? `${month}월 ${day}일 기준` : '어제 기준';
}

export type AvailabilityTone = 'available' | 'onLoan' | 'notHeld' | 'unknown';

/** 정보나루 이름 앞의 운영 기관(예: "서울특별시교육청")을 떼어 화면에 짧게 보여준다. */
export function shortLibraryName(name: string): string {
  const short = name.replace(/^.*?교육청\s*/, '').trim();
  return short || name;
}

export function availabilityStatus(result: LibraryAvailability): { tone: AvailabilityTone; label: string; detail: string | null } {
  if (result.status !== 'OK' || result.hasBook === null) {
    return { tone: 'unknown', label: '지금은 확인할 수 없어요', detail: '잠시 뒤에 다시 열어보면 보여드릴게요.' };
  }
  if (!result.hasBook) return { tone: 'notHeld', label: '이 도서관엔 없어요', detail: null };
  return result.loanAvailable
    ? { tone: 'available', label: '대출 가능해요', detail: null }
    : { tone: 'onLoan', label: '대출 중이에요', detail: '소장하고 있어서 반납되면 빌릴 수 있어요.' };
}

export type AvailabilityByIsbn = Readonly<Record<string, LibraryAvailability>>;

/** 서재 카드에 붙는 짧은 표시. 확인하지 못한 책에는 아무것도 붙이지 않는다. */
export function shelfAvailability(result: LibraryAvailability | undefined): { tone: AvailabilityTone; label: string } | null {
  if (!result) return null;
  const { tone } = availabilityStatus(result);
  if (tone === 'unknown') return null;
  return { tone, label: tone === 'available' ? '대출 가능' : tone === 'onLoan' ? '대출 중' : '도서관에 없음' };
}

const toneOrder: Record<AvailabilityTone, number> = { available: 0, onLoan: 1, notHeld: 2, unknown: 3 };

/** 대출 가능한 책을 앞으로. 같은 상태끼리는 원래 순서를 지킨다. */
export function availableFirst<T>(books: readonly T[], isbnOf: (book: T) => string | null | undefined, byIsbn: AvailabilityByIsbn): T[] {
  const rank = (book: T) => {
    const result = byIsbn[isbnOf(book) ?? ''];
    return toneOrder[result ? availabilityStatus(result).tone : 'unknown'];
  };
  return books.map((book, index) => ({ book, index, rank: rank(book) }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(entry => entry.book);
}

export function availableCount<T>(books: readonly T[], isbnOf: (book: T) => string | null | undefined, byIsbn: AvailabilityByIsbn): number {
  return books.filter(book => {
    const result = byIsbn[isbnOf(book) ?? ''];
    return !!result && availabilityStatus(result).tone === 'available';
  }).length;
}

/** "12월 8일 기준 화성시립남양도서관에서 2권 대출 가능" — 정보나루 대출 상태는 전날 마감 기준이다. */
export function availabilitySummary(count: number, byIsbn: AvailabilityByIsbn): string | null {
  const known = Object.values(byIsbn).find(result => result.status === 'OK');
  if (!known) return null;
  const library = shortLibraryName(known.libName);
  return count ? `${asOfLabel(known.asOf)} ${library}에서 ${count}권 대출 가능`
    : `${asOfLabel(known.asOf)} ${library}에서 대출 가능한 책이 없어요`;
}

/** 목록 결과가 언제 기준인지. "12월 8일 기준" */
export function availabilityAsOf(byIsbn: AvailabilityByIsbn): string | null {
  const known = Object.values(byIsbn).find(result => result.status === 'OK');
  return known ? asOfLabel(known.asOf) : null;
}

/** 서버가 걸러도 화면에서 여는 주소이니 http(s)만 한 번 더 허용한다. */
export function safeHomepage(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

/** "운영 평일 09:00~22:00 · 휴관 매주 월요일". 정보나루 문구를 해석하지 않고 그대로 보여준다. */
export function visitHours(detail: LibraryDetail | null | undefined): string | null {
  if (!detail) return null;
  const parts = [detail.operatingTime && `운영 ${detail.operatingTime}`, detail.closed && `휴관 ${detail.closed}`].filter(Boolean);
  return parts.length ? parts.join(' · ') : null;
}

export function telHref(tel: string | null | undefined): string | null {
  const digits = (tel ?? '').replace(/[^0-9]/g, '');
  return digits.length >= 7 && digits.length <= 12 ? `tel:${digits}` : null;
}

/** 가기 전에 확인하라는 한 줄. 날짜를 밝혀서 그 뒤 바뀌었을 수 있다는 걸 알린다. */
export function beforeVisitNote(result: LibraryAvailability): string | null {
  const { tone } = availabilityStatus(result);
  if (tone === 'available') return `${asOfLabel(result.asOf).replace(' 기준', '')} 마감 뒤에 다른 사람이 빌렸을 수 있어요.`;
  if (tone === 'onLoan') return `${asOfLabel(result.asOf).replace(' 기준', '')} 마감 뒤에 반납됐을 수 있어요.`;
  return null;
}
