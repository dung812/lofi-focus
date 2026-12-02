import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { viewport } from './lib/layout/viewport.svelte';
import { pwa } from './lib/pwa/pwa.svelte';
import { audio } from './lib/audio/audio.svelte';
import { wakeLock } from './lib/pwa/wakeLock.svelte';
import { today } from './lib/data/today.svelte';
import { settings } from './lib/data/settings.svelte';
import { focus } from './lib/focus/focus.svelte';
import { sharedLinkPresent } from './lib/presets/link';
import { syncEnabled, syncLinkPresent } from './lib/sync/flag';
import { i18n } from './lib/i18n/index.svelte';

viewport.start(); // ghi data-layout/orient/panel/aspect vào <html> trước khi vẽ UI
pwa.start();
audio.init(); // restores the saved mix (and the rain state it implies); sound itself starts on the first tap
wakeLock.start();
void import('./lib/scene/imported.svelte').then((m) => m.importedScenes.load()); // scenes imported on this device
settings.startDayNight(); // automatic day / night (off by default)
today.start(); // keeps "today" (daily tasks, stats) correct across midnight
// a #mix=… share link: the preset code is only loaded when one arrived
if (sharedLinkPresent) void import('./lib/presets/presets.svelte').then((m) => m.presets.initFromHash());
// share-code sync: its code is only loaded when a code is saved here or a #sync=… link arrived
if (syncEnabled) void import('./lib/sync/sync.svelte').then((m) => m.sync.start());
if (syncLinkPresent) void import('./lib/sync/sync.svelte').then((m) => m.sync.initFromHash());
focus.init(); // restores a running / saved timer and loads tasks and sessions

// English is a separate chunk: when it is the saved language, wait for it so the first paint is already in English
// (a plain promise, not a top-level await: that would split the main bundle into many small chunks)
void i18n.ready.then(() => mount(App, { target: document.getElementById('app')! }));
