import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

// One script and one stylesheet with fixed names. The Go program gives all files one version, so names don't need a fingerprint.
export default defineConfig({
  plugins: [svelte()],
  publicDir: false,
  build: {
    outDir: '../static/build',
    emptyOutDir: true,
    target: ['es2022', 'safari16.4'],
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rolldownOptions: {
      input: 'src/main.ts',
      output: { entryFileNames: 'app.js', assetFileNames: 'app[extname]', codeSplitting: false }
    }
  }
});
