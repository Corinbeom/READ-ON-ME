// 가입 전 체험: 고른 도서관과 붙여넣은 목록으로 "지금 빌릴 수 있는 책 → 갈피 두 권"을 보여 주고,
// 가입하면 그 도서관과 목록을 서재로 옮긴다.

export const GUEST_TRIAL_KEY = 'guest-trial:v1';
export const guestTrialMaxLines = 20;
const keepDays = 7;

export const guestTrialExample = ['소년이 온다 - 한강', '불편한 편의점', '아몬드', '달러구트 꿈 백화점', '종의 기원', '채식주의자'].join('\n');

export const guestSituations = ['퇴근길 30분, 가볍게', '주말에 단숨에', '잠들기 전에 조용히', '요즘 지쳐서 위로가 필요해'];

export type GuestBook = {
  line: string;
  isbn13: string;
  title: string;
  authors: string[];
  thumbnail: string | null;
  exact: boolean;
  hasBook: boolean | null;
  loanAvailable: boolean | null;
  status: 'OK' | 'UNKNOWN' | 'QUOTA_EXHAUSTED' | string;
};

export type GuestBorrowable = { libName: string; asOf: string; books: GuestBook[]; missing: string[] };

export type GuestShelf = { borrowable: GuestBook[]; onLoan: GuestBook[]; notHeld: GuestBook[]; unknown: GuestBook[] };

export function shelve(books: GuestBook[]): GuestShelf {
  const shelf: GuestShelf = { borrowable: [], onLoan: [], notHeld: [], unknown: [] };
  for (const book of books) {
    if (book.status !== 'OK') shelf.unknown.push(book);
    else if (book.loanAvailable) shelf.borrowable.push(book);
    else if (book.hasBook) shelf.onLoan.push(book);
    else shelf.notHeld.push(book);
  }
  return shelf;
}

export type PickScope = 'borrowable' | 'held' | 'all';

/** 갈피에게 넘길 후보. 빌릴 수 있는 책이 두 권 이상이면 그 안에서만, 모자라면 범위를 넓히고 그 사실을 알린다. */
export function pickCandidates(books: GuestBook[]): { scope: PickScope; books: GuestBook[] } | null {
  const shelf = shelve(books);
  if (shelf.borrowable.length >= 2) return { scope: 'borrowable', books: shelf.borrowable };
  const held = [...shelf.borrowable, ...shelf.onLoan];
  if (held.length >= 2) return { scope: 'held', books: held };
  return books.length >= 2 ? { scope: 'all', books } : null;
}

export const scopeNote: Record<PickScope, string> = {
  borrowable: '지금 빌릴 수 있는 책 가운데서 골랐어요.',
  held: '지금 빌릴 수 있는 책이 두 권이 안 돼서, 도서관에 있는 책(대출 중 포함) 가운데서 골랐어요.',
  all: '도서관에 있는 책이 두 권이 안 돼서, 붙여넣은 목록 전체에서 골랐어요.',
};

/** 결과 위 안내. 갈피는 책 소개에서 근거를 찾은 책만 고르므로 한 권만 돌아올 수 있다. */
export function pickNote(scope: PickScope, count: number) {
  return count === 1
    ? `${scopeNote[scope]} 오늘 상황에 맞는 근거를 책 소개에서 찾은 책이 한 권뿐이라, 한 권만 골랐어요.`
    : scopeNote[scope];
}

/** 갈피가 한 권도 못 골랐을 때: 다시 물어볼 다른 예시 상황과, 이미 찾은 대출 가능 권수로 이어 줄 문구. */
export function otherSituations(current: string) {
  return guestSituations.filter(item => item !== current.trim());
}

export function noPickNote(situation: string, borrowable: number) {
  // 대부분은 상황 문장이 아니라 아직 검수된 소개가 없는 책이라 못 고른다. 문장만 바꿔 다시 누르게 하지 않는다.
  const why = `갈피는 책 소개에서 근거를 찾을 수 있을 때만 골라요. 이번 목록에는 갈피가 아직 소개를 읽어 보지 못한 책이 많아서, “${situation.trim()}”에 맞는 책을 고르지 못했어요. 상황을 바꿔도 같은 결과가 나올 수 있어요.`;
  return borrowable > 0 ? `${why} 지금 빌릴 수 있는 ${borrowable}권은 이미 찾았으니, 아래에서 저장하고 대출 알림을 받아 보세요.` : why;
}

export function countTrialLines(text: string) {
  return text.split(/\r?\n/).filter(line => line.trim()).length;
}

export type StoredGuestTrial = { libCode: string; libName: string; isbns: string[]; savedAt: string };

export function storedTrial(libCode: string, libName: string, books: GuestBook[], now = new Date()): StoredGuestTrial {
  return { libCode, libName, isbns: [...new Set(books.map(book => book.isbn13))].slice(0, 50), savedAt: now.toISOString() };
}

/** 저장된 체험을 읽는다. 모양이 어긋났거나 일주일이 지났으면 버린다. */
export function readStoredTrial(raw: string | null, now = new Date()): StoredGuestTrial | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (typeof value?.libCode !== 'string' || !/^\d{1,20}$/.test(value.libCode)) return null;
    if (typeof value.libName !== 'string' || !value.libName.trim()) return null;
    if (!Array.isArray(value.isbns) || !value.isbns.every((isbn: unknown) => typeof isbn === 'string' && /^97[89]\d{10}$/.test(isbn))) return null;
    const savedAt = Date.parse(value.savedAt);
    if (!Number.isFinite(savedAt) || now.getTime() - savedAt > keepDays * 86400000) return null;
    return { libCode: value.libCode, libName: value.libName.slice(0, 100), isbns: value.isbns.slice(0, 50), savedAt: value.savedAt };
  } catch {
    return null;
  }
}

export function borrowableHeadline(books: GuestBook[]) {
  const { borrowable } = shelve(books);
  if (books.length === 0) return '목록에서 책을 찾지 못했어요';
  if (borrowable.length === 0) return `${books.length}권 중 지금 빌릴 수 있는 책은 없어요`;
  return `${books.length}권 중 ${borrowable.length}권, 지금 빌릴 수 있어요`;
}
