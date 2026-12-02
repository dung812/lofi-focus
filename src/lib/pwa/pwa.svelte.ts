import { registerSW } from 'virtual:pwa-register';
import { MEDIA_RELEASE_MESSAGE } from '$core/offlinePlan';

/** If the new worker has not taken over (and reloaded the page) by then, reload anyway. */
const RELOAD_FALLBACK_MS = 5000;

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Đăng ký service worker, theo dõi bản cập nhật và sự kiện "cài ứng dụng". registerType = 'prompt' nên không tự reload. */
class Pwa {
  updateReady = $state(false);
  reloading = $state(false);
  offlineReady = $state(false);
  canInstall = $state(false);
  private deferred: BeforeInstallPromptEvent | null = null;
  private updateSW: ((reload?: boolean) => Promise<void>) | null = null;

  start(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferred = e as BeforeInstallPromptEvent;
      this.canInstall = true;
    });
    window.addEventListener('appinstalled', () => {
      this.deferred = null;
      this.canInstall = false;
    });
    if (import.meta.env.DEV) return; // không đăng ký SW khi dev
    this.updateSW = registerSW({
      onNeedRefresh: () => (this.updateReady = true),
      onOfflineReady: () => (this.offlineReady = true),
    });
  }

  async install(): Promise<void> {
    if (!this.deferred) return;
    await this.deferred.prompt();
    await this.deferred.userChoice;
    this.deferred = null;
    this.canInstall = false;
  }

  /**
   * "Tải lại": activate the waiting worker; the page reloads when it takes control (vite-plugin-pwa). The running worker is
   * asked to stop its background media downloads first, otherwise Chrome keeps the new one waiting until they finish.
   */
  async applyUpdate(): Promise<void> {
    if (this.reloading) return;
    this.reloading = true;
    navigator.serviceWorker?.controller?.postMessage({ type: MEDIA_RELEASE_MESSAGE });
    setTimeout(() => window.location.reload(), RELOAD_FALLBACK_MS);
    await this.updateSW?.(true);
  }
}

export const pwa = new Pwa();
