import type { BookCovers } from './bookShape';

export interface Yes24Book {
  pages: number | null;
  starScore: number | null;
  introduction: string | null;
  tableOfContents: string | null;
  link: string;
  /** 배포 전에 저장된 캐시에는 없다. */
  covers?: BookCovers | null;
}

const cutOff = /(\.{3}|…)$/;

/** 카카오 소개는 250자쯤에서 문장 중간에 끊긴다. 기관 출처가 붙은 소개는 그대로 두고, 나머지는 예스24 소개로 바꾼다. */
export function chooseDescription(ours: string, hasOwnSource: boolean, yes24: Yes24Book | null) {
  const theirs = yes24?.introduction?.trim() ?? '';
  if (hasOwnSource || !theirs || (cutOff.test(theirs) && ours.length > theirs.length)) return ours;
  return theirs;
}

/** 우리 리뷰는 5점 만점이라, 예스24 별점에는 이름과 10점 만점을 함께 적는다. */
export function yes24Facts(yes24: Yes24Book | null) {
  const facts: { text: string; label: string }[] = [];
  if (yes24?.pages) facts.push({ text: `${yes24.pages}쪽`, label: `${yes24.pages}쪽` });
  if (yes24?.starScore) {
    facts.push({ text: `예스24 ★ ${yes24.starScore}/10`, label: `예스24 별점 10점 만점에 ${yes24.starScore}점` });
  }
  return facts;
}
