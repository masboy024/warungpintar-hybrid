import { defineConfig } from 'vite'

export default defineConfig({
  // Relative base so the built app also works when served from any static host
  // (Firebase Hosting, GitHub Pages) without path rewrites.
  base: './',
})
