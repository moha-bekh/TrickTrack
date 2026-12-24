import { defineConfig, devices } from '@playwright/test';

const PORT = 4179;

/** Parcours complets dans WebKit (le moteur de l'app iOS), sur la version construite. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    ...devices['iPhone 15'],
    baseURL: `http://localhost:${PORT}`,
    locale: 'fr-FR',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
  },
});
