/** End-of-phase cues. Every function is a no-op when unsupported and never throws. */

export type NotifyPermission = NotificationPermission | 'unsupported';

export const notificationsSupported = (): boolean => typeof Notification !== 'undefined';

export function notificationPermission(): NotifyPermission {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

/** Must be called from a user gesture (the settings switch). */
export async function requestNotificationPermission(): Promise<NotifyPermission> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Shows a system notification. Android Chrome does not allow `new Notification()`, only
 * `ServiceWorkerRegistration.showNotification`, so that is tried first; the constructor is the desktop fallback
 * (for example the dev server, which has no service worker).
 */
export async function showNotification(title: string, body: string): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: 'lofi-phase',
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, options);
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    new Notification(title, options);
  } catch {
    /* not allowed here */
  }
}

export function vibrate(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* ignore */
  }
}
