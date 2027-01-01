import { defineConfig } from 'astro/config';
import node from '@astrojs/node';

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://changeplease-6hw.pages.dev',
  output: 'server',
  adapter: node({
    mode: 'standalone',
  }),
  build: {
    format: 'directory',
  },
  trailingSlash: 'ignore',
  vite: {
    server: {
      // Dev-only proxy so sandboxed preview WebViews that block third-party
      // origins (e.g. mobile preview) can load OpenFreeMap styles/tiles
      // same-origin. Unused in production builds.
      proxy: {
        '/__tiles': {
          target: 'https://tiles.openfreemap.org',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/__tiles/, ''),
        },
      },
    },
  },
});
