import { defineConfig } from 'astro/config';

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || 'https://impact-cafes.pages.dev',
  output: 'static',
  build: {
    format: 'directory',
  },
  trailingSlash: 'ignore',
});
