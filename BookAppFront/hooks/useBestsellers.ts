import { useEffect, useState } from 'react';
import { bookApi } from '@/src/services/api';
import type { Bestsellers } from '@/src/utils/bestsellers';

/** 홈의 부가 목록이라, 불러오는 중이거나 실패하면 null이고 화면은 이 목록 없이 그대로 보인다. */
export function useBestsellers(): Bestsellers | null {
  const [list, setList] = useState<Bestsellers | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    bookApi.getBestsellers(controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setList(Array.isArray(data.data?.books) ? data.data : null); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return list;
}
