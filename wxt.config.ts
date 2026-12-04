import { defineConfig } from 'wxt';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    plugins: [tailwindcss()],
  }),
  manifest: {
    name: 'PageLens AI — Webpage Assistant',
    short_name: 'PageLens AI',
    description:
      'Chat with any webpage using your own Gemini API key. Privacy-first, zero-backend, with source citations.',
    permissions: ['sidePanel', 'activeTab', 'scripting', 'storage'],
    host_permissions: ['https://generativelanguage.googleapis.com/*'],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    action: {
      default_title: 'Open PageLens AI',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});

