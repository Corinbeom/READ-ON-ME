import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { libraryLookupApi } from '@/src/services/api';
import type { BookDto } from '@/src/types/BookDto';
import { getIsbn13 } from '@/src/utils/bookUtils';
import type { AvailabilityByIsbn } from '@/src/utils/libraryAvailability';

const BATCH_LIMIT = 50;
const empty: AvailabilityByIsbn = {};

/** 내 도서관이 정해져 있으면 '읽고 싶은 책'의 소장·대출 여부를 화면에 들어올 때마다 한 번에 가져온다. */
export function useToReadAvailability(enabled: boolean, libraryCode: string | null | undefined, books: BookDto[]) {
  const [byIsbn, setByIsbn] = useState<AvailabilityByIsbn>(empty);
  const isbnKey = [...new Set(books.map(getIsbn13).filter((isbn): isbn is string => !!isbn && /^97[89]\d{10}$/.test(isbn)))]
    .slice(0, BATCH_LIMIT).join(',');

  useFocusEffect(useCallback(() => {
    if (!enabled || !libraryCode || !isbnKey) {
      setByIsbn(empty);
      return;
    }
    const controller = new AbortController();
    libraryLookupApi.availabilities(isbnKey.split(','), controller.signal)
      .then(({ data }) => { if (!controller.signal.aborted) setByIsbn(data.data ?? empty); })
      .catch(() => { if (!controller.signal.aborted) setByIsbn(empty); });
    return () => controller.abort();
  }, [enabled, libraryCode, isbnKey]));

  return byIsbn;
}
