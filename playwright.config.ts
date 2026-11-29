import { defineConfig, devices } from '@playwright/test';

/**
 * Ba viewport chuẩn theo máy thật của chủ dự án:
 *  - phone: Samsung S24 Ultra (~412×891 CSS px, DPR 3.5)
 *  - tablet-landscape / tablet-portrait: HUAWEI MatePad 11.5, màn 2200×1440 tỉ lệ 3:2.
 *    Viewport CSS chính xác của MatePad chưa biết (sẽ đo bằng trang "Kiểm tra thiết bị"), nên dùng
 *    1100×733 (tỉ lệ 3:2, DPR 2) làm đại diện. Cập nhật ở đây khi đã đo trên máy thật.
 *  - desktop: 1440×900
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    // Máy không tải được trình duyệt của Playwright thì đặt PW_CHROME=/usr/bin/google-chrome
    ...(process.env.PW_CHROME ? { launchOptions: { executablePath: process.env.PW_CHROME } } : {}),
  },
  webServer: {
    command: 'pnpm build && pnpm preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: true,
    timeout: 180_000,
  },
  projects: [
    {
      name: 'phone',
      use: { ...devices['Pixel 7'], viewport: { width: 412, height: 891 }, deviceScaleFactor: 3.5 },
    },
    {
      name: 'tablet-landscape',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1100, height: 733 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
      },
    },
    {
      name: 'tablet-portrait',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 733, height: 1100 },
        deviceScaleFactor: 2,
        hasTouch: true,
        isMobile: true,
      },
    },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
