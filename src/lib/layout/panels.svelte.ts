export type PanelId = 'mixer' | 'scenes' | 'focus' | 'stats' | 'settings';

class Panels {
  open = $state<PanelId | null>(null);
  toggle(id: PanelId): void {
    this.open = this.open === id ? null : id;
  }
  close(): void {
    this.open = null;
  }
  /** The Settings sub-view to show when the panel mounts (set by `openSettings`, read once). */
  private settingsView: string | null = null;
  openSettings(view: string): void {
    this.settingsView = view;
    this.open = 'settings';
  }
  takeSettingsView(): string | null {
    const v = this.settingsView;
    this.settingsView = null;
    return v;
  }
}
export const panels = new Panels();
