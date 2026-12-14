import { defineConfig, devices } from '@playwright/test';

/**
 * Pruebas de aceptación (UAT) con video de cada caso.
 * Recorren la "prueba completa" (db/prueba-completa) desde una base con el
 * proceso 2026 en borrador:  npx playwright test -c uat.config.ts
 * Videos y reporte: uat-resultados/ y uat-reporte/
 */
const BASE_URL = process.env.BASE_URL ?? 'http://localhost:5173';

export default defineConfig({
  testDir: './uat',
  outputDir: './uat-resultados',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'uat-reporte' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: BASE_URL,
    locale: 'es-CL',
    viewport: { width: 1366, height: 800 },
    video: { mode: 'on', size: { width: 1366, height: 800 } },
    screenshot: 'on',
    trace: 'retain-on-failure',
    // Un poco más lento para que el video se pueda seguir.
    launchOptions: { slowMo: Number(process.env.SLOWMO ?? 250) },
  },
});
