import { registerSW } from 'virtual:pwa-register';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Đăng ký service worker, theo dõi bản cập nhật và sự kiện "cài ứng dụng". registerType = 'prompt' nên không tự reload. */
class Pwa {
  updateReady = $state(false);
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

  async applyUpdate(): Promise<void> {
    await this.updateSW?.(true);
  }
}

export const pwa = new Pwa();
