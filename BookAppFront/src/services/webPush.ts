import { Platform } from 'react-native';
import { pushApi } from './api';
import { base64UrlToBytes, isIosUserAgent, pushEnvironment, type WatchNotice } from '../utils/webPushSupport';

function environment() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'unsupported' as const;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return pushEnvironment({
    hasNotification: 'Notification' in window,
    hasServiceWorker: 'serviceWorker' in nav,
    hasPushManager: 'PushManager' in window,
    isIos: isIosUserAgent(nav.userAgent, nav.maxTouchPoints),
    standalone: nav.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true,
  });
}

/** 푸시 등록이 멈춘 단계. 운영 화면은 이걸 그대로 보여줘 원인을 바로 짚게 한다. */
export type PushFailure = 'unsupported' | 'permission' | 'no-key' | 'service-worker' | 'subscribe' | 'save';
export type PushSetup = { notice: WatchNotice; failure?: PushFailure; error?: string };

const describe = (failure: unknown) => failure instanceof Error ? `${failure.name}: ${failure.message}` : String(failure);

/** enableWebPush와 같지만 실패한 단계와 브라우저가 준 오류를 함께 돌려준다. */
export async function setUpWebPush(): Promise<PushSetup> {
  const env = environment();
  if (env === 'ios-needs-home-screen') return { notice: 'ios-home-screen' };
  if (env !== 'supported') return { notice: 'inbox-only', failure: 'unsupported' };
  let step: PushFailure = 'permission';
  try {
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (permission !== 'granted') return { notice: 'inbox-only', failure: 'permission', error: permission };
    step = 'no-key';
    const { data } = await pushApi.publicKey();
    const key = data.data.key;
    if (!key) return { notice: 'inbox-only', failure: 'no-key' };
    step = 'service-worker';
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    step = 'subscribe';
    const subscription = await registration.pushManager.getSubscription()
      ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(key) as BufferSource });
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return { notice: 'inbox-only', failure: 'subscribe', error: 'incomplete subscription' };
    step = 'save';
    await pushApi.subscribe({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } });
    return { notice: 'push' };
  } catch (failure) {
    return { notice: 'inbox-only', failure: step, error: describe(failure) };
  }
}

/**
 * 알림 권한을 묻고 이 브라우저를 푸시 구독에 등록한다. 어떤 이유로든 실패하면 알림함만 쓰도록 알려줄 값을 돌려준다.
 * 감시 등록은 이 결과와 상관없이 호출하는 쪽에서 한다.
 */
export async function enableWebPush(): Promise<WatchNotice> {
  return (await setUpWebPush()).notice;
}
