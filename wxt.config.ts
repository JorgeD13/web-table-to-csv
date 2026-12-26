import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Tabula',
    description:
      'Convierte tablas, listados repetitivos y grids visibles en CSV o Excel.',
    permissions: ['activeTab', 'scripting', 'storage', 'clipboardWrite'],
    action: {
      default_title: 'Tabula',
    },
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
