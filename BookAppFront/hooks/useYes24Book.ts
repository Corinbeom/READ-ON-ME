import { useEffect, useState } from 'react';
import { bookApi } from '@/src/services/api';
import type { Yes24Book } from '@/src/utils/yes24Book';

// 추천 목록과 비교 화면을 오갈 때 카드가 새로 만들어져도 쪽수와 목차가 깜빡이지 않게 한다.
const KEEP_MS = 10 * 60 * 1000;
const recent = new Map<string, { book: Yes24Book; at: number }>();

function recall(isbn: string) {
  const kept = recent.get(isbn);
  return kept && Date.now() - kept.at < KEEP_MS ? kept : undefined;
}

/** 화면의 본문과 따로 불러온다. 늦거나 실패하면 null이고, 화면은 이 정보 없이 그대로 보인다. */
export function useYes24Book(isbn: string): Yes24Book | null {
  const [loaded, setLoaded] = useState<{ isbn: string; book: Yes24Book | null } | null>(() => {
    const kept = recall(isbn);
    return kept ? { isbn, book: kept.book } : null;
  });

  useEffect(() => {
    if (!/^97[89]\d{10}$/.test(isbn)) return;
    const kept = recall(isbn);
    if (kept) {
      setLoaded({ isbn, book: kept.book });
      return;
    }
    const controller = new AbortController();
    bookApi.getYes24Book(isbn, controller.signal)
      .then(({ data }) => {
        const book = data.data ?? null;
        // 일시적인 실패도 null로 오므로, 받은 정보만 기억한다.
        if (book) recent.set(isbn, { book, at: Date.now() });
        if (!controller.signal.aborted) setLoaded({ isbn, book });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isbn]);

  return loaded?.isbn === isbn ? loaded.book : null;
}
