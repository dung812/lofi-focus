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
import { focus } from './lib/focus/focus.svelte';
import { sharedLinkPresent } from './lib/presets/link';

viewport.start(); // ghi data-layout/orient/panel/aspect vào <html> trước khi vẽ UI
pwa.start();
audio.init(); // restores the saved mix (and the rain state it implies); sound itself starts on the first tap
wakeLock.start();
today.start(); // keeps "today" (daily tasks, stats) correct across midnight
// a #mix=… share link: the preset code is only loaded when one arrived
if (sharedLinkPresent) void import('./lib/presets/presets.svelte').then((m) => m.presets.initFromHash());
focus.init(); // restores a running / saved timer and loads tasks and sessions

mount(App, { target: document.getElementById('app')! });
