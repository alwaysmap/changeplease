import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://impact-cafes.pages.dev',
  output: 'static',
  build: {
    format: 'directory',
  },
  trailingSlash: 'ignore',
  vite: {
    server: {
      // Dev-only proxy so sandboxed preview WebViews that block third-party
      // origins (e.g. mobile preview) can load OpenFreeMap styles/tiles
      // same-origin. Unused in production static builds.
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
