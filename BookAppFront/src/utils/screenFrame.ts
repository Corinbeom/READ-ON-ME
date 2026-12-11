/** 웹 넓은 화면에서 이 폭 이상이면 데스크탑 배치를 쓴다. */
export const wideBreakpoint = 1024;

// 책을 여러 권 펼쳐 보는 화면만 넓은 틀을 쓴다. 로그인·설정 같은 입력 화면은 좁은 칸이 읽기 쉽다.
const widePaths = new Set(['/', '/try', '/search', '/my-library', '/ai-books', '/operations']);

export function usesWideFrame(pathname: string) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return widePaths.has(path) || path.startsWith('/book/');
}

export function isWideViewport(platform: string, width: number) {
  return platform === 'web' && width >= wideBreakpoint;
}
