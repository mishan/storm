import {defineConfig, devices} from '@playwright/test';

export default defineConfig({
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  fullyParallel: true,
  // Chromium alone, as the touches are made through its DevTools protocol
  projects: [
    {name: 'phone', use: {...devices['Pixel 7']}, testMatch: /phone\.spec/},
    {name: 'desktop', use: {...devices['Desktop Chrome'], viewport: {width: 1100, height: 900}}, testMatch: /desktop\.spec/},
  ],
});
