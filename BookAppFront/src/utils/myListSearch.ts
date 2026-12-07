export type AiSearchSource = 'CORPUS' | 'MY_LIST';

export const myListMinimum = 2;

export function countToRead(library: unknown): number | null {
  const books = (library as { toReadBooks?: unknown } | null | undefined)?.toReadBooks;
  return Array.isArray(books) ? books.length : null;
}

// The toggle follows the shelf until the reader flips it themselves.
export function myListToggle(toReadCount: number | null, chosen: boolean | null) {
  const available = toReadCount !== null && toReadCount >= myListMinimum;
  return { available, on: available && (chosen ?? true) };
}

export function myListFallbackNotice(reason: string | null | undefined): string | null {
  if (reason === 'MY_LIST_TOO_SMALL') return '내 목록에 책이 두 권보다 적어 새 책을 골랐어요.';
  if (reason === 'MY_LIST_NO_MATCH') return '내 목록에 맞는 책이 없어 새 책을 골랐어요.';
  if (reason === 'MY_LIST_PARTIAL') return '내 목록에서 한 권, 새 책에서 한 권을 골랐어요.';
  return null;
}
