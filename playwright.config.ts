import { defineConfig, devices } from '@playwright/test';

// 端到端实测：默认对 npm run build 后的 preview 服务跑 Chromium
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  timeout: 120_000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    acceptDownloads: true,
    actionTimeout: 15_000,
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: true,
    timeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        // 容器/沙箱内以非 root 运行时禁用 Chromium 自身沙箱
        launchOptions: {
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
          // 无 root 沙箱：用包装脚本注入本地解压的系统库与中文字体；
          // 正常环境若该脚本不存在则回退到 Playwright 自带 Chromium
          executablePath: process.env.PW_CHROME_WRAPPER || undefined,
        },
      },
    },
  ],
});
