export type ReadingProgress = { text: string; percent: number | null; finished: boolean };

/** 전체 쪽수는 예스24에서 받은 값이라 없을 수 있다. 그때는 읽은 쪽만 보여 준다. */
export function readingProgress(currentPage: number | null, totalPages: number | null): ReadingProgress | null {
  if (!currentPage) return null;
  if (!totalPages) return { text: pageReadLabel(currentPage), percent: null, finished: false };
  const percent = Math.min(100, Math.floor(currentPage / totalPages * 100));
  return { text: `${totalPages}쪽 중 ${currentPage}쪽 · ${percent}%`, percent, finished: currentPage >= totalPages };
}

export const pageReadLabel = (page: number) => `${page}쪽까지 읽음`;

export function parsePage(input: string, totalPages: number | null): { page: number } | { error: string } {
  const text = input.trim();
  if (!/^\d{1,4}$/.test(text)) return { error: '읽은 쪽을 숫자로 적어주세요.' };
  const page = Number(text);
  if (totalPages && page > totalPages) return { error: `이 책은 ${totalPages}쪽까지 있어요.` };
  return { page };
}
