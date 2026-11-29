import { readStorage } from '../data/storage';
import { SYNC_CONFIG_KEY } from '../../core/syncKey';

/** A sync code is saved on this device: the sync code is loaded at start-up only then (it is never needed otherwise). */
export const syncEnabled: boolean = readStorage(SYNC_CONFIG_KEY) !== null;

/** The page was opened from a sync link (`#sync=…`). Evaluated once, at load, before anything removes the hash. */
export const syncLinkPresent: boolean =
  typeof location !== 'undefined' && /(?:^#|&)sync=/.test(location.hash);
