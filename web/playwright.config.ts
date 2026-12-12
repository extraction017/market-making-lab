import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const port = 39137
const baseURL = 'http://127.0.0.1:' + port

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    baseURL,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'java -cp build/engine lab.Server ' + port,
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    url: baseURL + '/api/health',
    reuseExistingServer: !process.env.CI,
  },
})
