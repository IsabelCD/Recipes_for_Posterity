import { playwright } from '@vitest/browser-playwright';
import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Tests that need a real browser's image codecs (`npm run test:browser`),
// run in the Chrome already installed on this machine. Their `.browser.ts`
// names keep them out of `npm run test:rules`, which runs every *.test.ts
// under Node. Built on the app's own Vite config, so the encoder is loaded
// here the way `npm run dev` loads it.
export default mergeConfig(viteConfig, defineConfig({
  test: {
    include: ['tests/browser/**/*.browser.ts'],
    testTimeout: 60_000,
    browser: {
      enabled: true,
      headless: true,
      screenshotFailures: false,
      provider: playwright({ launchOptions: { channel: 'chrome' } }),
      instances: [{ browser: 'chromium' }],
    },
  },
}));
