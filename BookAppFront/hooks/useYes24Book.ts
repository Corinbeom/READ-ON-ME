import { useEffect, useState } from 'react';
import { bookApi } from '@/src/services/api';
import type { Yes24Book } from '@/src/utils/yes24Book';

/** 책 상세와 따로 불러온다. 늦거나 실패하면 null이고, 화면은 이 정보 없이 그대로 보인다. */
export function useYes24Book(isbn: string): Yes24Book | null {
  const [loaded, setLoaded] = useState<{ isbn: string; book: Yes24Book | null } | null>(null);

  useEffect(() => {
    if (!/^97[89]\d{10}$/.test(isbn)) return;
    const controller = new AbortController();
    bookApi.getYes24Book(isbn, controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setLoaded({ isbn, book: data.data ?? null }); })
      .catch(() => {});
    return () => controller.abort();
  }, [isbn]);

  return loaded?.isbn === isbn ? loaded.book : null;
}
