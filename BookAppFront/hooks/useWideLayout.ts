import { useEffect, useState } from 'react';
import { Platform, useWindowDimensions } from 'react-native';
import { isWideViewport } from '@/src/utils/screenFrame';

export function useWideLayout() {
  const width = useWindowDimensions().width;
  // 정적 HTML은 좁은 배치로 미리 그려진다. 하이드레이션은 스타일 차이를 고치지 않으므로,
  // 첫 렌더는 HTML과 같게 좁게 그리고 화면에 붙은 뒤 넓은 배치로 바꾼다.
  const [hydrated, setHydrated] = useState(Platform.OS !== 'web');
  useEffect(() => { setHydrated(true); }, []);
  return hydrated && isWideViewport(Platform.OS, width);
}
