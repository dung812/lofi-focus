import type { ListView, SortMode } from '$core/taskLogic';
import { focus } from '../focus/focus.svelte';
import { focusUi } from '../focus/ui.svelte';

export const TOAST_MS = 5_000;

/** Todo screen state (view, filters, which task is being edited) and the "Undo" toast. */
class TodoUi {
  view = $state<ListView | 'archive'>('today');
  query = $state('');
  tagId = $state<string | null>(null);
  sort = $state<SortMode>('priority');
  /** a task id, 'new', or null for the list */
  editing = $state<string | null>(null);
  toast = $state<{ id: number; text: string; undo: (() => void) | null } | null>(null);

  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /** Shows a message for 5 s; `undo` adds an "Hoàn tác" button. */
  notify(text: string, undo: (() => void) | null = null): void {
    clearTimeout(this.timer);
    this.toast = { id: ++this.seq, text, undo };
    this.timer = setTimeout(() => this.dismissToast(), TOAST_MS);
  }

  dismissToast(): void {
    clearTimeout(this.timer);
    this.toast = null;
  }

  runUndo(): void {
    const undo = this.toast?.undo;
    this.dismissToast();
    undo?.();
  }

  /** The "focus" button on a task row: select it and show the timer. */
  startFocus(taskId: string): void {
    focus.setTask(taskId);
    focusUi.tab = 'timer';
  }
}

export const todoUi = new TodoUi();
