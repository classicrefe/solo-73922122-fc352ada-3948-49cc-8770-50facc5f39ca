import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 容器内与本地都监听所有网卡；端口可被 Docker Compose / 测试复用
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    strictPort: false,
  },
});
