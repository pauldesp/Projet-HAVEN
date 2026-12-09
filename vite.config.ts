import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { execSync } from 'child_process';

// Version shown with each error in the back office (short commit), to know which code it came from.
// On Render the commit is given by RENDER_GIT_COMMIT (no .git folder in the image).
const appVersion = process.env.APP_VERSION || process.env.RENDER_GIT_COMMIT?.slice(0, 7) || (() => { try { return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'inconnue'; } })();

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');
    // Same switch as the server: HAVEN_FIREBASE=dev gives the site the development Firebase project.
    const firebaseDev = (process.env.HAVEN_FIREBASE || env.HAVEN_FIREBASE) === 'dev';
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        // This mDNS name is already authorized for Haven in Firebase Auth and
        // stays stable when the Mac's Wi-Fi address changes.
        allowedHosts: ['macbook-pro-de-desplanques.local'],
      },
      plugins: [react()],
      build: {
        rollupOptions: {
          output: {
            // Libraries change rarely: separate files stay cached by browsers from one release to the next
            // and download in parallel with the application code.
            manualChunks(id) {
              if (!id.includes('node_modules')) return undefined;
              if (/node_modules\/(@firebase|firebase|idb)\//.test(id)) return 'vendor-firebase';
              if (/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run)\//.test(id)) return 'vendor-react';
              return undefined;
            },
          },
        },
      },
      define: {
        'process.env.GOOGLE_MAPS_PLATFORM_KEY': JSON.stringify(env.GOOGLE_MAPS_PLATFORM_KEY || ''),
        __APP_VERSION__: JSON.stringify(appVersion)
      },
      resolve: {
        alias: [
          { find: '@', replacement: path.resolve(__dirname, '.') },
          ...(firebaseDev ? [{ find: /^\.\/firebase-applet-config\.json$/, replacement: path.resolve(__dirname, 'firebase-applet-config.dev.json') }] : []),
        ]
      }
    };
});
