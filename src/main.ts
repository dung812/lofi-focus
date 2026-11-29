import './styles/fonts.css';
import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import { viewport } from './lib/layout/viewport.svelte';
import { pwa } from './lib/pwa/pwa.svelte';
import { audio } from './lib/audio/audio.svelte';
import { wakeLock } from './lib/pwa/wakeLock.svelte';

viewport.start(); // ghi data-layout/orient/panel/aspect vào <html> trước khi vẽ UI
pwa.start();
audio.init(); // restores the saved mix (and the rain state it implies); sound itself starts on the first tap
wakeLock.start();

mount(App, { target: document.getElementById('app')! });
