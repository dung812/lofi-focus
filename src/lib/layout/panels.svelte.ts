export type PanelId = 'mixer' | 'focus' | 'stats' | 'settings';

class Panels {
  open = $state<PanelId | null>(null);
  toggle(id: PanelId): void {
    this.open = this.open === id ? null : id;
  }
  close(): void {
    this.open = null;
  }
}
export const panels = new Panels();
