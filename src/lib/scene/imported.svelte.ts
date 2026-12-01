import {
  cleanSceneName,
  importedSceneId,
  planSceneImport,
  sceneFromImport,
  type ImportErrorKey,
  type ImportedSceneRec,
} from '$core/sceneImport';
import type { SceneDef } from '$content';
import { openDb, type Db } from '../data/db';
import { settings } from '../data/settings.svelte';

type Rec = ImportedSceneRec<Blob>;

/**
 * Scenes the person imported from files on this device. The files are kept in the browser's own storage (IndexedDB) and shown
 * through object URLs: nothing is uploaded, nothing is synced, so a scene can be used without ever being on a server.
 */
class ImportedScenes {
  list = $state.raw<SceneDef[]>([]);
  loaded = $state(false);
  busy = $state(false);
  /** i18n key of the last problem, or null */
  error = $state<ImportErrorKey | 'sceneImport.err.save' | null>(null);

  private db: Promise<Db> | null = null;
  private urls = new Map<string, string[]>();

  private open(): Promise<Db> {
    this.db ??= openDb();
    return this.db;
  }

  /** Reads the saved scenes (once). Safe to call many times. */
  async load(): Promise<void> {
    if (this.loaded) return;
    try {
      const recs = (await (await this.open()).scenes.getAll()) as Rec[];
      recs.sort((a, b) => a.createdAt - b.createdAt);
      this.list = [...this.list, ...recs.filter((r) => !this.has(r.id)).map((r) => this.define(r))];
    } catch (err) {
      console.warn('[scenes] could not read the imported scenes', err);
    }
    this.loaded = true;
  }

  private has(id: string): boolean {
    return this.list.some((s) => s.id === id);
  }

  private define(rec: Rec): SceneDef {
    const urls: Record<string, string> = {};
    const made: string[] = [];
    for (const [key, blob] of Object.entries(rec.files)) {
      urls[key] = URL.createObjectURL(blob);
      made.push(urls[key]);
    }
    this.urls.set(rec.id, made);
    return sceneFromImport(rec, urls);
  }

  /** Imports the chosen files as one scene. Returns the new scene's id, or null (and sets `error`). */
  async importFiles(files: File[], rawName: string): Promise<string | null> {
    this.error = null;
    const plan = planSceneImport(files.map((f) => ({ name: f.name, size: f.size, type: f.type })));
    if (!plan.ok) {
      this.error = plan.error;
      return null;
    }
    this.busy = true;
    try {
      await this.load();
      const now = Date.now();
      let id = importedSceneId(now);
      for (let salt = 1; this.has(id); salt++) id = importedSceneId(now, salt);
      const rec: Rec = {
        id,
        name: cleanSceneName(rawName) || 'Scene',
        createdAt: now,
        files: Object.fromEntries(plan.files.map((f) => [f.key, files[f.index]!])),
      };
      await (await this.open()).scenes.put(rec);
      this.list = [...this.list, this.define(rec)];
      return id;
    } catch (err) {
      console.warn('[scenes] import failed', err);
      this.error = 'sceneImport.err.save';
      return null;
    } finally {
      this.busy = false;
    }
  }

  /** Deletes an imported scene and its files from this device. */
  async remove(id: string): Promise<void> {
    for (const url of this.urls.get(id) ?? []) URL.revokeObjectURL(url);
    this.urls.delete(id);
    this.list = this.list.filter((s) => s.id !== id);
    if (settings.sceneId === id) settings.setSceneId(''); // back to the default scene
    try {
      await (await this.open()).scenes.remove(id);
    } catch (err) {
      console.warn('[scenes] could not delete an imported scene', err);
    }
  }
}

export const importedScenes = new ImportedScenes();
