import type { Book } from '../types/book';
import { displayAuthors } from './bookDisplay';

export interface Bestsellers {
  /** 순위를 받아 온 날짜(yyyy-MM-dd) */
  asOf: string;
  books: { rank: number; isbn13: string; title: string; author: string; cover: string | null; link: string }[];
}

const ROLE_SUFFIX = /\s+(저|글|원저|편저|편|지음|글\s*,\s*그림|글그림)\s*$/;

/** 예스24 저자 표기("헤르만 헤세 저/박병덕 역")에서 지은이만 남긴다. */
export function mainAuthor(raw: string): string {
  return displayAuthors(raw.split('/')[0].trim().replace(ROLE_SUFFIX, ''));
}

/** 위에 보이는 도서관 인기 책과 ISBN이 같으면 그 순위를 배지로 붙인다. 연령대별 순위면 한 줄에 들어가게 "인기" 대신 연령대를 적는다. */
export function bestsellerCards(list: Bestsellers | null, libraryBooks: Pick<Book, 'isbn13' | 'loanRanking'>[] = []) {
  const badges = new Map<string, string>();
  for (const { isbn13, loanRanking } of libraryBooks) {
    if (isbn13 && loanRanking) {
      badges.set(isbn13, `${loanRanking.ageGroup ? `${loanRanking.ageGroup}대 도서관` : '도서관 인기'} ${loanRanking.rank}위`);
    }
  }
  return (list?.books ?? []).map(book => ({
    isbn13: book.isbn13, title: book.title, authors: mainAuthor(book.author), thumbnail: book.cover ?? '',
    rankLabel: `${book.rank}위`, badge: badges.get(book.isbn13),
  }));
}
