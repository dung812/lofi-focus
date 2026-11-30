/// <reference types="svelte" />
/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
/// <reference types="unplugin-icons/types/svelte" />

/** from package.json and the build date, see vite.config.ts */
declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;
/** true only for `vite build --mode public` (the deployed build), see src/content/packs.ts */
declare const __PUBLIC_BUILD__: boolean;
