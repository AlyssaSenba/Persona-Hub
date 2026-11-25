import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(process.cwd(), 'src/shared'),
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/ui/**/*.test.tsx'],
    setupFiles: ['tests/ui/setup.ts'],
    globals: false,
    // 文件多时全核并行会把 happy-dom 启动/find 挤到超时（17 文件实测偶发 1–2 条失败）。
    // 固定 4 个 worker：总耗时约 10s，换来稳定结果。
    maxWorkers: 4,
  },
});
