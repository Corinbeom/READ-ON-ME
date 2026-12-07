import type { Notification } from '../types/notification';

export interface NotificationToast {
  id: number;
  title: string;
  message: string;
  target: string;
}

export const TOAST_DURATION_MS = 5000;

export function toastFromNotification(notification: Notification): NotificationToast {
  const library = notification.type === 'LIBRARY_AVAILABLE';
  return {
    id: notification.id,
    title: library ? '대출 가능해졌어요' : '새 알림',
    message: notification.message,
    target: library && notification.bookIsbn ? `/book/${notification.bookIsbn}` : '/notifications',
  };
}

/** 서비스워커가 넘긴 푸시 내용을 토스트로 바꾼다. url의 nid는 '기기 알림을 눌러 열었다'는 표시라 토스트에선 뺀다. */
export function toastFromPush(data: unknown): NotificationToast | null {
  if (!data || typeof data !== 'object') return null;
  const { nid, title, body, url } = data as Record<string, unknown>;
  if (typeof nid !== 'number' || typeof body !== 'string' || !body) return null;
  const target = typeof url === 'string' && url.startsWith('/')
    ? url.replace(/([?&])nid=\d+(&|$)/, (_, lead: string, tail: string) => (tail ? lead : '')).replace(/\?$/, '')
    : '/notifications';
  return { id: nid, title: typeof title === 'string' && title ? title : '새 알림', message: body, target };
}
