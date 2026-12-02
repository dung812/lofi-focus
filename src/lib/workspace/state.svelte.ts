import type { GroupMode } from '$core/taskGroups';
import type { SortMode } from '$core/taskLogic';
import { workspaceMode, type WsMode, type WsPage, type WsView, WS_VIEWS } from '$core/workspace';
import { GROUP_MODES } from '$core/taskGroups';
import { readJsonObject, writeStorage } from '../data/storage';
import { viewport } from '../layout/viewport.svelte';

const STORAGE_KEY = 'lofi.workspace';
const STORAGE_VERSION = 1;
const SORTS: SortMode[] = ['manual', 'priority', 'due', 'newest', 'title'];
const PAGES: WsPage[] = [...WS_VIEWS, 'tags', 'guide'];

/**
 * State of the task board (Bảng việc), the large centred window for managing tasks. Kept small on purpose: this
 * module is in the initial bundle (the shell needs `open`), the board itself is a lazy chunk.
 *
 * Android Back / the browser's back button: opening the board, and opening a task's details as a page of its own
 * (narrow and medium layouts), each push a history entry, so Back closes the details first, then the board.
 */
class Workspace {
  open = $state(false);
  page = $state<WsPage>('today');
  /** the last task view shown (where "show the tasks of this tag" goes back to) */
  lastView = $state<WsView>('today');
  query = $state('');
  tagId = $state<string | null>(null);
  sort = $state<SortMode>('priority');
  group = $state<GroupMode>('none');
  /** the task shown in the details pane (also the keyboard cursor) */
  selectedId = $state<string | null>(null);
  /** details shown as an overlay / page (narrow and medium); always shown beside the list in the wide layout */
  detailOpen = $state(false);
  /** multi-select mode: a tap selects instead of opening */
  selectMode = $state(false);
  selected = $state<string[]>([]);
  /** bumped to ask the board to focus the quick-add field / the search field */
  addRequest = $state(0);
  searchRequest = $state(0);
  /** the board column shown on a phone (one column per page) */
  boardColumn = $state(1);

  mode: WsMode = $derived(workspaceMode(viewport.width, viewport.height));
  /** the current page is a task view (not the tag manager or the guide) */
  view: WsView | null = $derived((WS_VIEWS as WsPage[]).includes(this.page) ? (this.page as WsView) : null);
  detailVisible = $derived(this.selectedId !== null && (this.mode === 'wide' || this.detailOpen));

  private depth = 0;
  private detailPushed = false;
  private ignorePop = false;
  private listening = false;

  constructor() {
    const o = readJsonObject(STORAGE_KEY);
    if (o && o.v === STORAGE_VERSION) {
      if (SORTS.includes(o.sort as SortMode)) this.sort = o.sort as SortMode;
      if (GROUP_MODES.includes(o.group as GroupMode)) this.group = o.group as GroupMode;
      if (PAGES.includes(o.page as WsPage) && o.page !== 'guide' && o.page !== 'tags')
        this.page = this.lastView = o.page as WsView;
    }
  }

  save(): void {
    writeStorage(
      STORAGE_KEY,
      JSON.stringify({ v: STORAGE_VERSION, sort: this.sort, group: this.group, page: this.view ?? 'today' }),
    );
  }

  setSort(s: SortMode): void {
    this.sort = s;
    this.save();
  }

  setGroup(g: GroupMode): void {
    this.group = g;
    this.save();
  }

  go(page: WsPage): void {
    this.page = page;
    if ((WS_VIEWS as WsPage[]).includes(page)) this.lastView = page as WsView;
    this.clearSelection();
    if (this.mode !== 'wide') this.closeDetail();
    this.save();
  }

  /** Opens the board, optionally on a task's details. */
  show(taskId: string | null = null, page: WsPage | null = null): void {
    this.listen();
    if (page) this.page = page;
    if (!this.open) {
      this.open = true;
      this.push();
    }
    if (taskId) this.openDetail(taskId);
  }

  /** Closes the board (and its history entries). */
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.detailOpen = false;
    this.selectMode = false;
    this.selected = [];
    const d = this.depth;
    this.depth = 0;
    this.detailPushed = false;
    if (d > 0 && typeof history !== 'undefined') {
      this.ignorePop = true;
      history.go(-d);
    }
  }

  openDetail(id: string): void {
    this.selectedId = id;
    if (this.mode === 'wide') return;
    if (!this.detailOpen) {
      this.detailOpen = true;
      if (!this.detailPushed) {
        this.detailPushed = true;
        this.push();
      }
    }
  }

  closeDetail(): void {
    this.detailOpen = false;
    if (this.detailPushed) {
      this.detailPushed = false;
      this.depth--;
      this.ignorePop = true;
      history.back();
    }
  }

  /** Keyboard cursor: selects a task without opening it as a page. */
  point(id: string | null): void {
    this.selectedId = id;
  }

  toggleSelected(id: string): void {
    this.selected = this.selected.includes(id)
      ? this.selected.filter((x) => x !== id)
      : [...this.selected, id];
    this.selectMode = true;
  }

  clearSelection(): void {
    this.selected = [];
    this.selectMode = false;
  }

  private push(): void {
    if (typeof history === 'undefined') return;
    this.depth++;
    try {
      history.pushState({ lofiWs: this.depth }, '');
    } catch {
      /* sandboxed: no history, Back simply leaves the page */
    }
  }

  private listen(): void {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    window.addEventListener('popstate', () => {
      if (this.ignorePop) {
        this.ignorePop = false;
        return;
      }
      if (this.detailPushed) {
        this.detailPushed = false;
        this.depth = Math.max(0, this.depth - 1);
        this.detailOpen = false;
      } else if (this.open) {
        this.depth = 0;
        this.open = false;
        this.selectMode = false;
        this.selected = [];
      }
    });
  }
}

export const workspace = new Workspace();
