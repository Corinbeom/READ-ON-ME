/** 웹 넓은 화면에서 이 폭 이상이면 데스크탑 배치를 쓴다. */
export const wideBreakpoint = 1024;

/** 데스크탑 배치에서 두 칸으로 펼치는 화면: 가입 전 첫 화면과 체험 화면만. */
export function usesWideFrame(pathname: string, isAuthenticated: boolean) {
  const path = pathname.replace(/\/+$/, '') || '/';
  return path === '/try' || (path === '/' && !isAuthenticated);
}

export function isWideViewport(platform: string, width: number) {
  return platform === 'web' && width >= wideBreakpoint;
}
