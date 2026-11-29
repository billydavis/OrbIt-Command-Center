/// <reference types="vite/client" />

/** The git commit this build was made from ("+dirty" with uncommitted changes); see vite.config.ts. */
declare const __BUILD_COMMIT__: string;
/** When this build was made (ISO 8601); the dev server's start under `tauri dev`. */
declare const __BUILD_TIME__: string;
