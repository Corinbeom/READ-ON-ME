export type PushEnvironment = 'supported' | 'unsupported' | 'ios-needs-home-screen';
export type WatchNotice = 'push' | 'inbox-only' | 'ios-home-screen';

/** iOS Safari는 홈 화면에 추가한 앱에서만 웹 푸시를 받는다. */
export function pushEnvironment(env: {
  hasNotification: boolean; hasServiceWorker: boolean; hasPushManager: boolean; isIos: boolean; standalone: boolean;
}): PushEnvironment {
  if (env.isIos && !env.standalone) return 'ios-needs-home-screen';
  return env.hasNotification && env.hasServiceWorker && env.hasPushManager ? 'supported' : 'unsupported';
}

export function isIosUserAgent(userAgent: string, maxTouchPoints = 0): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

/** VAPID 공개 키(base64url) → PushManager.subscribe의 applicationServerKey */
export function base64UrlToBytes(value: string): Uint8Array {
  const base64 = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

export const watchNoticeText: Record<Exclude<WatchNotice, 'push'>, string> = {
  'inbox-only': '브라우저 알림이 꺼져 있어 알림함에만 표시돼요.',
  'ios-home-screen': '아이폰은 공유 → 홈 화면에 추가해야 알림을 받을 수 있어요. 그전에는 알림함에만 표시돼요.',
};
